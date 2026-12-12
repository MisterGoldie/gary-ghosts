// Use an independent gateway first: ipfs.io and dweb.link share rate limits.
const IPFS_GATEWAYS = ["https://ipfs.filebase.io/ipfs/", "https://gateway.pinata.cloud/ipfs/", "https://ipfs.io/ipfs/", "https://dweb.link/ipfs/"];
const GATEWAY_HOSTS = new Set(["ipfs.filebase.io", "gateway.pinata.cloud", "ipfs.io", "dweb.link", "cloudflare-ipfs.com", "nftstorage.link"]);
const MAX_METADATA_LENGTH = 200_000;

export function ipfsUrls(uri: string): string[] {
  let content: string;
  if (uri.startsWith("ipfs://")) {
    content = uri.slice(7).replace(/^ipfs\//, "");
  } else {
    const url = new URL(uri);
    if (url.protocol !== "https:" || !GATEWAY_HOSTS.has(url.hostname) || url.username || url.password || url.port || url.search || url.hash || !url.pathname.startsWith("/ipfs/")) {
      throw new Error("Unsupported NFT metadata URL.");
    }
    content = url.pathname.slice(6);
  }
  if (/[?#]/.test(content)) throw new Error("Unsupported IPFS path.");
  const [cid, ...segments] = content.split("/");
  if (!/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,120})$/.test(cid)) throw new Error("Invalid IPFS content identifier.");
  const pathname = segments.filter(Boolean).map(segment => {
    const decoded = decodeURIComponent(segment);
    if (decoded === "." || decoded === ".." || /[\\/\u0000-\u001f]/.test(decoded)) throw new Error("Invalid IPFS path.");
    return encodeURIComponent(decoded);
  }).join("/");
  const resource = cid + (pathname ? "/" + pathname : "");
  return IPFS_GATEWAYS.map(gateway => gateway + resource);
}

export type GhostTrait = { traitType: string; value: string };
export type GhostMetadata = { name?: string; images: string[]; attributes: GhostTrait[] };

export function parseGhostTraits(raw: unknown): GhostTrait[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).flatMap((item: unknown) => {
    if (!item || typeof item !== "object" || !("trait_type" in item) || typeof item.trait_type !== "string" || !("value" in item)) return [];
    const traitType = item.trait_type.trim().slice(0, 80);
    const primitive = item.value;
    if (typeof primitive !== "string" && typeof primitive !== "boolean" && !(typeof primitive === "number" && Number.isFinite(primitive))) return [];
    const value = String(primitive).trim().slice(0, 240);
    return traitType && value ? [{ traitType, value }] : [];
  });
}

async function readMetadataText(response: Response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > MAX_METADATA_LENGTH) {
        await reader.cancel();
        throw new Error("NFT metadata is too large.");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

export async function fetchGhostMetadata(uri: string, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<GhostMetadata> {
  const urls = ipfsUrls(uri);
  for (const url of urls) {
    signal?.throwIfAborted();
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(abort, 8000);
    try {
      const response = await fetcher(url, { signal: controller.signal, redirect: "error" });
      if (!response.ok || Number(response.headers.get("content-length")) > MAX_METADATA_LENGTH) {
        await response.body?.cancel();
        continue;
      }
      const text = await readMetadataText(response);
      if (text.length > MAX_METADATA_LENGTH) continue;
      const raw: unknown = JSON.parse(text);
      if (!raw || typeof raw !== "object" || !("image" in raw) || typeof raw.image !== "string") continue;
      const images = ipfsUrls(raw.image);
      const name = "name" in raw && typeof raw.name === "string" ? raw.name.trim().slice(0, 120) : undefined;
      return { name, images, attributes: parseGhostTraits("attributes" in raw ? raw.attributes : undefined) };
    } catch {
      signal?.throwIfAborted();
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }
  throw new Error("Artwork metadata is temporarily unavailable.");
}

export function nftImageUrls(uri: string): string[] {
  try { return ipfsUrls(uri); } catch {
    const url = new URL(uri);
    if (url.protocol !== "https:" || !["i.seadn.io", "i2.seadn.io"].includes(url.hostname) || url.username || url.password || url.port) {
      throw new Error("Unsupported NFT image URL.");
    }
    return [url.href];
  }
}
