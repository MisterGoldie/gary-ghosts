import { NextResponse } from "next/server";
import { isAddress, zeroAddress } from "viem";
import { checkApiRateLimit } from "@/lib/api-protection";
import { loadOwnedV2Ghosts } from "@/lib/v2-gallery-server";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address");
  if (!address || !isAddress(address, { strict: false }) || address.toLowerCase() === zeroAddress) {
    return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
  }
  const limited = checkApiRateLimit(request, "wallet");
  if (limited) return limited;
  try {
    return NextResponse.json(await loadOwnedV2Ghosts(address, request.signal), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not verify the full V2 collection. Please refresh." }, {
      status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }
}
