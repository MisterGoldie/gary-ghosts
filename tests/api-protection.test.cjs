const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
require("./load-typescript.cjs");
const { apiClientKey, createApiRateLimiter, createSharedWalletRateLimiter, createWorkPool, createCachedWork, UpstreamBusyError } = require("../src/lib/api-protection.ts");
const { createOwnershipLoader } = require("../src/lib/og-gallery-server.ts");
const tick = () => new Promise(resolve => setImmediate(resolve));
const request = headers => new Request("https://garyghosts.xyz/api/og-ghosts/owned", { headers });

test("only configured trusted proxy headers identify clients; ordinary forwarded headers cannot bypass limits", () => {
  assert.equal(apiClientKey(request({ "x-forwarded-for": "1.2.3.4" }), {}), apiClientKey(request({ "x-forwarded-for": "5.6.7.8" }), {}));
  assert.notEqual(apiClientKey(request({ "x-vercel-forwarded-for": "1.2.3.4" }), { VERCEL: "1" }), apiClientKey(request({ "x-vercel-forwarded-for": "5.6.7.8" }), { VERCEL: "1" }));
  assert.equal(apiClientKey(request({ "x-vercel-forwarded-for": "invalid" }), { VERCEL: "1" }), apiClientKey(request(), {}));
});

test("wallet requests stop at the per-minute limit and return a non-cacheable retry response", () => {
  let now = 1000;
  const check = createApiRateLimiter(() => now);
  for (let i = 0; i < 30; i++) assert.equal(check(request({ "x-forwarded-for": "1.2.3." + i }), "wallet"), undefined);
  const blocked = check(request(), "wallet");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("Cache-Control"), "no-store");
  assert.equal(blocked.headers.get("Retry-After"), "60");
  now += 60_000;
  assert.equal(check(request(), "wallet"), undefined);
});

test("metadata has its own limit so wallet requests do not consume the artwork allowance", () => {
  const check = createApiRateLimiter();
  for (let i = 0; i < 30; i++) check(request(), "wallet");
  for (let i = 0; i < 120; i++) assert.equal(check(request(), "metadata"), undefined);
  assert.equal(check(request(), "metadata").status, 429);
});

