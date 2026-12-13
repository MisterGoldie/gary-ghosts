import { createConfig, http } from "wagmi";
import { fallback } from "viem";
import { mainnet } from "wagmi/chains";
import { coinbaseWallet } from "wagmi/connectors/coinbaseWallet";
import { injected } from "wagmi/connectors/injected";
import { walletConnect } from "wagmi/connectors/walletConnect";
import { siteOrigin, walletConnectProjectId } from "./config";

const chains = [mainnet] as const;

export const wagmiConfig = createConfig({
  chains,
  // Restore wallet state after mount so Hydrate cannot notify wallet
  // subscribers while React is rendering the provider.
  ssr: true,
  connectors: [
    injected({ shimDisconnect: true }),
    coinbaseWallet({ appName: "Gary Ghost" }),
    ...(walletConnectProjectId
      ? [
          walletConnect({
            projectId: walletConnectProjectId,
            showQrModal: true,
            metadata: {
              name: "Gary Ghost",
              description: "Collection by Goldie",
              url: siteOrigin,
              icons: [siteOrigin + "/sidelogo.webp"],
            },
          }),
        ]
      : []),
  ],
  transports: {
    [mainnet.id]: fallback([
      http("https://ethereum-rpc.publicnode.com", { timeout: 8000, retryCount: 0 }),
      http("https://eth.drpc.org", { timeout: 8000, retryCount: 0 }),
    ], { retryCount: 0 }),
  },
});

// OG minting is pinned to Ethereum mainnet.
export const targetChain = mainnet;

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
