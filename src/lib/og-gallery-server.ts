import { createPublicClient, fallback, http, type Address, type PublicClient } from "viem";
import { mainnet } from "viem/chains";
import { OG_MAINNET_ADDRESS } from "./mint-target";
import { getOwnedOgGhosts, ogGalleryAbi } from "./og-gallery";
import { fetchOpenSeaOgTokens } from "./opensea";
import { fetchGhostMetadata, type GhostMetadata } from "./nft-metadata";
import { createHash } from "node:crypto";
import { createCachedWork } from "./api-protection";

// Ownership scans and revert decoding run on the server, not in a mobile wallet browser.
export const ogReadClient = createPublicClient({
  chain: mainnet,
  transport: fallback([
    http("https://ethereum-rpc.publicnode.com", { timeout: 8000, retryCount: 0 }),
    http(mainnet.rpcUrls.default.http[0], { timeout: 8000, retryCount: 0 }),
  ], { retryCount: 0 }),
});

type GalleryClient = Pick<PublicClient, "getBlockNumber" | "readContract" | "multicall">;

function walletCacheKey(wallet: Address, apiKey?: string) {
  return wallet.toLowerCase() + ":" + createHash("sha256").update(apiKey ?? "").digest("hex");
}

const indexedWork = createCachedWork<Awaited<ReturnType<typeof fetchOpenSeaOgTokens>>>({
  ttlMs: 10_000, maxEntries: 256, concurrency: 2, maxQueue: 8,
});
export function loadIndexedOgGhosts(wallet: Address, apiKey: string, signal?: AbortSignal) {
  return indexedWork(walletCacheKey(wallet, apiKey), shared => fetchOpenSeaOgTokens(wallet, apiKey, fetch, shared), signal);
}

export function createOwnershipLoader(client: GalleryClient = ogReadClient) {
  type Result = Omit<Awaited<ReturnType<typeof getOwnedOgGhosts>>, "blockNumber"> & { blockNumber: string };
  const load = createCachedWork<Result>({ ttlMs: 5000, maxEntries: 256, concurrency: 4, maxQueue: 8 });
  return (wallet: Address, apiKey?: string, signal?: AbortSignal) => load(walletCacheKey(wallet, apiKey), async shared => {
    const result = await getOwnedOgGhosts(client, wallet, shared, apiKey
      ? () => loadIndexedOgGhosts(wallet, apiKey, shared) : undefined);
    return { ...result, blockNumber: result.blockNumber.toString() };
  }, signal);
}

const ownershipLoaders = new WeakMap<GalleryClient, ReturnType<typeof createOwnershipLoader>>();
export function loadVerifiedOgGhosts(wallet: Address, apiKey?: string, signal?: AbortSignal, client: GalleryClient = ogReadClient) {
  let load = ownershipLoaders.get(client);
  if (!load) { load = createOwnershipLoader(client); ownershipLoaders.set(client, load); }
  return load(wallet, apiKey, signal);
}

// Its URI always comes from the pinned contract; arbitrary gateway URLs are rejected.
export function createMetadataLoader(client: Pick<PublicClient, "readContract"> = ogReadClient, fetchMetadata = fetchGhostMetadata) {
  const load = createCachedWork<GhostMetadata>({ ttlMs: 600_000, maxEntries: 750, concurrency: 6, maxQueue: 12 });
  return function metadata(tokenId: number, signal?: AbortSignal): Promise<GhostMetadata> {
    if (!Number.isInteger(tokenId) || tokenId < 1 || tokenId > 750) return Promise.reject(new Error("Invalid OG token."));
    return load(String(tokenId), async shared => {
      const uri = await client.readContract({
        address: OG_MAINNET_ADDRESS, abi: ogGalleryAbi, functionName: "tokenURI", args: [BigInt(tokenId)],
      });
      shared.throwIfAborted();
      return fetchMetadata(uri, shared);
    }, signal);
  };
}

export const loadOgMetadata = createMetadataLoader();
