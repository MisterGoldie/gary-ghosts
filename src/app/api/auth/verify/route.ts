import { checkSharedWalletRateLimit } from "@/lib/shared-api-protection";
import { consumeChallenge, createWalletSession, AUTH_COOKIE, AUTH_TTL_SECONDS, verifyWalletSignature, walletLocationAccess } from "@/lib/wallet-auth";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limited = await checkSharedWalletRateLimit(request);
  if (limited) return limited;
  try {
    const body = await request.json() as { address?: unknown; nonce?: unknown; message?: unknown; signature?: unknown };
    if (![body.address, body.nonce, body.message, body.signature].every(value => typeof value === "string")) return Response.json({ error: "Invalid sign-in request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    const pending = await consumeChallenge(body.address as string, body.nonce as string, body.message as string, body.signature as string);
    if (!await verifyWalletSignature(pending.address, pending.message, pending.signature)) return Response.json({ error: "Signature verification failed." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    const access = await walletLocationAccess(pending.address);
    if (!access.canAccessHouse && !access.canAccessHospital) return Response.json({ error: "This wallet does not own a Gary Ghost." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    const sessionId = await createWalletSession(pending.address);
    const response = NextResponse.json({ authenticated: true, address: pending.address, ...access }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(AUTH_COOKIE, sessionId, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: AUTH_TTL_SECONDS });
    return response;
  } catch (error) {
    const status = error instanceof Error && /invalid|expired|signature/i.test(error.message) ? 401 : 503;
    return Response.json({ error: status === 401 ? "This sign-in request is invalid or expired." : "Wallet verification is temporarily unavailable." }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
