# Gary Ghost — Web3 site

Marketing + mint site for the **Gary Ghost** NFT brand. Two collections:

| Collection | Status | Route |
| --- | --- | --- |
| OG | Mint live | `/mint` |
| Gary Ghosts V2 | December 22, 2026 at 8:00 AM CST | `/v2` |

Built with Next.js 15 (App Router), TypeScript, Tailwind CSS v4, wagmi + viem.

```bash
npm install
npm run node:setup           # Windows: installs Node 24 inside this project only
# Create .env.local for any optional settings below
yarn dev                     # http://localhost:3000; npm run dev also works
```

This project targets Node 24 (`.node-version`, `.nvmrc`, and `engines.node`). The npm scripts use Node 24 already installed on the host, or the verified Windows runtime in `.cache/node-runtime`. `node:setup` downloads the pinned official Node archive, checks its SHA-256 against nodejs.org, and installs it in that ignored project folder. It does not change the laptop's PATH or system Node installation. Other platforms can select Node 24 with their version manager. Deployments must use Node 24 as well.

Use `yarn dev` for the existing local workflow. Corepack remains configured for Yarn Classic. The project `.yarnrc` skips the launcher's engine check only for script commands; the scripts themselves enforce Node 24 before starting the application. This allows the laptop's unchanged Node installation to launch the project runtime.

Dependency installs and Vercel deployments use npm with the committed `package-lock.json`; `vercel.json` explicitly runs `npm ci --ignore-scripts` to retain the audited versions without running dependency installation scripts. Matching npm overrides and Yarn resolutions preserve the PostCSS security patch. The production build was verified with installation scripts disabled.

## Environment

Environment variables are optional. OG minting defaults to the existing Gary Ghosts contract on Ethereum mainnet.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_GEN1_CONTRACT` | Optional confirmation of the pinned OG address `0x396b3e128bb62a71813f4ef42bbe66ed2cc657df`. Other addresses are rejected. |
| `NEXT_PUBLIC_GEN2_CONTRACT` | V2 contract override. Defaults to `0x44fc0be497a6e882aa2c6751315e888df37bace6`. |
| `NEXT_PUBLIC_GEN1_PRICE_ETH` | Display/fallback price. Default `0.05`. Transactions use the on-chain `GHOST_PRICE`. |
| `NEXT_PUBLIC_GEN2_MINT_DATE` | V2 countdown timestamp. Defaults to `2026-12-22T14:00:00.000Z` (8:00 AM CST). |
| `OPENSEA_API_KEY` | Optional server-only OpenSea key for faster OG gallery lookups. Set in `.env.local` for development and in Vercel environment variables for deployment. Never use a `NEXT_PUBLIC_` prefix. |
| `API_TRUSTED_IP_HEADER` | Self-hosted deployments only: name of a client-IP header that your reverse proxy always overwrites. Leave unset for local development and Vercel. Never trust an arbitrary header forwarded unchanged from the browser. |
| `UPSTASH_REDIS_REST_URL` | Server-only Upstash HTTPS REST endpoint. Set in ignored `.env` locally and in Vercel environment variables for deployment. |
| `UPSTASH_REDIS_REST_TOKEN` | Server-only Upstash REST token. Never prefix with `NEXT_PUBLIC_` or commit it. Required with the URL when calling `getRedis()` from `src/lib/redis.ts`. |
| `NEXT_PUBLIC_LINK_X` / `_DISCORD` / `_OPENSEA` / `_ETHERSCAN` | Social + explorer links. |

## Placeholders to replace before launch

The Redis client is prepared for shared authentication storage. The configured local database passed connection, write, expiration, and atomic single-use consumption checks. Deployment credentials must also be configured in Vercel and verified after redeployment. Wallet authentication, protected asset delivery, and distributed rate limiting are not implemented by adding this client alone.

- **Copy + stats** — collection metadata lives in [`src/lib/collections.ts`](src/lib/collections.ts).
- **OG mint** uses `GhostMint()` with no arguments: one ghost per transaction at `GHOST_PRICE` plus gas. `tokenCount()` is the minted count; `MAX_TOKENS` is the cap. The site simulates each mint before wallet approval, waits for an Ethereum receipt, then refreshes the count and balance.
- **Allowlist form** — [`WaitlistForm`](src/components/WaitlistForm.tsx) validates and fakes success; wire it to a route handler or provider.
- **Website origin** — metadata identifies the site as `https://garyghosts.xyz` through `siteOrigin` in [`src/lib/config.ts`](src/lib/config.ts).

## Explore Gary

`/explore` uses `public/garymap.webp` as an interactive story map. Selecting a map pin or story card opens a keyboard-accessible story with reporting sources and a shareable URL such as `/explore#ammons-house`.

Add stories in `src/lib/gary-stories.ts`. Each story has a unique ID, copy, sources, and a position expressed as percentages of the illustrated map. Positions are approximate; the artwork is not a geographic basemap. This feature does not read collection exports or NFT trait data.

## Website images

Use WebP for every website image, including CSS backgrounds and public artwork. The existing artwork and photos in `public` use WebP; their unused PNG/JPG counterparts have been removed. New PNG, JPG, SVG, GIF, AVIF or TIFF images added to `public` get matching `.webp` files automatically through `npm run dev` and `npm run build`. During development, adding or changing a source image regenerates its WebP. WebP files work independently after their originals are removed. Do not add two sources with the same basename, such as `ghost.png` and `ghost.jpg`.

