import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { isAddress, zeroAddress, type Address, type Hex } from "viem";
import { createSiweMessage } from "viem/siwe";
import { getRedis } from "./redis";
import { gen2Contract, siteOrigin } from "./config";
import { OG_MAINNET_ADDRESS } from "./mint-target";
import { ogReadClient } from "./og-gallery-server";
import { ogGalleryAbi } from "./og-gallery";
import { locationAccess } from "./exploration/access";

// The __Host- prefix gives production cookies the strongest browser scoping.
// Local HTTP development cannot set a Secure __Host- cookie, so use a dev-only name.
export const AUTH_COOKIE = process.env.NODE_ENV === "production" ? "__Host-garyghosts_session" : "garyghosts_session";
export const AUTH_TTL_SECONDS = 60 * 60 * 12;
export const CHALLENGE_TTL_SECONDS = 5 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CHALLENGE_NONCE = /^[0-9a-f]{32}$/;
const MAX_MESSAGE_LENGTH = 4096;

type Challenge = { address: string; message: string; expiresAt: number };
type Session = { address: string; createdAt: number };

function key(prefix: "auth:challenge" | "auth:session", id: string) {
  // UUIDs also cover outstanding challenges issued before the SIWE format change.
  const isNonce = prefix === "auth:challenge" && CHALLENGE_NONCE.test(id);
  if (!isNonce && !UUID.test(id)) throw new Error("Invalid authentication id.");
  return `garyghosts:${prefix}:${id}`;
}

function normalizeAddress(address: string): Address {
  if (!isAddress(address, { strict: false }) || address.toLowerCase() === zeroAddress) {
    throw new Error("Invalid wallet address.");
  }
  return address as Address;
}

export async function createWalletChallenge(rawAddress: string) {
  const address = normalizeAddress(rawAddress);
  const nonce = randomBytes(16).toString("hex");
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + CHALLENGE_TTL_SECONDS * 1000);
  const message = createSiweMessage({
    domain: new URL(siteOrigin).host,
    uri: siteOrigin,
    address,
    statement: "Sign in to verify Gary Ghost ownership for 3D tours in Explore Gary.",
    version: "1",
    chainId: 1,
    nonce,
    issuedAt,
    expirationTime: expiresAt,
  });
  const value: Challenge = { address: address.toLowerCase(), message, expiresAt: expiresAt.getTime() };
  const created = await getRedis().set(key("auth:challenge", nonce), value, { ex: CHALLENGE_TTL_SECONDS, nx: true });
  if (created !== "OK") throw new Error("Could not create a sign-in challenge.");
  return { nonce, message, expiresAt: expiresAt.toISOString() };
}

export async function consumeChallenge(rawAddress: string, nonce: string, message: string, signature: string) {
  const address = normalizeAddress(rawAddress);
  if (message.length === 0 || message.length > MAX_MESSAGE_LENGTH || !/^0x[0-9a-f]+$/i.test(signature)) {
    throw new Error("Invalid sign-in request.");
  }
  const challengeKey = key("auth:challenge", nonce);
  const challenge = await getRedis().getdel<Challenge>(challengeKey);
  if (!challenge || challenge.address !== address.toLowerCase() || challenge.message !== message || challenge.expiresAt <= Date.now()) {
    throw new Error("This sign-in challenge is invalid or expired.");
  }
  return { address, signature: signature as Hex, message };
}

export async function verifyWalletSignature(address: Address, message: string, signature: Hex) {
  // viem's client verifier supports normal EOAs and ERC-1271 smart-wallet signatures.
  return ogReadClient.verifyMessage({ address, message, signature });
}

export async function createWalletSession(address: Address) {
  const sessionId = randomUUID();
  const redis = getRedis();
  await redis.set(key("auth:session", sessionId), { address: address.toLowerCase(), createdAt: Date.now() } satisfies Session, { ex: AUTH_TTL_SECONDS, nx: true });
  return sessionId;
}

export async function getWalletSession(sessionId: string | undefined) {
  if (!sessionId || !UUID.test(sessionId)) return null;
  const session = await getRedis().get<Session>(key("auth:session", sessionId));
  if (!session || !isAddress(session.address, { strict: false })) return null;
  return { sessionId, address: session.address as Address };
}

export async function deleteWalletSession(sessionId: string | undefined) {
  if (sessionId && UUID.test(sessionId)) await getRedis().del(key("auth:session", sessionId));
}

export async function walletLocationAccess(address: Address) {
  const blockNumber = await ogReadClient.getBlockNumber({ cacheTime: 0 });
  const contracts: Address[] = [OG_MAINNET_ADDRESS];
  if (gen2Contract !== zeroAddress && gen2Contract.toLowerCase() !== OG_MAINNET_ADDRESS.toLowerCase()) {
    contracts.push(gen2Contract);
  }
  const results = await ogReadClient.multicall({
    contracts: contracts.map(contract => ({ address: contract, abi: ogGalleryAbi, functionName: "balanceOf" as const, args: [address] as const })),
    blockNumber,
    allowFailure: true,
  });
  const access = locationAccess(address, results.map(result => result.status === "success" ? result.result : undefined));
  // Never revoke a holder's session on an inconclusive RPC response.
  if (!access.canAccessHouse && !access.canAccessHospital && results.some(result => result.status !== "success")) {
    throw new Error("Ownership check unavailable.");
  }
  return access;
}
