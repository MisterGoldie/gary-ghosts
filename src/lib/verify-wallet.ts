import type { Address } from "viem";
import { createSiweMessage, parseSiweMessage } from "viem/siwe";
import { siteOrigin } from "./config";
import { isSessionForWallet, ownershipStatement, type LocationAccess } from "./exploration/access";

export type SessionResult = Partial<LocationAccess> & { authenticated?: boolean; address?: string };

export async function verifyWallet(address: Address, sign: (message: string) => Promise<string>, signal?: AbortSignal) {
  const post = (path: string, body: object) => fetch(path, {
    method:"POST", headers:{"Content-Type":"application/json"}, cache:"no-store", signal,
    body:JSON.stringify(body),
  });
  const challenge = await post("/api/auth/challenge",{address});
  if (!challenge.ok) throw new Error("challenge");
  const { nonce, message } = await challenge.json();
  if (typeof message!=="string" || typeof nonce!=="string" || !/^[a-f0-9]{32}$/.test(nonce)) throw new Error("challenge");
  // Only ask the wallet to sign the site's exact ownership statement.
  const { issuedAt, expirationTime } = parseSiweMessage(message);
  if (!issuedAt || !expirationTime || expirationTime.getTime()-issuedAt.getTime()!==300000 ||
      message!==createSiweMessage({
        domain:new URL(siteOrigin).host, uri:siteOrigin, address, chainId:1, version:"1",
        statement:ownershipStatement,
        issuedAt, expirationTime, nonce,
      })) throw new Error("challenge");
  signal?.throwIfAborted();
  const signature = await sign(message);
  const response = await post("/api/auth/verify",{address,nonce,message,signature});
  if (!response.ok) throw new Error("verification");
  const result = await response.json() as SessionResult;
  if (result.authenticated!==true || !isSessionForWallet(result.address,address)) throw new Error("verification");
  return result;
}
