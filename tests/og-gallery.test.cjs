const test = require("node:test");
const assert = require("node:assert/strict");
require("./load-typescript.cjs");
const { getOwnedOgGhosts, ogGalleryQueryKey } = require("../src/lib/og-gallery.ts");
const { fetchGhostMetadata, ipfsUrls } = require("../src/lib/nft-metadata.ts");
const { OG_MAINNET_ADDRESS } = require("../src/lib/mint-target.ts");

const wallet = "0x1111111111111111111111111111111111111111";
const otherWallet = "0x2222222222222222222222222222222222222222";
const cid = "QmPCx9HGKDqnJTXn2hsb1pCoQUeKm5LCLWMcJzLchywSxc";
const uri = "ipfs://" + cid + "/100.json";

function mockClient({ balance = 2n, owned = [100, 749], unavailable = [], badUris = [], balanceError, uriError } = {}) {
  const calls = [];
  const client = {
    getBlockNumber: async () => 123456n,
    readContract: async request => {
      assert.equal(request.address, OG_MAINNET_ADDRESS);
      assert.equal(request.functionName, "balanceOf");
      assert.equal(request.blockNumber, 123456n);
      if (balanceError) throw balanceError;
      return balance;
    },
    multicall: async request => {
      calls.push(request);
      assert.equal(request.blockNumber, 123456n);
      assert.equal(request.allowFailure, true);
      if (uriError && request.contracts[0].functionName === "tokenURI") throw uriError;
      return request.contracts.map(contract => {
        assert.equal(contract.address, OG_MAINNET_ADDRESS);
        assert.ok(["ownerOf", "tokenURI"].includes(contract.functionName));
        const id = Number(contract.args[0]);
        if (contract.functionName === "ownerOf") {
          if (owned.includes(id) && !unavailable.includes(id)) return { status: "success", result: wallet };
          if (id === 3) return { status: "success", result: otherWallet };
        } else if (!badUris.includes(id)) {
          return { status: "success", result: "ipfs://" + cid + "/" + id + ".json" };
        }
        return { status: "failure", error: new Error("Read unavailable or token does not exist") };
      });
    },
  };
  return { client, calls };
}

test("finds randomly assigned high token IDs and reconciles the full wallet balance at one block", async () => {
  const { client, calls } = mockClient();
  const result = await getOwnedOgGhosts(client, wallet);
  assert.equal(result.balance, 2);
  assert.deepEqual(result.tokens.map(token => token.tokenId), [100, 749]);
  assert.equal(result.blockNumber, 123456n);
  assert.ok(calls.some(call => call.contracts.some(contract => contract.args[0] === 750n)));
});

test("an on-chain zero balance returns empty without scanning the collection", async () => {
  const { client, calls } = mockClient({ balance: 0n });
  assert.deepEqual((await getOwnedOgGhosts(client, wallet)).tokens, []);
  assert.equal(calls.length, 0);
});

test("a failed balance read is an error, not an empty collection", async () => {
  const { client } = mockClient({ balanceError: new Error("Provider failed") });
  await assert.rejects(getOwnedOgGhosts(client, wallet), /Provider failed/);
});

test("an incomplete ownership scan cannot silently omit a ghost", async () => {
  const { client } = mockClient({ unavailable: [749] });
  await assert.rejects(getOwnedOgGhosts(client, wallet), /verify every OG ghost/);
});

test("failed tokenURI reads keep verified owned tokens in the gallery", async () => {
  const { client } = mockClient({ badUris: [749] });
  const result = await getOwnedOgGhosts(client, wallet);
  assert.equal(result.tokens.length, 2);
  assert.equal(result.tokens[1].tokenId, 749);
  assert.equal(result.tokens[1].tokenURI, undefined);
});

test("a metadata RPC outage keeps the verified ownership count", async () => {
  const { client } = mockClient({ uriError: new Error("Metadata RPC outage") });
  const result = await getOwnedOgGhosts(client, wallet);
  assert.equal(result.balance, 2);
  assert.deepEqual(result.tokens.map(token => token.tokenId), [100, 749]);
  assert.equal(result.tokens[0].tokenURI, undefined);
});

