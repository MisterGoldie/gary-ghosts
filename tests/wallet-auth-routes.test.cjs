require("./load-typescript.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const viem = require("viem");
const { generatePrivateKey, privateKeyToAccount } = require("viem/accounts");
const siwe = require("viem/siwe");

const address = "0x1111111111111111111111111111111111111111";
const body = { address, nonce: "nonce", message: "sign-in message", signature: "0x1234" };
const allowed = async () => undefined;

function loadRoute(path, imports, processEnv = { NODE_ENV: "production" }) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = vm.createContext({
    exports,
    Request,
    Response,
    URL,
    process: { env: processEnv },
    require(name) {
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error("Unexpected route import: " + name);
    },
  });
  vm.runInContext(source, context);
  return {
    exports,
    createError: message => vm.runInContext("new Error(" + JSON.stringify(message) + ")", context),
  };
}

function challengeRoute({ limit = allowed, createWalletChallenge = async () => ({ nonce: "nonce", message: "sign-in message" }) } = {}) {
  return loadRoute("src/app/api/auth/challenge/route.ts", {
    viem,
    "@/lib/shared-api-protection": { checkSharedWalletRateLimit: limit },
    "@/lib/wallet-auth": { createWalletChallenge },
  }).exports;
}

function verifyRoute(auth, { limit = allowed } = {}) {
  let cookie;
  const nextResponse = {
    json(value, init) {
      const response = Response.json(value, init);
      response.cookies = { set(name, value, options) { cookie = { name, value, options }; } };
      return response;
    },
  };
  const loaded = loadRoute("src/app/api/auth/verify/route.ts", {
    "@/lib/shared-api-protection": { checkSharedWalletRateLimit: limit },
    "@/lib/wallet-auth": auth,
    "next/server": { NextResponse: nextResponse },
  });
  return { ...loaded.exports, createError: loaded.createError, getCookie: () => cookie };
}

function sessionRoute(auth) {
  let deletedCookie;
  const nextResponse = {
    json(value, init) {
      const response = Response.json(value, init);
      response.cookies = { delete(name) { deletedCookie = name; } };
      return response;
    },
  };
  const loaded = loadRoute("src/app/api/auth/session/route.ts", {
    "@/lib/wallet-auth": auth,
    "next/server": { NextResponse: nextResponse },
  });
  return { ...loaded.exports, getDeletedCookie: () => deletedCookie };
}

test("the house sign-in message passes SIWE validation, expires after five minutes and works only once", async () => {
  const records = new Map();
  const redis = {
    set(key, value, options) {
      assert.equal(options.ex, 300);
      assert.equal(options.nx, true);
      records.set(key, value);
      return "OK";
    },
    getdel(key) {
      const record = records.get(key);
      records.delete(key);
      return record;
    },
  };
  const { exports: auth } = loadRoute("src/lib/wallet-auth.ts", {
    "server-only": {},
    "node:crypto": require("node:crypto"),
    viem,
    "viem/siwe": siwe,
    "./redis": { getRedis: () => redis },
    "./config": { siteOrigin: "https://garyghosts.xyz" },
    "./mint-target": {},
    "./og-gallery-server": { ogReadClient: { verifyMessage: viem.verifyMessage } },
    "./og-gallery": {},
  });
  const wallet = privateKeyToAccount(generatePrivateKey());
  const { nonce, message, expiresAt } = await auth.createWalletChallenge(wallet.address.toLowerCase());
  const parsed = siwe.parseSiweMessage(message);
  assert.match(nonce, /^[a-zA-Z0-9]{8,}$/);
  assert.equal(parsed.address, wallet.address);
  assert.equal(parsed.uri, "https://garyghosts.xyz");
  assert.equal(parsed.expirationTime.toISOString(), expiresAt);
  assert.equal(parsed.expirationTime - parsed.issuedAt, 300_000);
  assert.ok(siwe.validateSiweMessage({
    message: parsed, nonce, address: wallet.address, domain: "garyghosts.xyz", chainId: 1,
  }));
  const signature = await wallet.signMessage({ message });
  const consume = () => auth.consumeChallenge(wallet.address, nonce, message, signature);
  const pending = await consume();
  assert.ok(await auth.verifyWalletSignature(pending.address, pending.message, pending.signature));
  await assert.rejects(consume(), /invalid or expired/);

  const next = await auth.createWalletChallenge(wallet.address);
  assert.notEqual(next.nonce, nonce);
  records.get("garyghosts:auth:challenge:" + next.nonce).expiresAt = Date.now() - 1;
  await assert.rejects(auth.consumeChallenge(wallet.address, next.nonce, next.message, signature), /invalid or expired/);
});

