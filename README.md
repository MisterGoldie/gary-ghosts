# Gary Ghost — Web3 site

Marketing + mint site for the **Gary Ghost** NFT brand. Two collections:

| Collection | Status | Route |
| --- | --- | --- |
| OG | Mint live | `/mint` |
| Gary Ghosts V2 | December 22, 2026 at 8:00 AM CST | `/v2` |

Built with Next.js 15 (App Router), TypeScript, Tailwind CSS v4, wagmi + viem.

```bash
npm install
# Create .env.local for any optional settings below
npm run dev                  # http://localhost:3000
```

## Environment

Environment variables are optional. OG minting defaults to the existing Gary Ghosts contract on Ethereum mainnet.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_GEN1_CONTRACT` | Optional confirmation of the pinned OG address `0x396b3e128bb62a71813f4ef42bbe66ed2cc657df`. Other addresses are rejected. |
| `NEXT_PUBLIC_GEN2_CONTRACT` | V2 contract override. Defaults to `0x44fc0be497a6e882aa2c6751315e888df37bace6`. |
| `NEXT_PUBLIC_GEN1_PRICE_ETH` | Display/fallback price. Default `0.05`. Transactions use the on-chain `GHOST_PRICE`. |
| `NEXT_PUBLIC_GEN2_MINT_DATE` | V2 countdown timestamp. Defaults to `2026-12-22T14:00:00.000Z` (8:00 AM CST). |
| `OPENSEA_API_KEY` | Optional server-only OpenSea key for faster OG gallery lookups. Set in `.env.local` for development and in Vercel environment variables for deployment. Never use a `NEXT_PUBLIC_` prefix. |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Adds the WalletConnect connector when set. |
| `NEXT_PUBLIC_LINK_X` / `_DISCORD` / `_OPENSEA` / `_ETHERSCAN` | Social + explorer links. |

## Placeholders to replace before launch

- **Copy + stats** — collection metadata lives in [`src/lib/collections.ts`](src/lib/collections.ts).
- **OG mint** uses `GhostMint()` with no arguments: one ghost per transaction at `GHOST_PRICE` plus gas. `tokenCount()` is the minted count; `MAX_TOKENS` is the cap. The site simulates each mint before wallet approval, waits for an Ethereum receipt, then refreshes the count and balance.
- **Allowlist form** — [`WaitlistForm`](src/components/WaitlistForm.tsx) validates and fakes success; wire it to a route handler or provider.
- **Metadata** — `metadataBase` in [`src/app/layout.tsx`](src/app/layout.tsx) is a placeholder domain.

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

Injected browser wallets and Coinbase Wallet work without extra configuration. WalletConnect QR/mobile connections additionally require `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`.
