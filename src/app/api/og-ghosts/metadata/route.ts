import { NextResponse } from "next/server";
import { loadOgMetadata } from "@/lib/og-gallery-server";
import { checkApiRateLimit } from "@/lib/api-protection";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(request: Request) {
  const value = new URL(request.url).searchParams.get("tokenId");
  if (!value || !/^[1-9][0-9]{0,2}$/.test(value) || Number(value) > 750) {
    return NextResponse.json({ error: "Invalid OG token." }, { status: 400 });
  }
  const limited = checkApiRateLimit(request, "metadata");
  if (limited) return limited;
  try {
    const metadata = await loadOgMetadata(Number(value), request.signal);
    return NextResponse.json(metadata, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=600" },
    });
  } catch {
    return NextResponse.json({ error: "Artwork metadata is temporarily unavailable." }, {
      status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }
}
