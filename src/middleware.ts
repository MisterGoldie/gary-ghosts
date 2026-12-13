import { NextRequest, NextResponse } from "next/server";
import { securityPolicy } from "./lib/security-policy";

export function middleware(request: NextRequest) {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const policy = securityPolicy(nonce, process.env.NODE_ENV !== "production");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  // Next.js reads the request policy to attach the nonce to its own scripts.
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  // Stage script restrictions before enforcing them against real wallet SDKs.
  response.headers.set("Content-Security-Policy-Report-Only", policy);
  return response;
}

export const config = {
  matcher: ["/((?!api(?:/|$)|_next/|favicon\\.ico$|icon\\.svg$|.*\\.(?:webp|png|jpg|jpeg|svg|gif|avif|woff2?)$).*)"],
};
