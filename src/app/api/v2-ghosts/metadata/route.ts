import { NextResponse } from "next/server";
import { checkApiRateLimit } from "@/lib/api-protection";
import { gen2Supply } from "@/lib/config";
import { loadV2Metadata } from "@/lib/v2-gallery-server";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(request: Request) {
  const value = new URL(request.url).searchParams.get("tokenId");
  if (!value || !/^(0|[1-9][0-9]{0,2})$/.test(value) || Number(value) > gen2Supply) {
    return NextResponse.json({ error: "Invalid V2 token." }, { status: 400 });
  }
  const limited = checkApiRateLimit(request, "metadata");
  if (limited) return limited;
  try {
    return NextResponse.json(await loadV2Metadata(Number(value), request.signal), {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=600" },
    });
  } catch {
    return NextResponse.json({ error: "Artwork metadata is temporarily unavailable." }, {
      status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }
}
