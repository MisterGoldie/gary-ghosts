const fs = require("node:fs/promises");
const { watch, existsSync } = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const sharp = require("sharp");

const sourceExtension = /\.(png|jpe?g|avif|gif|svg|tiff?)$/i;
const settingsVersion = 1; // Bump when changing the encoding profiles.
const preparing = new Map();
const watching = new Map();

// Originals remain the source of truth. Matching .webp files are generated assets.
function preparePublicImages(projectRoot = path.resolve(__dirname, "..")) {
  projectRoot = path.resolve(projectRoot);
  if (!preparing.has(projectRoot)) {
    preparing.set(projectRoot, convertPublicImages(projectRoot).finally(() => preparing.delete(projectRoot)));
  }
  return preparing.get(projectRoot);
}

async function convertPublicImages(projectRoot) {
  const publicRoot = path.join(projectRoot, "public");
  const cacheFile = path.join(projectRoot, ".cache", "webp-images.json");
  let cache = {};
  try { cache = JSON.parse(await fs.readFile(cacheFile, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }

  const sources = [];
  async function scan(directory) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await scan(file);
      else if (entry.isFile() && sourceExtension.test(entry.name)) sources.push(file);
    }
  }
  await scan(publicRoot);
  const destinations = new Set();
  for (const source of sources) {
    const destination = source.replace(sourceExtension, ".webp").toLowerCase();
    if (destinations.has(destination)) {
      throw new Error("Two source images would overwrite the same WebP: " + path.relative(publicRoot, source));
    }
    destinations.add(destination);
  }

  const nextCache = {};
  const converted = [];
  for (const source of sources.sort()) {
    const relative = path.relative(publicRoot, source).split(path.sep).join("/");
    const destination = source.replace(sourceExtension, ".webp");
    const input = await fs.readFile(source);
    const hash = createHash("sha256").update(input).update(String(settingsVersion)).digest("hex");
    const previous = cache[relative];
    let outputHash;
    try { outputHash = createHash("sha256").update(await fs.readFile(destination)).digest("hex"); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (previous?.hash === hash && previous.outputHash === outputHash) {
      nextCache[relative] = previous;
      continue;
    }

    const metadata = await sharp(input, { animated: true }).metadata();
    const output = await sharp(input, { animated: true }).webp({
      quality: relative.toLowerCase() === "cline.jpg" ? 95 : relative.toLowerCase() === "garymap.jpg" ? 88 : 92,
      alphaQuality: 100,
      lossless: metadata.format === "svg" || /^sidelogo\./i.test(path.basename(source)),
      smartSubsample: true,
      effort: 6,
      exact: true,
    }).toBuffer();
    const temporary = destination + "." + process.pid + ".tmp";
    await fs.writeFile(temporary, output);
    await fs.rename(temporary, destination);
    nextCache[relative] = {
      hash,
      outputHash: createHash("sha256").update(output).digest("hex"),
    };
    converted.push({ source: relative, originalBytes: input.length, webpBytes: output.length });
  }
  if (JSON.stringify(nextCache) !== JSON.stringify(cache)) {
    await fs.mkdir(path.dirname(cacheFile), { recursive: true });
    const temporary = cacheFile + "." + process.pid + ".tmp";
    await fs.writeFile(temporary, JSON.stringify(nextCache, null, 2) + "\n");
    await fs.rename(temporary, cacheFile);
  }
  return converted;
}

// Serialize conversions, including changes that arrive while an image is encoding.
function watchPublicImages(projectRoot, onError = console.error) {
  let timer;
  let pending = false;
  let running;
  let closed = false;
  async function refresh() {
    pending = true;
    if (running || closed) return running;
    running = (async () => {
      while (pending && !closed) {
        pending = false;
        try {
          const changed = await preparePublicImages(projectRoot);
          if (changed.length) console.log("[WebP] Updated " + changed.length + " image(s).");
        } catch (error) { onError(error); }
      }
    })();
    try { await running; } finally { running = undefined; }
  }
  const watcher = watch(path.join(projectRoot, "public"), { recursive: true }, (_event, filename) => {
    if (filename && !sourceExtension.test(String(filename)) && path.extname(String(filename))) return;
    clearTimeout(timer);
    timer = setTimeout(refresh, 250);
  });
  return async () => {
    closed = true;
    clearTimeout(timer);
    watcher.close();
    await running;
  };
}

// beforeFiles is required: public originals also exist and must not bypass WebP.
// Framework assets, API routes and Next's browser favicon are separate routes.
const webpRewrite = {
  source: "/:imagePath((?!_next/|api/|icon\\.svg$).+)\\.:extension(png|jpg|jpeg|avif|gif|svg|tif|tiff)",
  destination: "/:imagePath.webp",
};

function publicImagesPlugin(webpack, projectRoot = path.resolve(__dirname, "..")) {
  const publicRoot = path.join(projectRoot, "public") + path.sep;
  return {
    apply(compiler) {
      let release;
      compiler.hooks.watchRun.tap("PublicWebP", () => {
        if (release) return;
        let watcher = watching.get(projectRoot);
        if (!watcher) {
          watcher = { users: 0, close: watchPublicImages(projectRoot) };
          watching.set(projectRoot, watcher);
        }
        watcher.users++;
        release = () => {
          if (--watcher.users === 0) {
            watching.delete(projectRoot);
            return watcher.close();
          }
        };
      });
      compiler.hooks.watchClose.tap("PublicWebP", () => { void release?.(); release = undefined; });
      // Prepare new imports before webpack tries to resolve their WebP files.
      compiler.hooks.beforeCompile.tapPromise("PublicWebP", () => preparePublicImages(projectRoot));
      new webpack.NormalModuleReplacementPlugin(sourceExtension, resource => {
        const source = path.resolve(resource.context, resource.request);
        const webp = source.replace(sourceExtension, ".webp");
        if (source.startsWith(publicRoot) && existsSync(webp)) resource.request = webp;
      }).apply(compiler);
    },
  };
}

module.exports = { preparePublicImages, watchPublicImages, webpRewrite, publicImagesPlugin };

if (require.main === module) {
  preparePublicImages().then(changed => {
    console.log("[WebP] Prepared " + changed.length + " image(s).");
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
