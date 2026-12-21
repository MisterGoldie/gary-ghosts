import type { Address } from "viem";
import type { OwnedOgToken } from "./og-gallery";
import { nftImageUrls, type GhostMetadata } from "./nft-metadata";

export const OG_GALLERY_PAGE_SIZE = 6;
export const OG_METADATA_CONCURRENCY = 2;

function abortError(signal?: AbortSignal) {
  return signal?.reason ?? new DOMException("Request cancelled.", "AbortError");
}

// Limit work across cards and pages, including requests cancelled while waiting.
export function createRequestLimiter(limit: number) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error("Invalid request limit.");
  let active = 0;
  const waiting: Array<() => void> = [];
  function drain() {
    while (active < limit && waiting.length) waiting.shift()!();
  }
  return function run<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(abortError(signal));
    return new Promise<T>((resolve, reject) => {
      const cancel = () => {
        const index = waiting.indexOf(start);
        if (index !== -1) {
          waiting.splice(index, 1);
          reject(abortError(signal));
        }
      };
      const start = () => {
        signal?.removeEventListener("abort", cancel);
        if (signal?.aborted) {
          reject(abortError(signal));
          return;
        }
        active++;
        Promise.resolve().then(work).then(resolve, reject).finally(() => {
          active--;
          drain();
        });
      };
      signal?.addEventListener("abort", cancel, { once: true });
      waiting.push(start);
      drain();
    });
  };
}

const limitMetadata = createRequestLimiter(OG_METADATA_CONCURRENCY);

async function fetchJson(path: string, signal?: AbortSignal) {
  if (signal?.aborted) throw abortError(signal);
  const controller = new AbortController();
  const abort = () => controller.abort(abortError(signal));
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 35_000);
  try {
    const response = await fetch(path, { signal: controller.signal });
    if (!response.ok) throw new Error("Ghost data is temporarily unavailable.");
    return await response.json();
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

export async function fetchOwnedOgGhosts(wallet: Address, signal?: AbortSignal) {
  const raw = await fetchJson("/api/og-ghosts/owned?address=" + encodeURIComponent(wallet), signal);
  if (!raw || !Number.isInteger(raw.balance) || raw.balance < 0 || raw.balance > 750 || !Array.isArray(raw.tokens) || raw.tokens.length !== raw.balance) {
    throw new Error("Could not verify the full OG collection.");
  }
  const tokens = raw.tokens as OwnedOgToken[];
  const ids = new Set(tokens.map(token => token.tokenId));
  if (ids.size !== tokens.length || tokens.some(token => !Number.isInteger(token.tokenId) || token.tokenId < 1 || token.tokenId > 750)) {
    throw new Error("Invalid OG collection response.");
  }
  return { tokens, balance: raw.balance as number };
}

export async function fetchOwnedV2Ghosts(wallet: Address, signal?: AbortSignal) {
  const raw = await fetchJson("/api/v2-ghosts/owned?address=" + encodeURIComponent(wallet), signal);
  if (!raw || !Number.isInteger(raw.balance) || raw.balance < 0 || raw.balance > 750 || !Array.isArray(raw.tokens) || raw.tokens.length !== raw.balance) {
    throw new Error("Could not verify the full V2 collection.");
  }
  const tokens = raw.tokens as OwnedOgToken[];
  const ids = new Set(tokens.map(token => token.tokenId));
  if (ids.size !== tokens.length || tokens.some(token => !Number.isInteger(token.tokenId) || token.tokenId < 0 || token.tokenId > 750)) {
    throw new Error("Invalid V2 collection response.");
  }
  return { tokens, balance: raw.balance as number };
}

export function fetchOgMetadata(tokenId: number, signal?: AbortSignal): Promise<GhostMetadata> {
  return limitMetadata(async () => {
    const raw = await fetchJson("/api/og-ghosts/metadata?tokenId=" + tokenId, signal);
    if (!raw || !Array.isArray(raw.images) || !raw.images.length || !Array.isArray(raw.attributes)) {
      throw new Error("Artwork metadata is temporarily unavailable.");
    }
    return raw as GhostMetadata;
  }, signal);
}

export function fetchV2Metadata(tokenId: number, signal?: AbortSignal): Promise<GhostMetadata> {
  return limitMetadata(async () => {
    const raw = await fetchJson("/api/v2-ghosts/metadata?tokenId=" + tokenId, signal);
    if (!raw || !Array.isArray(raw.images) || !raw.images.length || !Array.isArray(raw.attributes)) {
      throw new Error("Artwork metadata is temporarily unavailable.");
    }
    return raw as GhostMetadata;
  }, signal);
}

// Keep cached image lists aligned with the current gateway preferences.
export function ghostImageSources(images: readonly string[], preferredSource?: string) {
  // Reapply gateway preferences to cached metadata as well as fresh responses.
  const sources = [...new Set(images.flatMap(image => {
    try { return nftImageUrls(image); } catch { return []; }
  }))];
  if (preferredSource) {
    try {
      const approved = nftImageUrls(preferredSource);
      const preferred = preferredSource.startsWith("https://") ? new URL(preferredSource).href : approved[0];
      // The modal keeps the CDN or gateway that already loaded its thumbnail,
      // including when the separate trait lookup supplies a new source list.
      return [preferred, ...sources.filter(source => source !== preferred)];
    } catch { /* An unapproved source must never enter the image fallback list. */ }
  }
  return sources;
}

// Explicitly cap decoded pixels, even on a phone with a high device pixel ratio.
// Both widths are supported by Next's image optimizer; originals never reach the phone.
export function ghostImageProps(uri: string, expanded = false) {
  const approved = nftImageUrls(uri);
  const source = uri.startsWith("https://") ? new URL(uri).href : approved[0];
  const widths = expanded ? [640, 1080] : [384, 640];
  const url = (width: number) => "/_next/image?url=" + encodeURIComponent(source) + "&w=" + width + "&q=75";
  const width = widths[widths.length - 1];
  return {
    src: url(width),
    srcSet: widths.map(size => url(size) + " " + size + "w").join(", "),
    width,
    height: width,
  };
}
