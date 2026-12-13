const test = require("node:test");
const assert = require("node:assert/strict");
require("./load-typescript.cjs");
const {
  createRequestLimiter, fetchOwnedOgGhosts, fetchOgMetadata, ghostImageProps, ghostImageSources,
  OG_GALLERY_PAGE_SIZE, OG_METADATA_CONCURRENCY,
} = require("../src/lib/og-gallery-client.ts");
const { createMetadataLoader, loadVerifiedOgGhosts } = require("../src/lib/og-gallery-server.ts");
const { fetchGhostMetadata } = require("../src/lib/nft-metadata.ts");
const { OG_MAINNET_ADDRESS } = require("../src/lib/mint-target.ts");

const cid = "QmPCx9HGKDqnJTXn2hsb1pCoQUeKm5LCLWMcJzLchywSxc";
const uri = "ipfs://" + cid + "/100.json";
const wallet = "0x1111111111111111111111111111111111111111";
const metadata = { name: "Gary Ghosts #100", images: ["https://gateway.pinata.cloud/ipfs/" + cid + "/100.png"], attributes: [{ traitType: "EYES", value: "Cyclops Eye" }] };
const tick = () => new Promise(resolve => setImmediate(resolve));

test("cached IPFS image lists pick up the independent gateway without losing CDN images", () => {
  const sources = ghostImageSources([
    "https://i.seadn.io/example/100.png",
    "https://gateway.pinata.cloud/ipfs/" + cid + "/100.png",
    "https://ipfs.io/ipfs/" + cid + "/100.png",
    "https://untrusted.example/original.png",
  ]);
  assert.equal(sources[0], "https://i.seadn.io/example/100.png");
  assert.equal(sources[1], "https://ipfs.filebase.io/ipfs/" + cid + "/100.png");
  assert.equal(sources.length, 5);
  assert.equal(new Set(sources).size, sources.length);
  const optimized = new URL(ghostImageProps(sources[1]).src, "https://site.example");
  assert.equal(optimized.searchParams.get("url"), sources[1]);
  assert.equal(optimized.searchParams.get("w"), "640");
});

test("opening a ghost keeps the successful thumbnail gateway first", () => {
  const working = "https://ipfs.io/ipfs/" + cid + "/100.png";
  const sources = ghostImageSources(metadata.images, working);
  assert.equal(sources[0], working);
  assert.equal(sources.filter(source => source === working).length, 1);
  assert.equal(ghostImageSources(metadata.images)[0], "https://ipfs.filebase.io/ipfs/" + cid + "/100.png");
});

test("a successful OpenSea image survives the separate trait lookup's IPFS-only source list", () => {
  const working = "https://i.seadn.io/example/100.png";
  assert.equal(ghostImageSources(metadata.images, working)[0], working);
  assert.deepEqual(ghostImageSources([], working), [working]);
  for (const unsafe of ["https://untrusted.example/100.png", "javascript:alert(1)", "https://secret@i.seadn.io/100.png"]) {
    assert.deepEqual(ghostImageSources(metadata.images, unsafe), ghostImageSources(metadata.images));
  }
});

test("gallery images stay bounded at 640 pixels on high-density phones; only an opened ghost can use 1080", () => {
  assert.equal(OG_GALLERY_PAGE_SIZE, 6);
  const thumbnail = ghostImageProps(metadata.images[0]);
  const detail = ghostImageProps(metadata.images[0], true);
  assert.equal(thumbnail.width, 640);
  assert.equal(detail.width, 1080);
  assert.match(thumbnail.srcSet, /384w/);
  assert.match(thumbnail.srcSet, /640w/);
  assert.ok(!thumbnail.srcSet.includes("1080"));
  for (const candidate of thumbnail.srcSet.split(", ")) {
    const [source, width] = candidate.split(" ");
    const url = new URL(source, "https://site.example");
    assert.equal(url.pathname, "/_next/image");
    assert.ok(Number(url.searchParams.get("w")) <= 640);
    assert.equal(Number(url.searchParams.get("w")), Number(width.slice(0, -1)));
  }
  assert.throws(() => ghostImageProps("https://untrusted.example/original.png"));
});

