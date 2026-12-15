"use client";

import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import type { Address } from "viem";
import { useHydrated } from "@/lib/useHydrated";

function ConnectedAllowlistStatus({ address }: { address: Address }) {
  const status = useQuery({
    queryKey: ["v2-allowlist", 1, address.toLowerCase()],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/v2/allowlist?address=" + encodeURIComponent(address), {
        signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Allowlist check failed.");
      const result: unknown = await response.json();
      if (!result || typeof result !== "object" || !("allowlisted" in result) || typeof result.allowlisted !== "boolean") {
        throw new Error("Invalid allowlist response.");
      }
      return result.allowlisted;
    },
    staleTime: 60_000,
    gcTime: 300_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });

  return (
    <div className="mt-2" role="status" aria-live="polite" aria-atomic="true">
      <p className={"text-sm leading-relaxed " + (status.isSuccess && status.data ? "font-semibold text-spectral" : "text-bone/80")}>
        {status.isPending
          ? "Checking your V2 allowlist status..."
          : status.isError
            ? "We couldn't check the allowlist right now. Please try again."
            : status.data
              ? "Your wallet is on the V2 allowlist."
              : "This wallet is not on the V2 allowlist."}
      </p>
      <p className="mt-2 font-mono text-xs text-muted" title={address}>
        {address.slice(0, 6)}...{address.slice(-4)}
      </p>
      {status.isError && (
        <button type="button" onClick={() => void status.refetch()} disabled={status.isFetching}
          className="mt-3 text-sm text-wisp underline underline-offset-4 disabled:opacity-50">
          Try again
        </button>
      )}
    </div>
  );
}

export function V2AllowlistStatus() {
  const hydrated = useHydrated();
  const { address, isConnected, isConnecting, isReconnecting } = useConnection();
  const connecting = hydrated && (isConnecting || isReconnecting);
  const wallet = hydrated && isConnected && !connecting ? address : undefined;

  return (
    <section className="panel-soft mt-7 max-w-md p-4 sm:p-5" aria-labelledby="v2-allowlist-heading">
      <h2 id="v2-allowlist-heading" className="font-display text-base font-semibold">V2 allowlist</h2>
      {wallet ? (
        <ConnectedAllowlistStatus key={wallet.toLowerCase()} address={wallet} />
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-muted" role="status">
          {connecting ? "Connecting your wallet..." : "Connect your wallet to check if you're on the V2 allowlist."}
        </p>
      )}
    </section>
  );
}