test("invalid wallets and aborted lookups never perform ownership reads", async () => {
  const { client, calls } = mockClient();
  await assert.rejects(getOwnedOgGhosts(client, "0x0000000000000000000000000000000000000000"), /valid wallet/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(getOwnedOgGhosts(client, wallet, controller.signal), error => error.name === "AbortError");
  assert.equal(calls.length, 0);
});

test("gallery cache keys separate wallets and normalize address case", () => {
  assert.notDeepEqual(ogGalleryQueryKey(wallet), ogGalleryQueryKey(otherWallet));
  const address = "0xd62c593D819174faF75eBB46A7BAa93CbedcBeFA";
  assert.deepEqual(ogGalleryQueryKey(address), ogGalleryQueryKey(address.toLowerCase()));
});

test("IPFS normalization preserves case-sensitive CIDs and selects approved gateways", () => {
  assert.equal(ipfsUrls(uri)[0], "https://ipfs.filebase.io/ipfs/" + cid + "/100.json");
  assert.equal(ipfsUrls("https://ipfs.io/ipfs/" + cid + "/100.json")[0], ipfsUrls(uri)[0]);
});

test("metadata and image URLs cannot redirect reads to arbitrary hosts or traversal paths", () => {
  for (const value of [
    "http://127.0.0.1/private", "https://example.com/ipfs/" + cid,
    "javascript:alert(1)", "data:image/svg+xml,unsafe", "ipfs://" + cid + "/%2e%2e/private",
    "ipfs://" + cid + "/%2fprivate", "ipfs://not-a-cid/100.json",
  ]) assert.throws(() => ipfsUrls(value));
});

test("metadata retries another gateway after rate limiting", async () => {
  const requests = [];
  const metadata = await fetchGhostMetadata(uri, undefined, async url => {
    requests.push(url);
    if (requests.length === 1) return new Response("Rate limited", { status: 429 });
    return Response.json({ name: "Gary Ghosts #100", image: "ipfs://" + cid + "/100.png" });
  });
  assert.equal(requests.length, 2);
  assert.equal(metadata.name, "Gary Ghosts #100");
  assert.equal(metadata.images.length, 4);
  assert.ok(metadata.images[0].startsWith("https://ipfs.filebase.io/ipfs/"));
});

test("unsafe or unavailable metadata is an artwork error, not an ownership result", async () => {
  await assert.rejects(fetchGhostMetadata(uri, undefined, async () =>
    Response.json({ image: "http://127.0.0.1/private" })), /temporarily unavailable/);
  await assert.rejects(fetchGhostMetadata(uri, undefined, async () =>
    new Response("Invalid JSON")), /temporarily unavailable/);
});

test("metadata rejects oversized responses and honors disconnection cancellation", async () => {
  await assert.rejects(fetchGhostMetadata(uri, undefined, async () =>
    new Response("{}", { headers: { "content-length": "200001" } })), /temporarily unavailable/);
  const controller = new AbortController();
  controller.abort();
  let called = false;
  await assert.rejects(fetchGhostMetadata(uri, controller.signal, async () => {
    called = true;
    return Response.json({});
  }), error => error.name === "AbortError");
  assert.equal(called, false);
});

test("trait metadata preserves text, numeric zero and boolean values while rejecting malformed traits", async () => {
  const metadata = await fetchGhostMetadata(uri, undefined, async () => Response.json({
    name: "Gary Ghosts #100",
    image: "ipfs://" + cid + "/100.png",
    attributes: [
      { trait_type: "BACKGROUND", value: "Basic Brown" },
      { trait_type: "LEVEL", value: 0 },
      { trait_type: "GLOW", value: false },
      { trait_type: "INVALID", value: { unsafe: "object" } },
      { trait_type: "", value: "Missing type" },
      null,
    ],
  }));
  assert.deepEqual(metadata.attributes, [
    { traitType: "BACKGROUND", value: "Basic Brown" },
    { traitType: "LEVEL", value: "0" },
    { traitType: "GLOW", value: "false" },
  ]);
});

test("a complete indexed result is verified against Ethereum without scanning unrelated IDs", async () => {
  const { client, calls } = mockClient();
  const result = await getOwnedOgGhosts(client, wallet, undefined, async () => [
    { tokenId: 100 }, { tokenId: 749 }, { tokenId: 100 },
  ]);
  assert.deepEqual(result.tokens.map(token => token.tokenId), [100, 749]);
  assert.equal(calls.filter(call => call.contracts[0].functionName === "ownerOf").length, 1);
  assert.equal(calls[0].contracts.length, 2);
});

test("missing, stale or failed indexer results fall back to the full contract lookup", async () => {
  for (const indexed of [
    async () => [{ tokenId: 100 }],
    async () => [{ tokenId: 3 }, { tokenId: 100 }],
    async () => [],
    async () => { throw new Error("Indexer offline"); },
  ]) {
    const { client } = mockClient();
    const result = await getOwnedOgGhosts(client, wallet, undefined, indexed);
    assert.deepEqual(result.tokens.map(token => token.tokenId), [100, 749]);
  }
});

const { fetchOpenSeaOgTokens } = require("../src/lib/opensea.ts");
const { nftImageUrls } = require("../src/lib/nft-metadata.ts");

test("OpenSea reads every page, filters the exact OG contract, deduplicates IDs and keeps the key out of results", async () => {
  const requests = [];
  const key = "unit-test-only-not-a-real-key";
  const result = await fetchOpenSeaOgTokens(wallet, key, async (url, options) => {
    requests.push(String(url));
    assert.equal(options.headers["X-API-KEY"], key);
    assert.equal(new URL(url).searchParams.get("collection"), "gary-ghosts");
    assert.equal(new URL(url).searchParams.get("include_auto_hidden"), "true");
    if (requests.length === 1) return Response.json({
      next: "next-page",
      nfts: [
        { contract: OG_MAINNET_ADDRESS.toUpperCase(), identifier: "100", name: "Gary Ghosts #100", display_image_url: "https://i.seadn.io/example/100.png", traits: [{ trait_type: "EYES", value: "Cyclops Eye" }] },
        { contract: otherWallet, identifier: "99" },
        { contract: OG_MAINNET_ADDRESS, identifier: "751" },
      ],
    });
    assert.equal(new URL(url).searchParams.get("next"), "next-page");
    return Response.json({ next: null, nfts: [{ contract: OG_MAINNET_ADDRESS, identifier: "749" }, { contract: OG_MAINNET_ADDRESS, identifier: "100" }] });
  });
  assert.equal(requests.length, 2);
  assert.deepEqual(result.map(token => token.tokenId), [100, 749]);
  assert.equal(result[0].metadata.name, "Gary Ghosts #100");
  assert.deepEqual(result[0].metadata.attributes, [{ traitType: "EYES", value: "Cyclops Eye" }]);
  assert.ok(!JSON.stringify(result).includes(key));
});

test("OpenSea pagination loops and API failures cannot become a successful empty gallery", async () => {
  await assert.rejects(fetchOpenSeaOgTokens(wallet, "unit-test-only", async () =>
    Response.json({ next: "repeating", nfts: [] })), /pagination/);
  await assert.rejects(fetchOpenSeaOgTokens(wallet, "unit-test-only", async () =>
    new Response("Denied", { status: 401 })), /unavailable/);
});

test("cached image URLs are restricted to IPFS or approved OpenSea CDN hosts", () => {
  assert.equal(nftImageUrls("https://i.seadn.io/example/100.png")[0], "https://i.seadn.io/example/100.png");
  assert.throws(() => nftImageUrls("https://untrusted.example/100.png"));
  assert.throws(() => nftImageUrls("http://127.0.0.1/private"));
});

test("the OpenSea server route validates wallets and reports an unconfigured optional source without exposing a key", async () => {
  const { GET } = require("../src/app/api/og-ghosts/route.ts");
  const original = process.env.OPENSEA_API_KEY;
  delete process.env.OPENSEA_API_KEY;
  try {
    const invalid = await GET(new Request("http://localhost/api/og-ghosts?address=invalid"));
    assert.equal(invalid.status, 400);
    const response = await GET(new Request("http://localhost/api/og-ghosts?address=" + wallet));
    assert.deepEqual(await response.json(), { available: false });
  } finally {
    if (original === undefined) delete process.env.OPENSEA_API_KEY;
    else process.env.OPENSEA_API_KEY = original;
  }
});


test("a configured OpenSea route returns NFT data without its key and falls back cleanly on upstream failure", async () => {
  const { GET } = require("../src/app/api/og-ghosts/route.ts");
  const originalKey = process.env.OPENSEA_API_KEY;
  const originalFetch = global.fetch;
  const key = "route-unit-test-not-a-real-key";
  process.env.OPENSEA_API_KEY = key;
  try {
    global.fetch = async (url, options) => {
      assert.equal(new URL(url).hostname, "api.opensea.io");
      assert.equal(options.headers["X-API-KEY"], key);
      return Response.json({ nfts: [{
        contract: OG_MAINNET_ADDRESS, identifier: "100", name: "Gary Ghosts #100",
        display_image_url: "https://i.seadn.io/example/100.png",
        traits: [{ trait_type: "EYES", value: "Cyclops Eye" }],
      }], next: null });
    };
    const response = await GET(new Request("http://localhost/api/og-ghosts?address=" + wallet));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.available, true);
    assert.equal(body.tokens[0].tokenId, 100);
    assert.equal(body.tokens[0].metadata.attributes[0].value, "Cyclops Eye");
    assert.ok(!JSON.stringify(body).includes(key));

    global.fetch = async () => new Response("Upstream error " + key, { status: 401 });
    const unavailable = await GET(new Request("http://localhost/api/og-ghosts?address=0x2222222222222222222222222222222222222222"));
    assert.deepEqual(await unavailable.json(), { available: false });
    assert.equal(unavailable.headers.get("Cache-Control"), "no-store");
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENSEA_API_KEY;
    else process.env.OPENSEA_API_KEY = originalKey;
  }
});
