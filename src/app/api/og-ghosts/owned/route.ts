import { NextResponse } from "next/server";
import { isAddress, zeroAddress } from "viem";
import { loadVerifiedOgGhosts } from "@/lib/og-gallery-server";
import { checkApiRateLimit } from "@/lib/api-protection";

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
    const result = await loadVerifiedOgGhosts(address, process.env.OPENSEA_API_KEY?.trim(), request.signal);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not verify the full OG collection. Please refresh." }, {
      status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }
}