test("switching IPFS gateways actually changes the optimized image request", () => {
  const first = ghostImageProps("https://gateway.pinata.cloud/ipfs/" + cid + "/100.png");
  const second = ghostImageProps("https://ipfs.io/ipfs/" + cid + "/100.png");
  assert.notEqual(first.src, second.src);
  assert.equal(new URL(first.src, "https://site.example").searchParams.get("url"), metadata.images[0]);
  assert.match(new URL(second.src, "https://site.example").searchParams.get("url"), /^https:\/\/ipfs.io\//);
});

test("metadata concurrency is capped and cancelling queued work does not start another request", async () => {
  const run = createRequestLimiter(OG_METADATA_CONCURRENCY);
  let active = 0, peak = 0, started = 0;
  const releases = [];
  const work = () => {
    started++;
    active++;
    peak = Math.max(peak, active);
    return new Promise(resolve => releases.push(() => { active--; resolve(started); }));
  };
  const first = run(work);
  const second = run(work);
  const controller = new AbortController();
  const cancelled = run(work, controller.signal);
  const cancelledCheck = assert.rejects(cancelled, error => error.name === "AbortError");
  const fourth = run(work);
  await tick();
  assert.equal(started, 2);
  controller.abort();
  await cancelledCheck;
  releases.shift()();
  await first;
  await tick();
  assert.equal(started, 3);
  assert.equal(peak, 2);
  while (releases.length) releases.shift()();
  await Promise.all([second, fourth]);
});

test("a failed metadata request releases the next slot instead of wedging the gallery", async () => {
  const run = createRequestLimiter(1);
  const failed = run(async () => { throw new Error("Gateway down"); });
  const next = run(async () => "next ghost");
  await assert.rejects(failed, /Gateway down/);
  assert.equal(await next, "next ghost");
});

test("mobile ownership fetching uses one same-origin request; provider failures cannot become zero holdings", async () => {
  const original = global.fetch;
  try {
    let requests = 0;
    global.fetch = async path => {
      requests++;
      assert.equal(path, "/api/og-ghosts/owned?address=" + wallet);
      return Response.json({ balance: 1, tokens: [{ tokenId: 100, tokenURI: uri }], blockNumber: "123" });
    };
    assert.equal((await fetchOwnedOgGhosts(wallet)).tokens[0].tokenId, 100);
    assert.equal(requests, 1);
    global.fetch = async () => new Response("RPC unavailable", { status: 503 });
    await assert.rejects(fetchOwnedOgGhosts(wallet), /temporarily unavailable/);
    global.fetch = async () => Response.json({ balance: 2, tokens: [{ tokenId: 100 }] });
    await assert.rejects(fetchOwnedOgGhosts(wallet), /full OG collection/);
    global.fetch = async () => Response.json({ balance: 2, tokens: [{ tokenId: 100 }, { tokenId: 100 }] });
    await assert.rejects(fetchOwnedOgGhosts(wallet), /Invalid OG collection/);
  } finally { global.fetch = original; }
});

test("mobile metadata requests stay on the app origin and honor disconnection cancellation", async () => {
  const original = global.fetch;
  try {
    let calls = 0;
    global.fetch = async path => {
      calls++;
      assert.equal(path, "/api/og-ghosts/metadata?tokenId=100");
      return Response.json(metadata);
    };
    assert.equal((await fetchOgMetadata(100)).attributes[0].value, "Cyclops Eye");
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(fetchOgMetadata(101, controller.signal), error => error.name === "AbortError");
    assert.equal(calls, 1);
  } finally { global.fetch = original; }
});

test("server metadata coalesces duplicate reads and caches successes using the real pinned token URI", async () => {
  let reads = 0, fetches = 0;
  const load = createMetadataLoader({
    readContract: async request => {
      reads++;
      assert.equal(request.address, OG_MAINNET_ADDRESS);
      assert.equal(request.functionName, "tokenURI");
      assert.deepEqual(request.args, [100n]);
      await tick();
      return uri;
    },
  }, async source => {
    fetches++;
    assert.equal(source, uri);
    return metadata;
  });
  const results = await Promise.all([load(100), load(100)]);
  assert.deepEqual(results, [metadata, metadata]);
  assert.deepEqual(await load(100), metadata);
  assert.equal(reads, 1);
  assert.equal(fetches, 1);
  await assert.rejects(load(751), /Invalid OG token/);
  assert.equal(reads, 1);
});

test("failed server metadata is retryable and never cached as a successful empty image", async () => {
  let attempts = 0;
  const load = createMetadataLoader({ readContract: async () => uri }, async () => {
    if (++attempts === 1) throw new Error("Gateway down");
    return metadata;
  });
  await assert.rejects(load(100), /Gateway down/);
  assert.deepEqual(await load(100), metadata);
  assert.equal(attempts, 2);
});

test("oversized chunked IPFS responses are cancelled before buffering the entire body", async () => {
  let cancellations = 0;
  let chunks = 0;
  await assert.rejects(fetchGhostMetadata(uri, undefined, async () => new Response(new ReadableStream({
    pull(controller) { chunks++; controller.enqueue(new Uint8Array(100_001)); },
    cancel() { cancellations++; },
  }))), /temporarily unavailable/);
  assert.equal(cancellations, 4);
  assert.ok(chunks < 20);
});

test("server ownership results remain complete and JSON serializable without on-device scanning", async () => {
  const result = await loadVerifiedOgGhosts(wallet, undefined, undefined, {
    getBlockNumber: async () => 123n,
    readContract: async () => 0n,
    multicall: async () => { throw new Error("Zero balance must not scan"); },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { tokens: [], balance: 0, blockNumber: "123" });
});

test("new gallery routes reject invalid input before any provider request", async () => {
  const owned = require("../src/app/api/og-ghosts/owned/route.ts");
  const details = require("../src/app/api/og-ghosts/metadata/route.ts");
  assert.equal((await owned.GET(new Request("http://localhost/api/og-ghosts/owned?address=invalid"))).status, 400);
  for (const value of ["0", "751", "-1", "100.5", "https://untrusted.example", ""]) {
    assert.equal((await details.GET(new Request("http://localhost/api/og-ghosts/metadata?tokenId=" + value))).status, 400);
  }
});
