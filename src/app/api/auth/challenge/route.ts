import { isAddress, zeroAddress } from "viem";
import { checkSharedWalletRateLimit } from "@/lib/shared-api-protection";
import { createWalletChallenge } from "@/lib/wallet-auth";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const limited = await checkSharedWalletRateLimit(request);
  if (limited) return limited;
  try {
    const body = await request.json() as { address?: unknown };
    const address = typeof body.address === "string" ? body.address : "";
    if (!isAddress(address, { strict: false }) || address.toLowerCase() === zeroAddress) return Response.json({ error: "Invalid wallet address." }, { status: 400, headers });
    return Response.json(await createWalletChallenge(address), { headers });
  } catch {
    return Response.json({ error: "Could not create a sign-in challenge." }, { status: 503, headers });
  }
}
