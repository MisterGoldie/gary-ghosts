import "server-only";
import addresses from "@/data/v2-allowlist.json";

const allowlist = new Set(addresses.map(address => address.toLowerCase()));

/** Membership in the approved V2 wallet list; minting is handled by OpenSea. */
export function isV2Allowlisted(address: string) {
  return allowlist.has(address.toLowerCase());
}
