const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { createRequire } = require("node:module");
const { pathToFileURL } = require("node:url");
const wagmiRequire = createRequire(require.resolve("wagmi/package.json"));

function loadTs(file, imports) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, { exports, require: name => imports(name) });
  return exports;
}

// Load the actual app's settings without starting real browser wallet SDKs.
function appSettings(projectId) {
  require("./load-typescript.cjs");
  const { siteOrigin } = require("../src/lib/config.ts");
  return loadTs(path.resolve(__dirname, "../src/lib/wagmi.ts"), name => {
    if (name === "wagmi") return { createConfig: options => options, http: () => ({}) };
    if (name === "viem") return { fallback: () => ({}) };
    if (name === "wagmi/chains") return { mainnet: { id: 1 } };
    if (name.startsWith("wagmi/connectors/")) return { injected: () => ({}), coinbaseWallet: () => ({}), walletConnect: options => ({ options }) };
    if (name === "./config") return { walletConnectProjectId: projectId, siteOrigin };
    throw new Error("Unexpected config import: " + name);
  }).wagmiConfig;
}

test("WalletConnect identifies the real website and uses its WebP logo", () => {
  const config = appSettings("test-project");
  assert.equal(config.connectors.length, 3);
  const { metadata } = config.connectors[2].options;
  assert.equal(metadata.url, "https://garyghosts.xyz");
  assert.equal(metadata.icons[0], "https://garyghosts.xyz/sidelogo.webp");
});

// Execute the installed Wagmi Hydrate component's real render/effect paths.
function hydrationLifecycle(core, config) {
  const effects = [];
  const active = { current: true };
  let mounted = false;
  const { Hydrate } = loadTs(path.resolve(path.dirname(require.resolve("wagmi/package.json")), "src/hydrate.ts"), name => {
    if (name === "@wagmi/core") return core;
    if (name === "react") return { useRef: () => active, useEffect: effect => { if (!mounted) effects.push(effect); } };
    throw new Error("Unexpected Hydrate import: " + name);
  });
  return {
    render() { Hydrate({ config, children: null }); },
    mount() { mounted = true; for (const effect of effects) effect(); },
  };
}

async function waitFor(check) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (check()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail("Wallet hydration did not settle.");
}

async function fixture({ ssr = appSettings().ssr, restore = false } = {}) {
  const core = await import(pathToFileURL(wagmiRequire.resolve("@wagmi/core")).href);
  const { mainnet } = await import("viem/chains");
  const account = "0x1111111111111111111111111111111111111111";
  const provider = {};
  let authorized = restore;
  const connector = core.createConnector(() => ({
    id: "hydration-test", name: "Hydration test", type: "test",
    async connect() { authorized = true; return { accounts: [account], chainId: 1 }; },
    async disconnect() { authorized = false; },
    async isAuthorized() { return authorized; },
    async getProvider() { return provider; },
    async getAccounts() { return [account]; },
    async getChainId() { return 1; },
    onAccountsChanged() {}, onChainChanged() {}, onDisconnect() {},
  }));
  const reads = [];
  const values = new Map();
  const storage = core.createStorage({ storage: {
    getItem(key) { reads.push(key); return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); },
  } });
  const config = core.createConfig({
    ssr, chains: [mainnet], connectors: [connector], storage,
    multiInjectedProviderDiscovery: false,
    transports: { 1: () => { throw new Error("Hydration must not request RPC data."); } },
  });
  if (restore) {
    await core.connect(config, { connector: config.connectors[0] });
    const saved = new Map(values);
    config.setState(state => ({ ...state, status: "disconnected", connections: new Map(), current: null }));
    values.clear();
    for (const [key, value] of saved) values.set(key, value);
  }
  reads.length = 0;
  return { core, config, reads, account };
}

test("wallet restoration causes no store updates or storage reads during render", async () => {
  const { core, config, reads } = await fixture();
  const updates = [];
  const unsubscribe = config.subscribe(state => state, state => updates.push(state.status));
  const lifecycle = hydrationLifecycle(core, config);
  try {
    lifecycle.render();
    assert.equal(updates.length, 0, "Hydrate notified wallet subscribers during render");
    assert.equal(reads.length, 0, "Wallet storage was read during render");
    lifecycle.mount();
    await waitFor(() => config._internal.store.persist.hasHydrated() && updates.length > 0 && config.state.status === "disconnected");
    const afterMount = updates.length;
    lifecycle.render();
    lifecycle.render();
    assert.equal(updates.length, afterMount, "A provider rerender restarted wallet reconnection");
  } finally { unsubscribe(); }
});

test("authorized wallets still restore after mount and support disconnect/reconnect", async () => {
  const { core, config, account } = await fixture({ restore: true });
  const lifecycle = hydrationLifecycle(core, config);
  lifecycle.render();
  assert.equal(config.state.status, "disconnected");
  lifecycle.mount();
  await waitFor(() => config.state.status === "connected");
  assert.equal(core.getAccount(config).address, account);
  await core.disconnect(config);
  assert.equal(core.getAccount(config).isDisconnected, true);
  await core.connect(config, { connector: config.connectors[0] });
  assert.equal(core.getAccount(config).address, account);
});
