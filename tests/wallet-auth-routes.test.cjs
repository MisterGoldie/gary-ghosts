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
const access = require("../src/lib/exploration/access.ts");
const houseOnly = { canAccessHouse: true, canAccessHospital: false };
const neither = { canAccessHouse: false, canAccessHospital: false };
const both = { canAccessHouse: true, canAccessHospital: true };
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
    ReadableStream,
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

test("model downloads require the signed wallet to still own the requested V2 token", async () => {
  let session = null, owner = address, calls = 0, exports = 0;
  const config = require("../src/lib/config.ts");
  const protection = require("../src/lib/api-protection.ts");
  const { GET, HEAD, POST } = loadRoute("src/app/api/v2-ghosts/model/route.ts", {
    "@/lib/api-protection":{...protection,checkApiRateLimit:protection.createApiRateLimiter()},
    "@/lib/config":config,
    "@/lib/og-gallery":require("../src/lib/og-gallery.ts"),
    "@/lib/og-gallery-server":{ogReadClient:{async readContract(options) {
      calls++;
      assert.equal(options.address,config.gen2Contract);
      assert.equal(options.functionName,"ownerOf");
      assert.equal(options.args[0],750n);
      assert.equal(options.blockTag,"latest");
      if (!owner) throw new Error("RPC down");
      return owner;
    }}},
    "@/lib/exploration/access":access,
    "@/lib/wallet-auth":{AUTH_COOKIE:"session",getWalletSession:async()=>session},
    "@/lib/characters/export-ghost":{exportGhost:async id=>{
      assert.equal(id,750); exports++;
      return Buffer.alloc(131073,123);
    }},
  }).exports;
  function request(id="750",wallet=address) {
    const req = new Request("https://garyghosts.xyz/api/v2-ghosts/model?tokenId="+id,{headers:{"X-Wallet-Address":wallet}});
    req.cookies = {get:()=>({value:"session"})};
    return GET(req);
  }
  const origin = "https://garyghosts.xyz";
  function mobile(method,wallet=address,from=origin,walletHeader) {
    const req = new Request(origin+"/api/v2-ghosts/model?tokenId=750",{
      method,headers:method==="POST" ? {origin:from} : {"X-Wallet-Address":wallet},
      body:method==="POST" ? new URLSearchParams({address:wallet}) : undefined,
    });
    if (walletHeader) req.headers.set("X-Wallet-Address",walletHeader);
    req.cookies = {get:()=>({value:"session"})};
    return method==="POST" ? POST(req) : HEAD(req);
  }
  for (const id of ["0","751","-1","2.3","001","foo"]) assert.equal((await request(id)).status,400);
  assert.equal((await request()).status,401);
  assert.equal((await mobile("POST")).status,401);
  session={address};
  const other="0x2222222222222222222222222222222222222222";
  assert.equal((await request("750",other)).status,401);
  assert.equal((await mobile("POST",other)).status,401);
  assert.equal((await mobile("POST",address,origin,other)).status,401);
  assert.equal((await mobile("POST",address,"https://example.org")).status,400);
  assert.equal(calls,0);
  const result = await request();
  assert.equal(result.status,200);
  assert.equal(result.headers.get("Content-Type"),"model/gltf-binary");
  assert.match(result.headers.get("Content-Disposition"),/750\.glb/);
  assert.match(result.headers.get("Cache-Control"),/private, no-store/);
  assert.equal((await result.arrayBuffer()).byteLength,131073);
  const check = await mobile("HEAD");
  assert.equal(check.status,200);
  assert.equal(check.body,null);
  assert.equal(exports,1);
  const attachment = await mobile("POST");
  assert.equal(attachment.status,200);
  assert.equal(attachment.headers.get("Content-Type"),"application/octet-stream");
  assert.equal(attachment.headers.get("Content-Disposition"),'attachment; filename="Gary-Ghosts-V2-750.glb"');
  assert.match(attachment.headers.get("Cache-Control"),/private, no-store/);
  assert.deepEqual(Buffer.from(await attachment.arrayBuffer()),Buffer.alloc(131073,123));
  owner = other;
  assert.equal((await mobile("POST")).status,403);
  assert.equal((await request()).status,403);
  owner = null;
  assert.equal((await request()).status,503);
  assert.equal(exports,2);
  assert.equal(calls,6);
});

