const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const query = require("@tanstack/react-query");
require("./load-typescript.cjs");
const { createApiRateLimiter } = require("../src/lib/api-protection.ts");
const addresses = require("../src/data/v2-allowlist.json");
const listed = "0x12213b0ba243c322964e7772e1f34de82aa197c5";
const unlisted = "0xffffffffffffffffffffffffffffffffffffffff";
const queryKey = address => ["v2-allowlist", 1, address.toLowerCase()];

function loadTs(file, imports, globals = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(source, {
    exports, URL, Response, ...globals,
    require: name => Object.hasOwn(imports, name) ? imports[name] : require(name),
  });
  return exports;
}

const membership = loadTs("src/lib/v2-allowlist.ts", {
  "server-only": {}, "@/data/v2-allowlist.json": addresses,
});

function routeFixture(check = createApiRateLimiter(), lookup = membership.isV2Allowlisted) {
  return loadTs("src/app/api/v2/allowlist/route.ts", {
    "@/lib/api-protection": { checkApiRateLimit: check },
    "@/lib/v2-allowlist": { isV2Allowlisted: lookup },
  }).GET;
}

const request = address => new Request("https://garyghosts.xyz/api/v2/allowlist" +
  (address === undefined ? "" : "?address=" + encodeURIComponent(address)));

function uiFixture(t) {
  const client = new query.QueryClient({ defaultOptions: { queries: {
    gcTime: Infinity, retry: false, retryOnMount: false,
  } } });
  t.after(() => client.clear());
  const fixture = {
    client, hydrated: true,
    connection: { address: listed, isConnected: true, isConnecting: false, isReconnecting: false },
    queries: [], calls: [],
    fetchImpl: async () => { throw new Error("Unexpected network request."); },
  };
  const { V2AllowlistStatus } = loadTs("src/components/V2AllowlistStatus.tsx", {
    wagmi: { useConnection: () => fixture.connection },
    "@/lib/useHydrated": { useHydrated: () => fixture.hydrated },
    "@tanstack/react-query": { useQuery(options) {
      fixture.queries.push(options);
      return query.useQuery(options);
    } },
  }, { fetch: (...args) => { fixture.calls.push(args); return fixture.fetchImpl(...args); } });
  fixture.render = () => renderToStaticMarkup(React.createElement(query.QueryClientProvider,
    { client }, React.createElement(V2AllowlistStatus)));
  return fixture;
}

test("the website contains exactly the approved 1004-address CSV snapshot, with no duplicates", () => {
  assert.equal(addresses.length, 1004);
  assert.equal(new Set(addresses.map(address => address.toLowerCase())).size, 1004);
  assert.ok(addresses.every(address => /^0x[0-9a-f]{40}$/.test(address)));
  const csv = [...addresses].sort().join("\r\n") + "\r\n";
  assert.equal(createHash("sha256").update(csv).digest("hex"),
    "3f32c05e29f0595230753b7987fd098f27557273da312ade81a21de7d2172a2b");
});

test("membership accepts every approved wallet regardless of capitalization and rejects others", () => {
  for (const address of addresses) {
    assert.equal(membership.isV2Allowlisted(address), true);
    assert.equal(membership.isV2Allowlisted("0x" + address.slice(2).toUpperCase()), true);
  }
  assert.equal(membership.isV2Allowlisted(unlisted), false);
});

test("the route returns only membership for the requested wallet and prevents shared caching", async () => {
  const GET = routeFixture();
  for (const [address, expected] of [[listed, true], ["0x" + listed.slice(2).toUpperCase(), true], [unlisted, false]]) {
    const response = await GET(request(address));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { allowlisted: expected });
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  }
});

test("missing and invalid addresses cannot be checked", async () => {
  const GET = routeFixture();
  for (const address of [undefined, "", "0x1234", "<script>", "0x" + "z".repeat(40)]) {
    const response = await GET(request(address));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "Invalid wallet address." });
  }
});

test("the endpoint rate limit runs before membership lookup", async () => {
  let checks = 0;
  const GET = routeFixture(createApiRateLimiter(), address => { checks++; return membership.isV2Allowlisted(address); });
  for (let i = 0; i < 30; i++) assert.equal((await GET(request(listed))).status, 200);
  const blocked = await GET(request(listed));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("Cache-Control"), "no-store");
  assert.equal(checks, 30);
});

test("disconnected and pre-hydration wallets show a connection prompt without querying", t => {
  const ui = uiFixture(t);
  ui.hydrated = false;
  assert.match(ui.render(), /Connect your wallet to check/);
  ui.hydrated = true;
  ui.connection = { isConnected: false };
  assert.match(ui.render(), /Connect your wallet to check/);
  assert.equal(ui.queries.length, 0);
  assert.equal(ui.calls.length, 0);
});

test("switching wallets and disconnecting cannot display the previous wallet's membership", t => {
  const ui = uiFixture(t);
  ui.client.setQueryData(queryKey(listed), true);
  assert.match(ui.render(), /Your wallet is on the V2 allowlist/);
  ui.connection.address = unlisted;
  const checking = ui.render();
  assert.match(checking, /Checking your V2 allowlist status/);
  assert.doesNotMatch(checking, /Your wallet is on/);
  ui.client.setQueryData(queryKey(unlisted), false);
  assert.match(ui.render(), /This wallet is not on the V2 allowlist/);
  ui.connection = { isConnected: false };
  const disconnected = ui.render();
  assert.match(disconnected, /Connect your wallet to check/);
  assert.doesNotMatch(disconnected, /This wallet is not|Your wallet is on/);
});

test("wallet restoration shows a connecting message instead of cached membership", t => {
  const ui = uiFixture(t);
  ui.client.setQueryData(queryKey(listed), true);
  ui.connection.isReconnecting = true;
  assert.match(ui.render(), /Connecting your wallet/);
  assert.equal(ui.queries.length, 0);
});

test("lookup errors are distinct from a wallet being absent and offer a retry", t => {
  const ui = uiFixture(t);
  const entry = ui.client.getQueryCache().build(ui.client, { queryKey: queryKey(listed) });
  entry.setState({ status: "error", fetchStatus: "idle", error: new Error("Offline") });
  const html = ui.render();
  assert.match(html, /check the allowlist right now/);
  assert.match(html, /Try again/);
  assert.doesNotMatch(html, /This wallet is not on|Your wallet is on/);
});

test("the client validates membership responses and forwards cancellation to the request", async t => {
  const ui = uiFixture(t);
  ui.render();
  const options = ui.queries.at(-1);
  const signal = new AbortController().signal;
  for (const allowlisted of [true, false]) {
    ui.fetchImpl = async () => Response.json({ allowlisted });
    assert.equal(await options.queryFn({ signal }), allowlisted);
  }
  assert.equal(ui.calls[0][0], "/api/v2/allowlist?address=" + listed);
  assert.equal(ui.calls[0][1].signal, signal);
  assert.equal(ui.calls[0][1].cache, "no-store");
  for (const payload of [null, {}, { allowlisted: "true" }, { allowlisted: 0 }]) {
    ui.fetchImpl = async () => Response.json(payload);
    await assert.rejects(options.queryFn({ signal }), /Invalid allowlist response/);
  }
  ui.fetchImpl = async () => Response.json({ error: "Busy" }, { status: 503 });
  await assert.rejects(options.queryFn({ signal }), /Allowlist check failed/);
});
