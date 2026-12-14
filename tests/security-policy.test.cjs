const test = require("node:test");
const assert = require("node:assert/strict");
require("./load-typescript.cjs");
const { enforcedSecurityPolicy, securityPolicy } = require("../src/lib/security-policy.ts");
const { middleware, config } = require("../src/middleware.ts");
const { NextRequest } = require("next/server");
const { unstable_doesMiddlewareMatch } = require("next/experimental/testing/server");
const { getScriptNonceFromHeader } = require("next/dist/server/app-render/get-script-nonce-from-header");

test("production script policy requires a nonce and blocks inline handlers without enabling eval", () => {
  const policy = securityPolicy("A".repeat(44), false);
  assert.match(policy, /script-src 'self' 'nonce-A{44}' 'strict-dynamic';/);
  assert.match(policy, /script-src-attr 'none'/);
  assert.doesNotMatch(policy, /unsafe-eval/);
  assert.doesNotMatch(policy.split(";").find(part => part.trim().startsWith("script-src ")), /unsafe-inline/);
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /form-action 'self'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(securityPolicy("B".repeat(44), true), /unsafe-eval/);
  assert.throws(() => securityPolicy("untrusted\"; script-src *", false));
});

test("each request gets a new nonce, replaces supplied policy headers, and stages resource restrictions", () => {
  const request = new NextRequest("https://garyghosts.xyz/", { headers: {
    "x-nonce": "attacker-value", "Content-Security-Policy": "script-src *",
    "Content-Security-Policy-Report-Only": "script-src 'nonce-attacker-value'",
  } });
  const first = middleware(request);
  const second = middleware(request);
  const nonce = first.headers.get("x-middleware-request-x-nonce");
  assert.match(nonce, /^[A-Za-z0-9+/]{43}=$/);
  assert.notEqual(nonce, second.headers.get("x-middleware-request-x-nonce"));
  const policy = first.headers.get("Content-Security-Policy-Report-Only");
  assert.match(policy, new RegExp("nonce-" + nonce.replace(/[+]/g, "\\+")));
  assert.equal(first.headers.get("x-middleware-request-content-security-policy-report-only"), policy);
  const enforced = first.headers.get("Content-Security-Policy");
  assert.equal(first.headers.get("x-middleware-request-content-security-policy"), enforced);
  assert.equal(getScriptNonceFromHeader(enforced), nonce);
  assert.doesNotMatch(enforced, /default-src|connect-src|frame-src|img-src/);
  assert.doesNotMatch(policy, /attacker-value/);
});

test("the Next.js renderer still finds the nonce after a host copies response policy headers onto the request", () => {
  const response = middleware(new NextRequest("https://garyghosts.xyz/mint"));
  const rendererHeaders = Object.fromEntries(response.headers);
  const nonce = response.headers.get("x-middleware-request-x-nonce");
  // This is the installed Next.js renderer's header precedence, including the
  // production-host response-header copy that hid the request's nonce before.
  const policy = rendererHeaders["content-security-policy"] || rendererHeaders["content-security-policy-report-only"];
  assert.equal(getScriptNonceFromHeader(policy), nonce);
  const enforced = enforcedSecurityPolicy(nonce, false);
  assert.match(enforced, /script-src-attr 'none'/);
  assert.doesNotMatch(enforced, /unsafe-inline|unsafe-eval/);
});

test("nonce middleware runs on pages and leaves API, image optimizer and static artwork requests alone", () => {
  for (const url of ["/", "/mint", "/my-ghosts", "/explore", "/faq", "/v2"]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url }), true, url);
  }
  for (const url of ["/api/og-ghosts/owned", "/api/og-ghosts/metadata?tokenId=1", "/_next/image?url=%2Fflyghost.webp", "/_next/static/chunk.js", "/flyghost.webp", "/favicon.ico", "/icon.svg"]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url }), false, url);
  }
});
