import type { NextConfig } from "next";
import { publicImagesPlugin, webpRewrite } from "./scripts/webp-images.cjs";
import { baselineSecurityPolicy } from "./src/lib/security-policy";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/v2-ghosts/model": ["./public/ghost-*/*.webp", "./public/ghost-shoes/*.svg"],
  },
  distDir: process.env.NEXT_BUILD_DIR || ".next",
  typescript: process.env.NEXT_BUILD_TSCONFIG ? { tsconfigPath: process.env.NEXT_BUILD_TSCONFIG } : {},
  images: {
    formats: ["image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "i.seadn.io", pathname: "/**" },
      { protocol: "https", hostname: "i2.seadn.io", pathname: "/**" },
      { protocol: "https", hostname: "ipfs.filebase.io", pathname: "/ipfs/**" },
      { protocol: "https", hostname: "gateway.pinata.cloud", pathname: "/ipfs/**" },
      { protocol: "https", hostname: "ipfs.io", pathname: "/ipfs/**" },
      { protocol: "https", hostname: "dweb.link", pathname: "/ipfs/**" },
    ],
  },
  async rewrites() {
    return { beforeFiles: [webpRewrite], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
    ] }, ...[
      "/api/:path*", "/_next/:path*",
      "/:asset(.*\\.(?:ico|svg|webp|png|jpg|jpeg|gif|avif|woff2?))",
    ].map(source => ({ source, headers: [{ key: "Content-Security-Policy", value: baselineSecurityPolicy }] }))];
  },
  webpack: (config, { webpack }) => {
    // Future static imports of public artwork use its generated WebP too.
    config.plugins.push(publicImagesPlugin(webpack));
    // MetaMask SDK imports React Native storage; pino only needs pino-pretty
    // when a pretty transport is requested. Both are optional and unused here.
    config.resolve.alias = {
      ...config.resolve.alias,
      "@react-native-async-storage/async-storage": false,
    };
    config.externals.push("pino-pretty", "encoding");
    return config;
  },
};

export default nextConfig;
