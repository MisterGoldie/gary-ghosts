import "server-only";
import { unstable_cache } from "next/cache";
import { gen2Contract, gen2Supply } from "./config";

// The collection endpoint returns the marketplace's order, without per-item rank fields.
export async function fetchV2RankOrder(apiKey: string, contract: string) {
  const ids = new Set<number>();
  const cursors = new Set<string>();
  const signal = AbortSignal.timeout(10_000);
  const url = new URL("https://api.opensea.io/api/v2/collection/gary-ghosts-v2/nfts");
  url.search = new URLSearchParams({
    limit: "100", sort_by: "rarity", sort_direction: "desc",
    rarity_min: "1", rarity_max: String(gen2Supply),
  }).toString();

  for (let page = 0; page < 12; page++) {
    const response = await fetch(url, {
      headers: { "X-API-KEY": apiKey, accept: "application/json" },
      cache: "no-store", redirect: "error", signal,
    });
    if (!response.ok) throw new Error("OpenSea rankings unavailable");
    const { nfts, next } = await response.json();
    if (!Array.isArray(nfts) || !nfts.length) break;
    for (const nft of nfts) {
      const id = Number(nft.identifier);
      if (nft.contract?.toLowerCase() !== contract.toLowerCase() ||
          String(id) !== nft.identifier || !Number.isInteger(id) || id < 1 || id > gen2Supply || ids.has(id)) {
        throw new Error("Unexpected NFT in OpenSea rankings");
      }
      ids.add(id);
    }
    if (next == null || next === "") {
      if (ids.size === gen2Supply) return [...ids];
      break;
    }
    if (typeof next !== "string" || next.length > 4096 || cursors.has(next)) break;
    cursors.add(next);
    url.searchParams.set("next", next);
  }
  throw new Error("Incomplete OpenSea rankings");
}

const cachedOrder = unstable_cache(async (contract: string) => {
  const key = process.env.OPENSEA_API_KEY?.trim();
  if (!key) throw new Error("OpenSea key unavailable");
  return fetchV2RankOrder(key, contract);
}, ["gary-ghosts-v2-rarity"], { revalidate: 3600 });

export async function getV2RankOrder() {
  try {
    return await cachedOrder(gen2Contract);
  } catch {
    // The tracker ships with a complete, verified OpenSea snapshot.
    return null;
  }
}
