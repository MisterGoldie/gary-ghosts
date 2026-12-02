import { createPublicClient, fallback, http, type Address, type PublicClient } from "viem";
import { mainnet } from "viem/chains";
import { OG_MAINNET_ADDRESS } from "./mint-target";
import { getOwnedOgGhosts, ogGalleryAbi } from "./og-gallery";
import { fetchOpenSeaOgTokens } from "./opensea";
import { fetchGhostMetadata, type GhostMetadata } from "./nft-metadata";

// Ownership scans and revert decoding run on the server, not in a mobile wallet browser.
export const ogReadClient = createPublicClient({
  chain: mainnet,
  transport: fallback([
    http("https://ethereum-rpc.publicnode.com", { timeout: 8000, retryCount: 0 }),
    http(mainnet.rpcUrls.default.http[0], { timeout: 8000, retryCount: 0 }),
  ], { retryCount: 0 }),
});

type GalleryClient = Pick<PublicClient, "getBlockNumber" | "readContract" | "multicall">;

export async function loadVerifiedOgGhosts(wallet: Address, apiKey?: string, signal?: AbortSignal, client: GalleryClient = ogReadClient) {
  const result = await getOwnedOgGhosts(client, wallet, signal, apiKey
    ? () => fetchOpenSeaOgTokens(wallet, apiKey)
    : undefined);
  return { ...result, blockNumber: result.blockNumber.toString() };
}

// The token ID is validated by the route; its URI always comes from the pinned contract.
export function createMetadataLoader(client: Pick<PublicClient, "readContract"> = ogReadClient, fetchMetadata = fetchGhostMetadata) {
  const cache = new Map<number, { data: GhostMetadata; expires: number }>();
  const pending = new Map<number, Promise<GhostMetadata>>();
  return async function load(tokenId: number): Promise<GhostMetadata> {
    if (!Number.isInteger(tokenId) || tokenId < 1 || tokenId > 750) throw new Error("Invalid OG token.");
    const cached = cache.get(tokenId);
    if (cached && cached.expires > Date.now()) return cached.data;
    const existing = pending.get(tokenId);
    if (existing) return existing;
    const request = (async () => {
      const uri = await client.readContract({
        address: OG_MAINNET_ADDRESS, abi: ogGalleryAbi, functionName: "tokenURI", args: [BigInt(tokenId)],
      });
      const data = await fetchMetadata(uri);
      cache.set(tokenId, { data, expires: Date.now() + 600_000 });
      return data;
    })();
    pending.set(tokenId, request);
    try {
      return await request;
    } finally {
      pending.delete(tokenId);
    }
  };
}

export const loadOgMetadata = createMetadataLoader();
