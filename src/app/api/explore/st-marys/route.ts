import type { NextRequest } from "next/server";
import { AUTH_COOKIE, getWalletSession, walletLocationAccess } from "@/lib/wallet-auth";
import { hospitalMode, isSessionForWallet } from "@/lib/exploration/access";
import { hospitalExteriorPlan } from "@/lib/st-marys/exterior";
import { hospitalInteriorPlan } from "@/lib/st-marys/interior";
import type { HospitalPlans } from "@/lib/st-marys/plan";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  try {
    const session = await getWalletSession(request.cookies.get(AUTH_COOKIE)?.value);
    if (!session || !isSessionForWallet(session.address, request.headers.get("X-Wallet-Address") ?? undefined)) {
      return Response.json({ error: "Verify the connected wallet." }, { status: 401, headers });
    }
    // Only the verified session determines preview access, including for
    // sessions issued before the hospital was locked.
    const mode = hospitalMode(session.address);
    if (mode === "locked") {
      return Response.json({ error: "coming soon" }, { status: 403, headers });
    }
    if (mode === "holders" && !(await walletLocationAccess(session.address)).canAccessHospital) {
      return Response.json({ error: "Two Gary Ghosts are required." }, { status: 403, headers });
    }
    return Response.json({
      street: hospitalExteriorPlan(),
      floor: hospitalInteriorPlan(),
    } satisfies HospitalPlans, { headers });
  } catch {
    return Response.json({ error: "Hospital access is temporarily unavailable." }, { status: 503, headers });
  }
}
