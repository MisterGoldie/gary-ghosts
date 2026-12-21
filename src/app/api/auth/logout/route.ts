import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, deleteWalletSession } from "@/lib/wallet-auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  await deleteWalletSession(request.cookies.get(AUTH_COOKIE)?.value);
  const response = NextResponse.json({ authenticated: false }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.delete(AUTH_COOKIE);
  return response;
}
