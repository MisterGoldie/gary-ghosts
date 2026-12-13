const walletHosts = [
  "https://*.walletconnect.com", "wss://*.walletconnect.com",
  "https://*.walletconnect.org", "wss://*.walletconnect.org",
  "https://*.reown.com", "wss://*.reown.com",
  "https://*.web3modal.com", "https://*.web3modal.org",
  "https://*.coinbase.com", "wss://*.coinbase.com", "https://*.walletlink.org",
  "https://*.base.org",
];

export function securityPolicy(nonce: string, development: boolean) {
  if (!/^[A-Za-z0-9+/=]{32,}$/.test(nonce)) throw new Error("Invalid script nonce.");
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.walletconnect.com https://*.web3modal.com https://*.web3modal.org https://*.coinbase.com https://i.seadn.io https://i2.seadn.io https://ipfs.filebase.io https://gateway.pinata.cloud https://ipfs.io https://dweb.link",
    "font-src 'self' data:",
    "connect-src 'self' https://ethereum-rpc.publicnode.com https://eth.drpc.org https://*.vercel-insights.com " + walletHosts.join(" ") + (development ? " ws://localhost:* ws://127.0.0.1:*" : ""),
    "frame-src 'self' https://*.coinbase.com https://*.walletconnect.com https://*.walletconnect.org https://*.reown.com https://*.web3modal.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