test("house scenes require a matching session and fresh house ownership before serialization", async () => {
  let session = null, accessResult = { canAccessHouse: false }, accessCalls = 0, builds = 0, disposed = 0, limited = false;
  const route = loadRoute("src/app/api/explore/ammons-house/route.ts", {
    "@/lib/api-protection": { checkApiRateLimit: () => limited ? Response.json({}, { status: 429 }) : undefined },
    "@/lib/ammons-house-model": { createAmmonsHouseModel: () => {
      builds++;
      return { group: { updateMatrixWorld() {}, toJSON: () => ({ object: { type: "Group" } }) }, door: { name: "Front door" }, dispose: () => disposed++ };
    } },
    "@/lib/ammons-interior-model": { createAmmonsInteriorModel: () => {
      builds++;
      return {
        group: { updateMatrixWorld() {}, toJSON: () => ({ object: { type: "Group" } }) },
        frontDoor: { name: "Porch door" }, refrigerator: { name: "Refrigerator door" },
        obstacles: [], chairObstacle: { left: 0, right: 1, back: 0, front: 1, downstairs: true },
        recordBounds: { min: { toArray: () => [0, 0, 0] }, max: { toArray: () => [1, 1, 1] } },
        groceryBounds: { min: { toArray: () => [0, 0, 0] }, max: { toArray: () => [1, 1, 1] } },
        coffee: { bounds: { min: { toArray: () => [0, 0, 0] }, max: { toArray: () => [1, 1, 1] } } },
        bookcase: { books: [] }, dispose: () => disposed++,
      };
    } },
    "@/lib/exploration/access": access,
    "@/lib/wallet-auth": {
      AUTH_COOKIE: "session",
      getWalletSession: async () => session,
      walletLocationAccess: async () => { accessCalls++; if (accessResult instanceof Error) throw accessResult; return accessResult; },
    },
  }).exports;
  function request(scene = "exterior", wallet = address) {
    const req = new Request(`https://garyghosts.xyz/api/explore/ammons-house?scene=${scene}`, {
      headers: { "X-Wallet-Address": wallet },
    });
    req.cookies = { get: () => ({ value: "session" }) };
    return route.GET(req);
  }

  assert.equal((await request("unknown")).status, 400);
  assert.equal((await request()).status, 401);
  session = { address };
  assert.equal((await request("exterior", "0x2222222222222222222222222222222222222222")).status, 401);
  assert.equal(accessCalls, 0);
  assert.equal(builds, 0);
  assert.equal((await request()).status, 403);
  assert.equal(builds, 0);
  accessResult = new Error("RPC unavailable");
  assert.equal((await request()).status, 503);
  assert.equal(builds, 0);
  accessResult = { canAccessHouse: true };
  const exterior = await request();
  assert.equal(exterior.status, 200);
  assert.match(exterior.headers.get("Cache-Control"), /private, no-store/);
  assert.equal((await exterior.json()).metadata.door, "Front door");
  assert.equal(disposed, 1);
  const interior = await request("interior");
  assert.equal(interior.status, 200);
  assert.deepEqual((await interior.json()).metadata.frontDoor, "Porch door");
  assert.equal(disposed, 2);
  limited = true;
  assert.equal((await request()).status, 429);
  assert.equal(accessCalls, 4);
  assert.equal(builds, 2);
});

