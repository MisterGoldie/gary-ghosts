const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");

const root = path.resolve(__dirname, "..");
const version = fs.readFileSync(path.join(root, ".node-version"), "utf8").trim();
if (!/^24\.\d+\.\d+$/.test(version)) throw new Error("Invalid project Node version.");
const runtimeRoot = path.join(root, ".cache", "node-runtime");
const runtime = path.join(runtimeRoot, `node-v${version}-win-x64`, "node.exe");
const isNode24 = Number(process.versions.node.split(".")[0]) === 24;

async function download(url, maxBytes) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Node download failed (${response.status}).`);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new Error("Node download exceeded its size limit.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function setup() {
  if (isNode24) { console.log(`Using installed Node ${process.versions.node}.`); return; }
  if (process.platform !== "win32" || process.arch !== "x64") {
    throw new Error("Select Node 24 with your version manager, then rerun this command.");
  }
  const filename = `node-v${version}-win-x64.zip`;
  const base = `https://nodejs.org/dist/v${version}/`;
  const sums = (await download(base + "SHASUMS256.txt", 100_000)).toString("utf8");
  const checksum = sums.split(/\r?\n/).find(line => line.endsWith("  " + filename))?.split(/\s+/)[0];
  if (!checksum || !/^[a-f0-9]{64}$/.test(checksum)) throw new Error("Official Node checksum was not found.");
  console.log(`Downloading project-only Node ${version} from nodejs.org...`);
  const archive = await download(base + filename, 100_000_000);
  if (createHash("sha256").update(archive).digest("hex") !== checksum) throw new Error("Node checksum mismatch; installation stopped.");
  fs.mkdirSync(runtimeRoot, { recursive: true });
  const archivePath = path.join(runtimeRoot, filename);
  fs.writeFileSync(archivePath, archive);
  // Fixed PowerShell code; paths are passed as data and remain inside this project.
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "$ErrorActionPreference = 'Stop'; Expand-Archive -LiteralPath $env:GARY_NODE_ARCHIVE -DestinationPath $env:GARY_NODE_ROOT -Force"], {
    cwd: root, stdio: "inherit", windowsHide: true,
    env: { ...process.env, GARY_NODE_ARCHIVE: archivePath, GARY_NODE_ROOT: runtimeRoot },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Could not extract the project Node runtime.");
  fs.unlinkSync(archivePath);
  console.log(`Node ${version} is ready in .cache/node-runtime. The laptop's Node installation is unchanged.`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "setup") { await setup(); return; }
  const binary = isNode24 ? process.execPath : runtime;
  if (!isNode24 && !fs.existsSync(binary)) throw new Error("This project uses Node 24. Run npm run node:setup on Windows, or select Node 24 with your version manager.");
  const check = spawnSync(binary, ["--version"], { encoding: "utf8", windowsHide: true });
  if (check.error) throw check.error;
  if (check.status !== 0 || !/^v24\./.test(check.stdout.trim())) throw new Error("The project Node runtime must be version 24.");
  const pathKey = Object.keys(process.env).find(key => key.toLowerCase() === "path") || "PATH";
  const child = spawn(binary, args, {
    cwd: root, stdio: "inherit", windowsHide: true,
    env: { ...process.env, [pathKey]: path.dirname(binary) + path.delimiter + (process.env[pathKey] || "") },
  });
  child.on("error", error => { console.error(error.message); process.exitCode = 1; });
  child.on("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
  // Both processes receive console Ctrl+C; allow Next.js to close its workers.
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => child.kill("SIGTERM"));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
