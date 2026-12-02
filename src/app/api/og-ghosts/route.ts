import { NextResponse } from "next/server";
import { isAddress, zeroAddress } from "viem";
import { fetchOpenSeaOgTokens } from "@/lib/opensea";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address");
  if (!address || !isAddress(address, { strict: false }) || address.toLowerCase() === zeroAddress) {
    return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
  }
  const apiKey = process.env.OPENSEA_API_KEY?.trim();
  if (!apiKey) return NextResponse.json({ available: false }, { headers: { "Cache-Control": "no-store" } });

  try {
    const tokens = await fetchOpenSeaOgTokens(address, apiKey);
    return NextResponse.json({ available: true, tokens }, {
      headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=30" },
    });
  } catch {
    // The client falls back to the original contract, rather than showing zero holdings.
    return NextResponse.json({ available: false }, { headers: { "Cache-Control": "no-store" } });
  }
}
