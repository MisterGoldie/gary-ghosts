import type { Address } from "viem";
import { OG_MAINNET_ADDRESS } from "./mint-target";
import { gen2Contract } from "./config";
import { nftImageUrls, parseGhostTraits, type GhostMetadata } from "./nft-metadata";

export type IndexedOgToken = { tokenId: number; metadata?: GhostMetadata };

function indexedToken(raw: unknown, contract: string, allowZero = false): IndexedOgToken | undefined {
  if (!raw || typeof raw !== "object" || !("contract" in raw) || typeof raw.contract !== "string" || raw.contract.toLowerCase() !== contract.toLowerCase()) return;
  if (!("identifier" in raw) || typeof raw.identifier !== "string" || !(allowZero ? /^(0|[1-9][0-9]{0,2})$/ : /^[1-9][0-9]{0,2}$/).test(raw.identifier)) return;
  const tokenId = Number(raw.identifier);
  if (tokenId > 750) return;

  const images = ["display_image_url", "image_url", "original_image_url"].flatMap(field => {
    const value = (raw as Record<string, unknown>)[field];
    if (typeof value !== "string") return [];
    try { return nftImageUrls(value); } catch { return []; }
  });
  const name = "name" in raw && typeof raw.name === "string" ? raw.name.trim().slice(0, 120) : undefined;
  const metadata = images.length ? {
    name,
    images: [...new Set(images)],
    attributes: parseGhostTraits("traits" in raw ? raw.traits : undefined),
  } : undefined;
  return { tokenId, metadata };
}

async function fetchOpenSeaCollectionTokens(address: Address, apiKey: string, contract: string, slug: string, allowZero: boolean, fetcher: typeof fetch, signal?: AbortSignal): Promise<IndexedOgToken[]> {
  const tokens = new Map<number, IndexedOgToken>();
  const cursors = new Set<string>();
  const deadline = Date.now() + 15_000;
  let next: string | undefined;
  for (let page = 0; page < 6; page++) {
    signal?.throwIfAborted();
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("OpenSea lookup timed out.");
    const url = new URL("https://api.opensea.io/api/v2/chain/ethereum/account/" + address + "/nfts");
    url.searchParams.set("collection", slug);
    url.searchParams.set("limit", "200");
    url.searchParams.set("include_auto_hidden", "true");
    if (next) url.searchParams.set("next", next);
    const response = await fetcher(url, {
      headers: { "X-API-KEY": apiKey, accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(Math.min(6000, remaining))]) : AbortSignal.timeout(Math.min(6000, remaining)),
    });
    if (!response.ok) throw new Error("OpenSea lookup unavailable.");
    const raw: unknown = await response.json();
    if (!raw || typeof raw !== "object" || !("nfts" in raw) || !Array.isArray(raw.nfts)) throw new Error("Invalid OpenSea response.");
    for (const item of raw.nfts) {
      const token = indexedToken(item, contract, allowZero);
      if (!token) continue;
      const previous = tokens.get(token.tokenId);
      if (!previous || (!previous.metadata && token.metadata)) tokens.set(token.tokenId, token);
    }
    const cursor = "next" in raw ? raw.next : undefined;
    if (cursor === null || cursor === undefined || cursor === "") return [...tokens.values()].sort((a, b) => a.tokenId - b.tokenId);
    if (typeof cursor !== "string" || cursor.length > 4096 || cursors.has(cursor)) throw new Error("Invalid OpenSea pagination.");
    cursors.add(cursor);
    next = cursor;
  }
  throw new Error("OpenSea pagination could not be completed.");
}

export function fetchOpenSeaOgTokens(address: Address, apiKey: string, fetcher: typeof fetch = fetch, signal?: AbortSignal) {
  return fetchOpenSeaCollectionTokens(address, apiKey, OG_MAINNET_ADDRESS, "gary-ghosts", false, fetcher, signal);
}

export function fetchOpenSeaV2Tokens(address: Address, apiKey: string, fetcher: typeof fetch = fetch, signal?: AbortSignal) {
  return fetchOpenSeaCollectionTokens(address, apiKey, gen2Contract, "gary-ghosts-v2", true, fetcher, signal);
}
