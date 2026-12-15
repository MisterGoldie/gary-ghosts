import { isAddress } from "viem";
import { checkApiRateLimit } from "@/lib/api-protection";
import { isV2Allowlisted } from "@/lib/v2-allowlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const limited = checkApiRateLimit(request, "wallet");
  if (limited) return limited;

  const address = new URL(request.url).searchParams.get("address");
  if (!address || !isAddress(address, { strict: false })) {
    return Response.json({ error: "Invalid wallet address." }, { status: 400, headers });
  }

  return Response.json({ allowlisted: isV2Allowlisted(address) }, { headers });
}