test("authorized house responses keep scene transforms, artwork and working day/night lights", async t => {
  const THREE = require("three");
  const { fetchAmmonsScene, disposeAmmonsScene } = require("../src/lib/ammons-house-model-client.ts");
  const { createAmmonsInteriorRuntime } = require("../src/lib/ammons-interior-runtime.ts");
  const { setHouseShadows } = require("../src/lib/exploration/ceiling-shadows.ts");
  const route = loadRoute("src/app/api/explore/ammons-house/route.ts", {
    "@/lib/api-protection": { checkApiRateLimit: () => undefined },
    "@/lib/ammons-house-model": require("../src/lib/ammons-house-model.ts"),
    "@/lib/ammons-interior-model": require("../src/lib/ammons-interior-model.ts"),
    "@/lib/exploration/access": access,
    "@/lib/wallet-auth": {
      AUTH_COOKIE: "session", getWalletSession: async () => ({ address }), walletLocationAccess: async () => houseOnly,
    },
  }).exports;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const request = new Request("https://garyghosts.xyz" + url, init);
    request.cookies = { get: () => ({ value: "session" }) };
    return route.GET(request);
  });
  const exterior = await (await fetch("/api/explore/ammons-house?scene=exterior", {
    headers: { "X-Wallet-Address": address },
  })).json();
  const outside = new THREE.ObjectLoader().parse(exterior.scene);
  t.after(() => disposeAmmonsScene(outside));
  assert.deepEqual(outside.getObjectByName(exterior.metadata.door).position.toArray(), [-0.12, 1.88, 3.85]);
  const { group, metadata } = await fetchAmmonsScene("interior", address, new AbortController().signal);
  const model = createAmmonsInteriorRuntime(group, metadata);
  t.after(() => model.dispose());
  assert.deepEqual(group.getObjectByName("Coffee cup").position.toArray(), [-1.35, 0.585, 1.46]);
  assert.ok(model.bookcase.books.length > 0);
  const materials = new Map();
  group.traverse(part => { if (part.material) materials.set(part.material.name, part.material); });
  assert.ok([...materials.values()].some(mat => mat.customProgramCacheKey().startsWith("weather-")));
  const glow = materials.get("Ammons glow");
  assert.ok(glow.isSpriteMaterial);
  model.setNight(true);
  assert.equal(glow.opacity, 0.48);
  model.setNight(false);
  assert.equal(glow.opacity, 0.23);
  const lamps = group.children.filter(part => part.isSpotLight);
  assert.equal(lamps.length, 3);
  setHouseShadows(group, true);
  assert.ok(lamps.every(light => light.castShadow && light.shadow.autoUpdate && light.target.position.y < light.position.y));
  setHouseShadows(group, false);
  assert.ok(lamps.every(light => !light.shadow.autoUpdate && light.shadow.needsUpdate));
});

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
    "./exploration/access": access,
  });
  const wallet = privateKeyToAccount(generatePrivateKey());
  const { nonce, message, expiresAt } = await auth.createWalletChallenge(wallet.address.toLowerCase());
  const parsed = siwe.parseSiweMessage(message);
  assert.equal(parsed.statement,access.ownershipStatement);
  assert.match(nonce, /^[a-zA-Z0-9]{8,}$/);
  assert.equal(parsed.address, wallet.address);
  assert.equal(parsed.uri, "https://garyghosts.xyz");
  assert.equal(parsed.expirationTime.toISOString(), expiresAt);
  assert.equal(parsed.expirationTime - parsed.issuedAt, 300_000);
  assert.ok(siwe.validateSiweMessage({
    message: parsed, nonce, address: wallet.address, domain: "garyghosts.xyz", chainId: 1,
  }));
  const signature = await wallet.signMessage({ message });
  const { verifyWallet } = require("../src/lib/verify-wallet.ts");
  const originalFetch = global.fetch;
  try {
    let prompt = message;
    global.fetch = async path => Response.json(path.endsWith("/challenge")
      ? {message:prompt,nonce}
      : {authenticated:true,address:wallet.address});
    let signed = 0;
    const sign = async value => { signed++; assert.equal(value,message); return signature; };
    const session = await verifyWallet(wallet.address,sign);
    assert.equal(session.address,wallet.address);
    await assert.rejects(verifyWallet(address,sign),/challenge/);
    prompt = message.replace(access.ownershipStatement,"Unexpected message");
    await assert.rejects(verifyWallet(wallet.address,sign),/challenge/);
    assert.equal(signed,1);
  } finally {
    global.fetch = originalFetch;
  }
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
    async walletLocationAccess() { order.push("ownership"); return houseOnly; },
    async createWalletSession(value) { order.push("session"); assert.equal(value, address); return "session-id"; },
  };
  const route = verifyRoute(auth);
  const response = await route.POST(new Request("https://garyghosts.xyz/api/auth/verify", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: true, address, ...houseOnly });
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
    async walletLocationAccess() { return neither; },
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
    async walletLocationAccess() { return both; },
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
    async walletLocationAccess() { ownershipChecks++; return both; },
    async deleteWalletSession(value) { deletedSession = value; },
  };
  const route = sessionRoute(auth);
  const request = { cookies: { get(name) { assert.equal(name, auth.AUTH_COOKIE); return { value: "session-id" }; } } };
  const allowedResponse = await route.GET(request);
  assert.equal(allowedResponse.status, 200);
  assert.deepEqual(await allowedResponse.json(), { authenticated: true, address, ...both });

  auth.walletLocationAccess = async () => { ownershipChecks++; return houseOnly; };
  assert.deepEqual(await (await route.GET(request)).json(), { authenticated: true, address, ...houseOnly });
  assert.equal(deletedSession, undefined);
  auth.walletLocationAccess = async () => { ownershipChecks++; return neither; };
  const revokedResponse = await route.GET(request);
  assert.deepEqual(await revokedResponse.json(), { authenticated: false });
  assert.equal(deletedSession, "session-id");
  assert.equal(route.getDeletedCookie(), auth.AUTH_COOKIE);
  assert.equal(ownershipChecks, 3);
});

