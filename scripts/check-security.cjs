const assert = require("node:assert/strict");

async function checkSecurity() {
  const target = new URL(process.argv[2] || "https://garyghosts.xyz");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
  if (target.protocol !== "https:" && !(local && target.protocol === "http:")) throw new Error("Use HTTPS, or HTTP on localhost.");
  if (target.username || target.password || target.search || target.hash || target.pathname !== "/") throw new Error("Supply only the website origin, without credentials, a path, query, or fragment.");
  const production = !local || process.argv.includes("--production");
  const origin = target.origin;
  const request = route => fetch(origin + route, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000) });
  let previousNonce;

  for (const route of ["/", "/mint", "/my-ghosts", "/explore", "/faq", "/v2", "/"]) {
    const response = await request(route);
    assert.equal(response.status, 200, route + ": expected HTTP 200");
    const policy = response.headers.get("content-security-policy") || "";
    const nonce = policy.match(/'nonce-([A-Za-z0-9+/=_-]+)'/)?.[1];
    assert.ok(nonce, route + ": enforced script policy is missing its nonce");
    assert.match(policy, /script-src[^;]*'strict-dynamic'/, route + ": script restrictions are missing");
    assert.match(policy, /script-src-attr 'none'/);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.match(policy, /base-uri 'self'/);
    assert.match(policy, /object-src 'none'/);
    assert.match(policy, /form-action 'self'/);
    assert.doesNotMatch(policy, /'unsafe-inline'/);
    if (production) assert.doesNotMatch(policy, /'unsafe-eval'/);
    const staged = response.headers.get("content-security-policy-report-only") || "";
    assert.ok(staged.includes("'nonce-" + nonce + "'"), route + ": staged and enforced policies have different nonces");
    const html = await response.text();
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)].map(match => match[1]);
    assert.ok(scripts.length > 0, route + ": no rendered scripts found");
    assert.ok(scripts.every(attributes => attributes.includes('nonce="' + nonce + '"')), route + ": HTML script nonces do not match the response policy");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-powered-by"), null);
    assert.doesNotMatch(response.headers.get("cache-control") || "", /public|s-maxage/);
    if (route === "/") {
      if (previousNonce) assert.notEqual(nonce, previousNonce, "The page reused a script nonce across requests");
      previousNonce = nonce;
    }
    console.log(route + ": HTTP 200, matching script nonces and security headers");
  }

  for (const route of ["/api/og-ghosts?address=invalid", "/api/og-ghosts/owned?address=invalid", "/api/og-ghosts/metadata?tokenId=0"]) {
    const response = await request(route);
    assert.equal(response.status, 400, route + ": invalid input was not rejected");
    assert.match(response.headers.get("content-security-policy") || "", /object-src 'none'/);
    assert.equal(response.headers.get("content-security-policy-report-only"), null);
    console.log(route.split("?")[0] + ": rejects invalid input before upstream work");
  }

  const image = await request("/sidelogo.webp");
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type") || "", /image\/webp/);
  const optimized = await fetch(origin + "/_next/image?url=%2Fsidelogo.webp&w=256&q=75", {
    headers: { accept: "image/webp" }, redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  assert.equal(optimized.status, 200);
  assert.match(optimized.headers.get("content-type") || "", /image\/webp/);
  console.log("Public artwork and optimized images: HTTP 200 WebP");
  console.log("Security HTTP checks passed for " + origin + ". Real wallet approvals still require a manual check.");
}

checkSecurity().catch(error => { console.error(error.message); process.exitCode = 1; });
