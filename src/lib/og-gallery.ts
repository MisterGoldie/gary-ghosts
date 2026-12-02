import { isAddress, zeroAddress, type Address, type PublicClient } from "viem";
import { OG_MAINNET_ADDRESS } from "./mint-target";
import type { IndexedOgToken } from "./opensea";
import type { GhostMetadata } from "./nft-metadata";

const MAX_TOKEN_ID = 750;
const OWNER_BATCH_SIZE = 100;

export const ogGalleryAbi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "owner", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "tokenId", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "tokenURI", stateMutability: "view", inputs: [{ name: "tokenId", type: "uint256" }], outputs: [{ type: "string" }] },
] as const;

export function ogGalleryQueryKey(address?: string) {
  return ["og-ghosts", OG_MAINNET_ADDRESS, address?.toLowerCase()] as const;
}

export type OwnedOgToken = { tokenId: number; tokenURI?: string; metadata?: GhostMetadata };
type GalleryClient = Pick<PublicClient, "getBlockNumber" | "readContract" | "multicall">;

export async function getOwnedOgGhosts(client: GalleryClient, wallet: Address, signal?: AbortSignal, loadIndexed?: () => Promise<IndexedOgToken[] | undefined>) {
  if (!isAddress(wallet, { strict: false }) || wallet.toLowerCase() === zeroAddress) {
    throw new Error("A valid wallet address is required.");
  }
  signal?.throwIfAborted();
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  const balance = await client.readContract({
    address: OG_MAINNET_ADDRESS, abi: ogGalleryAbi, functionName: "balanceOf", args: [wallet], blockNumber,
  });
  if (balance < 0n || balance > BigInt(MAX_TOKEN_ID)) throw new Error("Unexpected OG balance.");
  if (balance === 0n) return { tokens: [] as OwnedOgToken[], balance: 0, blockNumber };

  // Randomly assigned IDs span the full collection, not just 1..tokenCount().
  // Read one block throughout so a transfer cannot mix two ownership states.
  const owned: bigint[] = [];
  let indexed: IndexedOgToken[] = [];
  if (loadIndexed) {
    try {
      const result = await loadIndexed();
      const unique = new Map<number, IndexedOgToken>();
      for (const token of result ?? []) {
        if (Number.isInteger(token.tokenId) && token.tokenId >= 1 && token.tokenId <= MAX_TOKEN_ID) unique.set(token.tokenId, token);
      }
      indexed = [...unique.values()];
      if (indexed.length) {
        signal?.throwIfAborted();
        const verified = await client.multicall({
          contracts: indexed.map(token => ({ address: OG_MAINNET_ADDRESS, abi: ogGalleryAbi, functionName: "ownerOf" as const, args: [BigInt(token.tokenId)] as const })),
          blockNumber, allowFailure: true, batchSize: 4096,
        });
        const matches = indexed.filter((_, index) => {
          const result = verified[index];
          return result?.status === "success" && result.result.toLowerCase() === wallet.toLowerCase();
        });
        if (BigInt(matches.length) === balance) owned.push(...matches.map(token => BigInt(token.tokenId)).sort((a, b) => a < b ? -1 : 1));
      }
    } catch {
      signal?.throwIfAborted();
    }
  }
  for (let first = 1; BigInt(owned.length) < balance && first <= MAX_TOKEN_ID; first += OWNER_BATCH_SIZE) {
    signal?.throwIfAborted();
    const ids = Array.from({ length: Math.min(OWNER_BATCH_SIZE, MAX_TOKEN_ID - first + 1) }, (_, index) => BigInt(first + index));
    const results = await client.multicall({
      contracts: ids.map(tokenId => ({ address: OG_MAINNET_ADDRESS, abi: ogGalleryAbi, functionName: "ownerOf" as const, args: [tokenId] as const })),
      blockNumber, allowFailure: true, batchSize: 4096,
    });
    for (const [index, result] of results.entries()) {
      if (result.status === "success" && result.result.toLowerCase() === wallet.toLowerCase()) owned.push(ids[index]);
    }
    if (BigInt(owned.length) >= balance) break;
  }
  if (BigInt(owned.length) !== balance) {
    throw new Error("Could not verify every OG ghost in this wallet. Please refresh.");
  }

  signal?.throwIfAborted();
  let tokenURIs: (string | undefined)[];
  try {
    const uris = await client.multicall({
      contracts: owned.map(tokenId => ({ address: OG_MAINNET_ADDRESS, abi: ogGalleryAbi, functionName: "tokenURI" as const, args: [tokenId] as const })),
      blockNumber, allowFailure: true, batchSize: 4096,
    });
    tokenURIs = uris.map(uri => uri.status === "success" ? uri.result : undefined);
  } catch {
    signal?.throwIfAborted();
    tokenURIs = owned.map(() => undefined);
  }
  signal?.throwIfAborted();
  const metadata = new Map(indexed.map(token => [token.tokenId, token.metadata]));
  const tokens: OwnedOgToken[] = owned.map((id, index) => ({ tokenId: Number(id), tokenURI: tokenURIs[index], metadata: metadata.get(Number(id)) }));
  return { tokens, balance: Number(balance), blockNumber };
}

export async function fetchIndexedOgTokens(wallet: Address, signal?: AbortSignal): Promise<IndexedOgToken[] | undefined> {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 5000);
  try {
    const response = await fetch("/api/og-ghosts?address=" + encodeURIComponent(wallet), { signal: controller.signal });
    if (!response.ok) return;
    const raw = await response.json();
    return raw.available === true && Array.isArray(raw.tokens) ? raw.tokens : undefined;
  } catch {
    signal?.throwIfAborted();
    return;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