const previewWallets = [
  "0xcbBcf40247425932d728585dA2678567e7F8E42f",
  "0xD51AA828589D2acc888E773520A74B4F60480FB5",
];

previewWallets.forEach(preview => test(`hospital preview requires a verified session for ${preview}`, async () => {
  const signed = preview.toLowerCase();
  const hospitalOnly = { canAccessHouse: false, canAccessHospital: true };
  assert.equal(access.hospitalMode(undefined), "locked");
  assert.equal(access.hospitalMode(address), "locked");
  assert.equal(access.hospitalMode(signed), "preview");
  assert.deepEqual(access.locationAccess(signed, [0n,0n]), hospitalOnly);
  assert.deepEqual(access.locationAccess(preview, [1n,0n]), both);
  assert.deepEqual(access.locationAccess(address, [2n,3n]), houseOnly);

  let session, built = 0;
  const auth = {
    AUTH_COOKIE: "__Host-garyghosts_session",
    AUTH_TTL_SECONDS: 43200,
    async consumeChallenge() { return { ...body, address: preview }; },
    async verifyWalletSignature() { return true; },
    async walletLocationAccess(wallet) { return access.locationAccess(wallet, [0n,0n]); },
    async createWalletSession(wallet) {
      session = { sessionId: "session-id", address: wallet.toLowerCase() };
      return session.sessionId;
    },
    async getWalletSession() { return session; },
  };
  const { exports: route } = loadRoute("src/app/api/explore/st-marys/route.ts", {
    "@/lib/wallet-auth": auth,
    "@/lib/exploration/access": access,
    "@/lib/st-marys/exterior": { hospitalExteriorPlan() { built++; return "street"; } },
    "@/lib/st-marys/interior": { hospitalInteriorPlan() { built++; return "floor"; } },
  });
  const request = wallet => ({
    cookies: { get: () => ({ value: "session-id" }) },
    headers: { get: name => name === "X-Wallet-Address" ? wallet : null },
  });
  assert.equal((await route.GET(request(preview))).status, 401);
  session = { sessionId: "old", address, canAccessHospital: true };
  const denied = await route.GET(request(address));
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "coming soon" });
  assert.equal((await route.GET(request(preview))).status, 401);
  assert.equal(built, 0);

  session = undefined;
  const verify = () => verifyRoute(auth).POST(new Request("https://garyghosts.xyz/api/auth/verify", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, address: preview }),
  }));
  auth.verifyWalletSignature = async () => false;
  assert.equal((await verify()).status, 401);
  assert.equal(session, undefined);
  auth.verifyWalletSignature = async () => true;
  assert.deepEqual(await (await verify()).json(), { authenticated: true, address: preview, ...hospitalOnly });
  const restored = await sessionRoute(auth).GET(request(preview));
  assert.deepEqual(await restored.json(), { authenticated: true, address: signed, ...hospitalOnly });
  assert.equal((await route.GET(request(address))).status, 401);
  const otherPreview = previewWallets.find(wallet => wallet !== preview);
  assert.equal((await route.GET(request(otherPreview))).status, 401);
  const response = await route.GET(request(preview));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await response.json(), { street: "street", floor: "floor" });
  assert.equal(built, 2);
}));