test("wallet-auth rate limits are shared through Redis across limiter instances", async () => {
  const counts = new Map();
  const redis = {
    async eval(script, keys, args) {
      assert.match(script, /redis\.call\("INCR"/);
      assert.match(script, /redis\.call\("EXPIRE"/);
      assert.deepEqual(args, ["30", "600", "60"]);
      const increment = key => {
        const value = (counts.get(key) || 0) + 1;
        counts.set(key, value);
        return value;
      };
      const clientCount = increment(keys[0]);
      if (clientCount > Number(args[0])) return [1, 60];
      const globalCount = increment(keys[1]);
      if (globalCount > Number(args[1])) return [2, 60];
      return [0, 0];
    },
  };
  const first = createSharedWalletRateLimiter(() => redis, "test");
  const second = createSharedWalletRateLimiter(() => redis, "test");
  for (let i = 0; i < 30; i++) assert.equal(await (i % 2 ? first : second)(request()), undefined);
  const blocked = await second(request());
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("Retry-After"), "60");
  assert.equal(blocked.headers.get("Cache-Control"), "no-store");
});

test("wallet-auth rate limiting fails closed when Redis is unavailable", async () => {
  const check = createSharedWalletRateLimiter(() => ({
    async eval() { throw new Error("Redis unavailable"); },
  }), "test");
  const response = await check(request());
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("upstream work and its queue stay bounded; cancelling queued work frees a slot", async () => {
  const run = createWorkPool(1, 1);
  let release, started = 0;
  const first = run(() => { started++; return new Promise(resolve => { release = resolve; }); }, new AbortController().signal);
  const controller = new AbortController();
  const second = run(async () => { started++; }, controller.signal);
  const cancelled = assert.rejects(second, error => error.name === "AbortError");
  await assert.rejects(run(async () => {}, new AbortController().signal), UpstreamBusyError);
  controller.abort();
  await cancelled;
  const next = run(async () => { started++; return "next"; }, new AbortController().signal);
  await tick();
  assert.equal(started, 1);
  release("first");
  assert.equal(await first, "first");
  assert.equal(await next, "next");
  assert.equal(started, 2);
});

test("duplicate requests share one lookup; failures are retried and successful entries expire", async () => {
  let now = 0, calls = 0;
  const load = createCachedWork({ ttlMs: 100, maxEntries: 2, concurrency: 2, maxQueue: 2 }, () => now);
  const work = async () => { calls++; await tick(); return "result"; };
  assert.deepEqual(await Promise.all(Array.from({ length: 10 }, () => load("same", work))), Array(10).fill("result"));
  assert.equal(calls, 1);
  assert.equal(await load("same", work), "result");
  now = 101;
  await load("same", work);
  assert.equal(calls, 2);
  await assert.rejects(load("failed", async () => { throw new Error("temporary"); }), /temporary/);
  assert.equal(await load("failed", work), "result");
  assert.equal(calls, 3);
  await load("third", work);
  await load("same", work);
  assert.equal(calls, 5, "old entries are evicted when the cache is full");
});

test("one cancelled request cannot cancel another subscriber; cancelling the last one stops shared work", async () => {
  const load = createCachedWork({ ttlMs: 100, maxEntries: 2, concurrency: 2, maxQueue: 2 });
  const first = new AbortController(), last = new AbortController();
  let shared, release;
  const work = async signal => { shared = signal; return new Promise(resolve => { release = resolve; }); };
  const cancelled = load("shared", work, first.signal);
  const cancelledCheck = assert.rejects(cancelled, error => error.name === "AbortError");
  const remaining = load("shared", work, last.signal);
  await tick();
  first.abort();
  await cancelledCheck;
  assert.equal(shared.aborted, false);
  release("ok");
  assert.equal(await remaining, "ok");
  const only = new AbortController();
  const pending = load("new", async signal => {
    shared = signal;
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  }, only.signal);
  const stopped = assert.rejects(pending, error => error.name === "AbortError");
  await tick();
  only.abort();
  await stopped;
  assert.equal(shared.aborted, true);
});

test("ten concurrent ownership requests run one complete fallback scan rather than ten", async () => {
  const wallet = "0x1111111111111111111111111111111111111111";
  let blockReads = 0, ownerChecks = 0;
  const load = createOwnershipLoader({
    async getBlockNumber() { blockReads++; await tick(); return 1n; },
    async readContract() { return 1n; },
    async multicall({ contracts }) { return contracts.map(contract => {
      if (contract.functionName === "ownerOf") { ownerChecks++; return contract.args[0] === 750n ? { status: "success", result: wallet } : { status: "failure" }; }
      return { status: "success", result: "ipfs://token/750" };
    }); },
  });
  const results = await Promise.all(Array.from({ length: 10 }, () => load(wallet)));
  assert.ok(results.every(result => result.tokens[0].tokenId === 750));
  assert.equal(blockReads, 1);
  assert.equal(ownerChecks, 750);
});

test("the real owned route rejects rate-limited callers before starting provider work", async () => {
  const check = createApiRateLimiter();
  let calls = 0;
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync("src/app/api/og-ghosts/owned/route.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(source, { exports, URL, process: { env: {} }, require(name) {
    if (name === "next/server") return { NextResponse: { json: (body, options) => Response.json(body, options) } };
    if (name === "viem") return require("viem");
    if (name === "@/lib/api-protection") return { checkApiRateLimit: check };
    if (name === "@/lib/og-gallery-server") return { async loadVerifiedOgGhosts() { calls++; return { balance: 0, tokens: [], blockNumber: "1" }; } };
    throw new Error("Unexpected route import: " + name);
  } });
  for (let i = 0; i < 30; i++) assert.equal((await exports.GET(new Request("https://garyghosts.xyz/api/og-ghosts/owned?address=0x1111111111111111111111111111111111111111"))).status, 200);
  assert.equal((await exports.GET(new Request("https://garyghosts.xyz/api/og-ghosts/owned?address=0x1111111111111111111111111111111111111111"))).status, 429);
  assert.equal(calls, 30);
});