Reference the `.webp` file in components and CSS. Public URLs using an original extension also serve the corresponding WebP, and static imports of public originals resolve to WebP. Next.js remains configured for responsive WebP delivery, including remote OG artwork. Replace existing WebP artwork directly, or supply a new source image for conversion. Conversion preserves dimensions and alpha transparency, uses higher quality for the newspaper clipping, and uses lossless compression for the header logo and SVG artwork.

Page and dialog images use priority loading as soon as they mount. The wallet-theme background is preloaded by the root layout. Responsive image sizes still determine the downloaded resolution.

Run `npm run images:prepare` to convert images independently, and `npm run test:images` to verify conversion and future-image handling.

## My Ghosts gallery

The header menu includes Home, OG, V2, My Ghosts, and wallet connection. `/my-ghosts` is separate from minting. Click an owned ghost to open its artwork and traits.

The gallery calls `/api/og-ghosts/owned` for a complete, verified wallet list. Ownership reads and fallback scans run on the server at one Ethereum block. With `OPENSEA_API_KEY` set, OpenSea supplies candidate token IDs and cached images and traits. The key stays on the server.

If OpenSea is unavailable or its list is incomplete, the server checks all possible OG token IDs directly on Ethereum. A failed ownership lookup displays an error instead of an empty or partial collection.

The gallery displays six ghosts per page, caps thumbnails at 640 pixels, and requests metadata as soon as the current page's cards mount. Its images load eagerly with high priority. At most two metadata requests run at once. The `/api/og-ghosts/metadata` route reads the token URI from the pinned contract, loads IPFS through fallback gateways, coalesces duplicate requests, and caches successful results. Traits missing from OpenSea are fetched when the ghost is opened. Returning from a mobile wallet does not automatically rerun ownership or metadata reads; Refresh retries data and failed artwork.

Run `npm run test:gallery` for ownership, metadata, OpenSea pagination, and fallback checks. `npm run test:security` covers the existing mint safeguards.

## Migration note

The OG mint uses Ethereum mainnet for contract reads, wallet balances, transactions, and confirmations. It verifies the OG bytecode, exact mint price, and the NFT mint event before reporting success.

Injected browser wallets and Coinbase Wallet work without extra configuration. The unconfigured optional WalletConnect connector and its Reown dependency chain have been removed. No Reown account or project is needed for the current connectors.

## Security controls

The three OG API routes limit each client to 30 wallet lookups and 120 metadata requests per minute. Vercel's overwritten `x-vercel-forwarded-for` header identifies clients on Vercel; elsewhere, only `API_TRUSTED_IP_HEADER` is accepted. Without a trusted proxy header, requests share a fallback bucket. Untrusted `x-forwarded-for` values cannot reset the allowance. Limits return HTTP 429 with `Retry-After` and prevent upstream work from starting.

Ownership, OpenSea, and metadata loaders coalesce identical in-flight requests, limit concurrent work and queue size, and cache successful results in bounded maps. Verified ownership is cached for five seconds, OpenSea results for ten seconds, and metadata for ten minutes. Errors are not cached. These controls are per server process; they are not a distributed rate limiter or a substitute for Vercel Firewall limits across multiple instances. Hosting-level rules for `/api/og-ghosts` and its subpaths still need to be configured in the deployment dashboard.

The prepared hosting rule is **Gary Ghosts API requests**: Request Path **Starts With** `/api/og-ghosts`, **Rate Limit**, **Fixed Window**, **60 seconds**, **120 requests**, counting by **IP**, action **Too Many Requests (429)**. This covers wallet and metadata endpoints with one rule; the application's tighter wallet limit remains in place as well. In the Vercel project, open **Firewall → Configure → + New Rule**, review existing rules and the plan's pricing dialog, then use **Review Changes → Publish**. Do not replace an existing protective rule. Vercel's counters are per region. This account change is not configured by `vercel.json` and has not been applied by the local code changes. See [Vercel's rate-limiting setup](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).

All responses retain enforced anti-framing and MIME-sniffing protections. Pages receive an enforced nonce-based script policy, alongside base-tag, object, and form-target protections. Both the forwarded request and response carry the same nonce. A static page CSP in `next.config.ts` must not overwrite it: the Next.js renderer prioritizes that header and otherwise loses the nonce on production hosts. API and asset responses keep the basic static policy separately.

Additional image, style, font, wallet network, frame, and worker restrictions remain in **Content-Security-Policy-Report-Only** while real desktop and mobile wallet flows are checked. Those resource restrictions do not block requests yet. Per-request nonces require dynamic HTML rendering. Static artwork and optimized images remain cacheable. No external CSP reporting endpoint receives visitors' data.

Wagmi 3 includes the wallet SDKs the configured connectors use. Next.js uses the compatible PostCSS 8.5.33 security patch. Removing the unused WalletConnect/Reown SDK also removes its old Zod dependency, without forcing a Zod major-version override.

After deployment, run `yarn security:check https://garyghosts.xyz`. It checks fresh nonces against every rendered script on all main pages, enforced and staged policy consistency, protection headers, invalid API input, and WebP delivery. For an isolated local production build, use `yarn security:check http://127.0.0.1:3107 --production`. These HTTP checks do not approve a wallet request or execute a mint; check connect, disconnect, reconnect, the owned gallery, and opening a ghost manually on desktop and mobile before enforcing the additional resource restrictions.

Run `npm run test:security`, `npm run test:wallet`, `npm run test:gallery`, and `npm run test:images` after changes. Use `npm audit --omit=dev` to refresh dependency findings; advisory counts can change. The existing pinned contract, exact mint value, bytecode validation, simulation, and receipt checks remain in place.