test("the hospital checks both balances at one block when public holder access resumes", async () => {
  const publicAccess = { ...access, hospitalMode: () => "holders", locationAccess: (_, balances) => access.holderAccess(balances) };
  const og = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const v2 = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const config = { gen2Contract: v2 };
  let balances = [], signedIn = false, reads = 0, plansBuilt = 0;
  const ogReadClient = {
    async getBlockNumber({ cacheTime }) { assert.equal(cacheTime, 0); return 123n; },
    async multicall({ contracts, blockNumber }) {
      reads++;
      assert.equal(blockNumber, 123n);
      assert.equal(contracts.length, balances.length);
      return balances.map((balance,i) => {
        assert.equal(contracts[i].address, [og,v2][i]);
        assert.equal(contracts[i].functionName, "balanceOf");
        assert.equal(contracts[i].args[0], address);
        return balance === undefined ? { status: "failure" } : { status: "success", result: balance };
      });
    },
  };
  const { exports: auth } = loadRoute("src/lib/wallet-auth.ts", {
    "server-only": {}, "node:crypto": require("node:crypto"), viem, "viem/siwe": siwe,
    "./redis": {}, "./config": config, "./mint-target": { OG_MAINNET_ADDRESS: og },
    "./og-gallery-server": { ogReadClient }, "./og-gallery": {}, "./exploration/access": publicAccess,
  });
  const { exports: route } = loadRoute("src/app/api/explore/st-marys/route.ts", {
    "@/lib/wallet-auth": { ...auth, getWalletSession: async () => signedIn ? { address } : null },
    "@/lib/exploration/access": publicAccess,
    "@/lib/st-marys/exterior": { hospitalExteriorPlan() { plansBuilt++; return "street"; } },
    "@/lib/st-marys/interior": { hospitalInteriorPlan() { plansBuilt++; return "floor"; } },
  });
  const request = (wallet = address) => route.GET({
    cookies: { get: () => ({ value: "session-id" }) },
    headers: { get: name => name === "X-Wallet-Address" ? wallet : null },
  });
  assert.equal((await request()).status, 401);
  signedIn = true;
  assert.equal((await request(og)).status, 401);
  assert.equal(reads, 0);
  for (balances of [[0n,0n], [1n,0n], [0n,1n], [undefined,1n]]) {
    assert.equal((await request()).status, 403);
  }
  balances = [0n,undefined];
  assert.equal((await request()).status, 503);
  assert.equal(plansBuilt, 0);
  for (balances of [[2n,0n], [1n,1n], [0n,2n], [3n,undefined]]) {
    const response = await request();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.deepEqual(await response.json(), { street: "street", floor: "floor" });
  }
  balances = [1n,0n];
  assert.equal((await request()).status, 403);
  config.gen2Contract = "0x" + og.slice(2).toUpperCase();
  balances = [1n];
  assert.equal((await request()).status, 403);
  assert.equal(plansBuilt, 8);
});
