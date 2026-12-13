const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const sharp = require("sharp");
const { preparePublicImages, watchPublicImages, webpRewrite, publicImagesPlugin } = require("../scripts/webp-images.cjs");
const { pathToRegexp } = require("next/dist/compiled/path-to-regexp");
const { prepareDestination } = require("next/dist/shared/lib/router/utils/prepare-destination");

// Windows cannot replace/delete files retained by libvips' file cache.
sharp.cache(false);

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gary-webp-"));
  await fs.mkdir(path.join(root, "public"));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith("gary-webp-"));
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });
  return { root, public: path.join(root, "public") };
}

function png(width = 12, height = 8, alpha = 0.5) {
  return sharp({ create: { width, height, channels: 4, background: { r: 235, g: 95, b: 31, alpha } } }).png().toBuffer();
}

async function waitFor(check) {
  const until = Date.now() + 10_000;
  do {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() < until);
  throw new Error("Timed out waiting for WebP conversion.");
}

test("conversion preserves originals, dimensions and the full alpha channel", async t => {
  const f = await fixture(t);
  const input = await png();
  await fs.writeFile(path.join(f.public, "ghost.PNG"), input);
  await preparePublicImages(f.root);
  const output = await fs.readFile(path.join(f.public, "ghost.webp"));
  const meta = await sharp(output).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 12);
  assert.equal(meta.height, 8);
  assert.equal(meta.hasAlpha, true);
  assert.deepEqual(await sharp(output).extractChannel("alpha").raw().toBuffer(), await sharp(input).extractChannel("alpha").raw().toBuffer());
  assert.deepEqual(await fs.readFile(path.join(f.public, "ghost.PNG")), input);
});

test("new nested JPG and SVG images are converted and standalone WebP is retained", async t => {
  const f = await fixture(t);
  await fs.mkdir(path.join(f.public, "stories"));
  await fs.writeFile(path.join(f.public, "stories", "photo.JPG"), await sharp(await png()).jpeg().toBuffer());
  await fs.writeFile(path.join(f.public, "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><path fill="red" d="M0 0h10v10H0z"/></svg>');
  const existing = await sharp(await png()).webp().toBuffer();
  await fs.writeFile(path.join(f.public, "existing.WEBP"), existing);
  await preparePublicImages(f.root);
  assert.equal((await sharp(path.join(f.public, "stories", "photo.webp")).metadata()).format, "webp");
  assert.equal((await sharp(path.join(f.public, "logo.webp")).metadata()).hasAlpha, true);
  assert.deepEqual(await fs.readFile(path.join(f.public, "existing.WEBP")), existing);
});

test("animated images keep every frame and its timing", async t => {
  const f = await fixture(t);
  const pixels = Buffer.from([255, 0, 0, 255, 0, 0, 255, 255]);
  const gif = await sharp(pixels, { raw: { width: 1, height: 2, channels: 4, pageHeight: 1 } }).gif({ delay: [80, 140], loop: 0 }).toBuffer();
  await fs.writeFile(path.join(f.public, "animated.gif"), gif);
  await preparePublicImages(f.root);
  const metadata = await sharp(path.join(f.public, "animated.webp"), { animated: true }).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.pages, 2);
  assert.deepEqual(metadata.delay, [80, 140]);
});

test("unchanged images are skipped, replacements regenerate and missing outputs recover", async t => {
  const f = await fixture(t);
  const original = path.join(f.public, "ghost.png");
  const output = path.join(f.public, "ghost.webp");
  await fs.writeFile(original, await png());
  assert.equal((await preparePublicImages(f.root)).length, 1);
  const before = (await fs.stat(output)).mtimeMs;
  assert.deepEqual(await preparePublicImages(f.root), []);
  assert.equal((await fs.stat(output)).mtimeMs, before);
  await fs.writeFile(original, await png(24, 16));
  assert.equal((await preparePublicImages(f.root)).length, 1);
  assert.equal((await sharp(output).metadata()).width, 24);
  await fs.unlink(output);
  assert.equal((await preparePublicImages(f.root)).length, 1);
});

test("conflicting source names fail before either image is overwritten", async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.public, "ghost.png"), await png());
  await fs.writeFile(path.join(f.public, "ghost.jpg"), await sharp(await png()).jpeg().toBuffer());
  await assert.rejects(preparePublicImages(f.root), /Two source images/);
  assert.deepEqual((await fs.readdir(f.public)).sort(), ["ghost.jpg", "ghost.png"]);
});

test("the development watcher converts future images and subsequent edits", async t => {
  const f = await fixture(t);
  const errors = [];
  const close = watchPublicImages(f.root, error => errors.push(error));
  try {
    const original = path.join(f.public, "future.png");
    const output = path.join(f.public, "future.webp");
    await fs.writeFile(original, await png());
    await waitFor(async () => fs.access(output).then(() => true, () => false));
    await fs.writeFile(original, await png(24, 16));
    await waitFor(async () => (await sharp(output).metadata()).width === 24);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("original public URLs rewrite to WebP without intercepting framework or favicon routes", () => {
  const keys = [];
  const expression = pathToRegexp(webpRewrite.source, keys);
  for (const [input, expected] of [["/photo.jpg", "/photo.webp"], ["/stories/Foo.JPG", "/stories/Foo.webp"], ["/opensea-mark.svg", "/opensea-mark.webp"], ["/some.cool.png", "/some.cool.webp"]]) {
    const match = expression.exec(input);
    assert.ok(match);
    const params = Object.fromEntries(keys.map((key, index) => [key.name, match[index + 1]]));
    const result = prepareDestination({ destination: webpRewrite.destination, params, query: { v: "2" }, appendParamsToQuery: false });
    assert.equal(result.newUrl, expected);
    assert.equal(result.parsedDestination.query.v, "2");
  }
  for (const input of ["/_next/image", "/_next/static/media/ghost.png", "/api/example.jpg", "/icon.svg", "/future.webp"]) assert.equal(expression.test(input), false);
});

test("a future public PNG import is prepared before webpack and bundled as WebP", async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.public, "future.png"), await png());
  await fs.writeFile(path.join(f.root, "entry.cjs"), 'module.exports = require("./public/future.png");');
  const bundled = require("next/dist/compiled/webpack/webpack");
  bundled.init();
  const { webpack } = bundled;
  const compiler = webpack({
    mode: "development",
    context: f.root,
    entry: "./entry.cjs",
    output: { path: path.join(f.root, "dist"), filename: "index.cjs", assetModuleFilename: "[name][ext]" },
    module: { rules: [{ test: /\.(png|webp)$/i, type: "asset/resource" }] },
    plugins: [publicImagesPlugin(webpack, f.root)],
  });
  try {
    await new Promise((resolve, reject) => compiler.run((error, stats) => {
      if (error || stats.hasErrors()) reject(error || new Error(stats.toString({ all: false, errors: true })));
      else resolve();
    }));
    assert.equal((await sharp(path.join(f.root, "dist", "future.webp")).metadata()).format, "webp");
    assert.ok(!(await fs.readdir(path.join(f.root, "dist"))).some(name => name.endsWith(".png")));
  } finally { await new Promise(resolve => compiler.close(resolve)); }
});
