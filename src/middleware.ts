import { NextRequest, NextResponse } from "next/server";
import { enforcedSecurityPolicy, securityPolicy } from "./lib/security-policy";

export function middleware(request: NextRequest) {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const development = process.env.NODE_ENV !== "production";
  const policy = securityPolicy(nonce, development);
  const enforced = enforcedSecurityPolicy(nonce, development);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  // Next.js reads the request policy to attach the nonce to its own scripts.
  headers.set("Content-Security-Policy", enforced);
  headers.set("Content-Security-Policy-Report-Only", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", enforced);
  // Resource and wallet network allowlists remain staged separately.
  response.headers.set("Content-Security-Policy-Report-Only", policy);
  return response;
}

export const config = {
  matcher: ["/((?!api(?:/|$)|_next/|favicon\\.ico$|icon\\.svg$|.*\\.(?:webp|png|jpg|jpeg|svg|gif|avif|woff2?)$).*)"],
};
