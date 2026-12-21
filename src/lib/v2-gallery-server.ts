import type { Address } from "viem";
import { gen2Contract, gen2Supply } from "./config";
import { ogGalleryAbi, type OwnedOgToken } from "./og-gallery";
import { ogReadClient } from "./og-gallery-server";
import { fetchGhostMetadata } from "./nft-metadata";
import { createCachedWork } from "./api-protection";
import { fetchOpenSeaV2Tokens } from "./opensea";

const loadOwnership = createCachedWork<{ tokens: OwnedOgToken[]; balance: number }>({
  ttlMs: 5000, maxEntries: 256, concurrency: 4, maxQueue: 8,
});
const loadMetadata = createCachedWork<Awaited<ReturnType<typeof fetchGhostMetadata>>>({
  ttlMs: 600_000, maxEntries: gen2Supply, concurrency: 6, maxQueue: 12,
});

export function loadOwnedV2Ghosts(wallet: Address, signal?: AbortSignal) {
  return loadOwnership(wallet.toLowerCase(), async shared => {
    const blockNumber = await ogReadClient.getBlockNumber({ cacheTime: 0 });
    const balance = await ogReadClient.readContract({
      address: gen2Contract, abi: ogGalleryAbi, functionName: "balanceOf", args: [wallet], blockNumber,
    });
    if (balance > BigInt(gen2Supply)) throw new Error("Unexpected V2 balance.");
    if (balance === 0n) return { tokens: [], balance: 0 };

    const owned: number[] = [];
    let indexed: Awaited<ReturnType<typeof fetchOpenSeaV2Tokens>> = [];
    const apiKey = process.env.OPENSEA_API_KEY?.trim();
    if (apiKey) {
      try {
        indexed = await fetchOpenSeaV2Tokens(wallet, apiKey, fetch, shared);
        if (indexed.length) {
          const verified = await ogReadClient.multicall({
            contracts: indexed.map(token => ({ address: gen2Contract, abi: ogGalleryAbi, functionName: "ownerOf" as const, args: [BigInt(token.tokenId)] as const })),
            blockNumber, allowFailure: true, batchSize: 4096,
          });
          const matches = indexed.filter((_, index) => verified[index].status === "success" && verified[index].result.toLowerCase() === wallet.toLowerCase());
          if (BigInt(matches.length) === balance) owned.push(...matches.map(token => token.tokenId).sort((a, b) => a - b));
        }
      } catch { shared.throwIfAborted(); }
    }
    // Both 0-based and 1-based sequential token IDs are covered. The scan is
    // the fallback when OpenSea has not yet indexed a freshly minted NFT.
    for (let first = 0; first <= gen2Supply && BigInt(owned.length) < balance; first += 100) {
      shared.throwIfAborted();
      const ids = Array.from({ length: Math.min(100, gen2Supply + 1 - first) }, (_, index) => first + index);
      const results = await ogReadClient.multicall({
        contracts: ids.map(id => ({ address: gen2Contract, abi: ogGalleryAbi, functionName: "ownerOf" as const, args: [BigInt(id)] as const })),
        blockNumber, allowFailure: true, batchSize: 4096,
      });
      results.forEach((result, index) => {
        if (result.status === "success" && result.result.toLowerCase() === wallet.toLowerCase()) owned.push(ids[index]);
      });
    }
    if (BigInt(owned.length) !== balance) throw new Error("Could not verify every V2 ghost in this wallet.");
    shared.throwIfAborted();
    const uris = await ogReadClient.multicall({
      contracts: owned.map(id => ({ address: gen2Contract, abi: ogGalleryAbi, functionName: "tokenURI" as const, args: [BigInt(id)] as const })),
      blockNumber, allowFailure: true, batchSize: 4096,
    });
    const indexedMetadata = new Map(indexed.map(token => [token.tokenId, token.metadata]));
    return { balance: Number(balance), tokens: owned.map((tokenId, index) => ({
      tokenId, tokenURI: uris[index].status === "success" ? uris[index].result : undefined,
      metadata: indexedMetadata.get(tokenId),
    })) };
  }, signal);
}

export function loadV2Metadata(tokenId: number, signal?: AbortSignal) {
  if (!Number.isInteger(tokenId) || tokenId < 0 || tokenId > gen2Supply) return Promise.reject(new Error("Invalid V2 token."));
  return loadMetadata(String(tokenId), async shared => {
    const uri = await ogReadClient.readContract({ address: gen2Contract, abi: ogGalleryAbi, functionName: "tokenURI", args: [BigInt(tokenId)] });
    shared.throwIfAborted();
    return fetchGhostMetadata(uri, shared);
  }, signal);
}
