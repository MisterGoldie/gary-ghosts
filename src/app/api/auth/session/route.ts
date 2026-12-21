import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, deleteWalletSession, getWalletSession, walletOwnsGaryGhost } from "@/lib/wallet-auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const noStore = { "Cache-Control": "no-store" };
  try {
    const session = await getWalletSession(request.cookies.get(AUTH_COOKIE)?.value);
    if (!session || !await walletOwnsGaryGhost(session.address)) {
      if (session) await deleteWalletSession(session.sessionId);
      const response = NextResponse.json({ authenticated: false }, { headers: noStore });
      response.cookies.delete(AUTH_COOKIE);
      return response;
    }
    return NextResponse.json({ authenticated: true, address: session.address, canAccessHouse: true }, { headers: noStore });
  } catch {
    return NextResponse.json({ authenticated: false, error: "Wallet verification is temporarily unavailable." }, { status: 503, headers: noStore });
  }
}
