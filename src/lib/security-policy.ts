const walletHosts = [
  "https://*.coinbase.com", "wss://*.coinbase.com",
  "https://*.walletlink.org", "wss://*.walletlink.org", "https://*.base.org",
];

export const baselineSecurityPolicy = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";

function scriptPolicy(nonce: string, development: boolean) {
  if (!/^[A-Za-z0-9+/=]{32,}$/.test(nonce)) throw new Error("Invalid script nonce.");
  return `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`;
}

// Keep the nonce in the enforced response as well as the forwarded request.
// Next.js prefers this header when the host copies response headers to the renderer.
export function enforcedSecurityPolicy(nonce: string, development: boolean) {
  return [baselineSecurityPolicy, scriptPolicy(nonce, development), "script-src-attr 'none'"].join("; ");
}

export function securityPolicy(nonce: string, development: boolean) {
  return [
    "default-src 'self'",
    scriptPolicy(nonce, development),
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.coinbase.com https://i.seadn.io https://i2.seadn.io https://ipfs.filebase.io https://gateway.pinata.cloud https://ipfs.io https://dweb.link",
    "font-src 'self' data:",
    "connect-src 'self' https://ethereum-rpc.publicnode.com https://eth.drpc.org https://*.vercel-insights.com " + walletHosts.join(" ") + (development ? " ws://localhost:* ws://127.0.0.1:*" : ""),
    "frame-src 'self' https://*.coinbase.com https://*.walletlink.org https://*.base.org",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