test("wallet challenge endpoint applies shared limits before creating a challenge", async () => {
  let created = 0;
  const denied = challengeRoute({
    limit: async () => Response.json({ error: "limited" }, { status: 429 }),
    createWalletChallenge: async () => { created++; return {}; },
  });
  assert.equal((await denied.POST(new Request("https://garyghosts.xyz/api/auth/challenge", { method: "POST" }))).status, 429);
  assert.equal(created, 0);

  const route = challengeRoute({ createWalletChallenge: async value => { created++; return { nonce: "nonce", address: value }; } });
  const response = await route.POST(new Request("https://garyghosts.xyz/api/auth/challenge", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }),
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).address, address);
  assert.equal(created, 1);
});

test("wallet verification creates a secure, HTTP-only host session only after ownership succeeds", async () => {
  const order = [];
  const auth = {
    AUTH_COOKIE: "__Host-garyghosts_session",
    AUTH_TTL_SECONDS: 43200,
    async consumeChallenge(value) { order.push("consume"); assert.equal(value, address); return { address, message: body.message, signature: body.signature }; },
    async verifyWalletSignature() { order.push("signature"); return true; },
    async walletOwnsGaryGhost() { order.push("ownership"); return true; },
    async createWalletSession(value) { order.push("session"); assert.equal(value, address); return "session-id"; },
  };
  const route = verifyRoute(auth);
  const response = await route.POST(new Request("https://garyghosts.xyz/api/auth/verify", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(order, ["consume", "signature", "ownership", "session"]);
  assert.deepEqual(JSON.parse(JSON.stringify(route.getCookie())), {
    name: "__Host-garyghosts_session",
    value: "session-id",
    options: { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 43200 },
  });
});

test("invalid or replayed challenges and non-owner wallets cannot create sessions", async () => {
  let sessions = 0;
  const auth = {
    AUTH_COOKIE: "garyghosts_session",
    AUTH_TTL_SECONDS: 43200,
    async consumeChallenge() { return { address, message: body.message, signature: body.signature }; },
    async verifyWalletSignature() { return true; },
    async walletOwnsGaryGhost() { return false; },
    async createWalletSession() { sessions++; return "session-id"; },
  };
  const route = verifyRoute(auth);
  auth.consumeChallenge = async () => { throw route.createError("This sign-in challenge is invalid or expired."); };
  const replay = await route.POST(new Request("https://garyghosts.xyz/api/auth/verify", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  assert.equal(replay.status, 401);

  auth.consumeChallenge = async () => ({ address, message: body.message, signature: body.signature });
  const notOwner = await route.POST(new Request("https://garyghosts.xyz/api/auth/verify", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  assert.equal(notOwner.status, 403);
  assert.equal(sessions, 0);
});

test("wallet verification rate limits and upstream failures do not create sessions", async () => {
  let sessions = 0;
  const auth = {
    AUTH_COOKIE: "garyghosts_session",
    AUTH_TTL_SECONDS: 43200,
    async consumeChallenge() { return { address, message: body.message, signature: body.signature }; },
    async verifyWalletSignature() { throw new Error("RPC unavailable"); },
    async walletOwnsGaryGhost() { return true; },
    async createWalletSession() { sessions++; return "session-id"; },
  };
  const blocked = verifyRoute(auth, { limit: async () => Response.json({ error: "limited" }, { status: 429 }) });
  assert.equal((await blocked.POST(new Request("https://garyghosts.xyz/api/auth/verify", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }))).status, 429);
  const route = verifyRoute(auth);
  const unavailable = await route.POST(new Request("https://garyghosts.xyz/api/auth/verify", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  assert.equal(unavailable.status, 503);
  assert.equal(sessions, 0);
});

test("the session endpoint rechecks ownership server-side and revokes access when ownership is gone", async () => {
  let ownershipChecks = 0, deletedSession;
  const auth = {
    AUTH_COOKIE: "__Host-garyghosts_session",
    async getWalletSession(value) { assert.equal(value, "session-id"); return { sessionId: value, address }; },
    async walletOwnsGaryGhost() { ownershipChecks++; return true; },
    async deleteWalletSession(value) { deletedSession = value; },
  };
  const route = sessionRoute(auth);
  const request = { cookies: { get(name) { assert.equal(name, auth.AUTH_COOKIE); return { value: "session-id" }; } } };
  const allowedResponse = await route.GET(request);
  assert.equal(allowedResponse.status, 200);
  assert.deepEqual(await allowedResponse.json(), { authenticated: true, address, canAccessHouse: true });

  auth.walletOwnsGaryGhost = async () => { ownershipChecks++; return false; };
  const revokedResponse = await route.GET(request);
  assert.deepEqual(await revokedResponse.json(), { authenticated: false });
  assert.equal(deletedSession, "session-id");
  assert.equal(route.getDeletedCookie(), auth.AUTH_COOKIE);
  assert.equal(ownershipChecks, 2);
});
