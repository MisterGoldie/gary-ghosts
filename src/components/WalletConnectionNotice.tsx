"use client";

import { useEffect, useState } from "react";
import { useAccountEffect } from "wagmi";

type WalletNotice = { status: "connected"; address: string } | { status: "disconnected" };

export function WalletConnectionNotice() {
  const [notice, setNotice] = useState<WalletNotice | null>(null);

  useAccountEffect({
    onConnect({ isReconnected, address }) {
      // Returning sessions should not produce a new success notification.
      setNotice(isReconnected ? null : { status: "connected", address });
    },
    onDisconnect() {
      setNotice({ status: "disconnected" });
    },
  });

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-sm sm:left-auto sm:right-6 sm:mx-0 sm:w-80"
    >
      {notice && (
        <div className={"panel pointer-events-auto relative p-5 pr-14 shadow-lg " + (notice.status === "connected" ? "border-spectral/30" : "")}>
          <div className="flex items-start gap-3">
            <span className={"mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full " + (notice.status === "connected" ? "bg-spectral/10 text-spectral" : "bg-black/5 text-muted")} aria-hidden="true">
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
                <path d={notice.status === "connected" ? "m4 10 4 4 8-8" : "M4 10h12"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-bone">{notice.status === "connected" ? "Wallet connected" : "Wallet disconnected"}</p>
              {notice.status === "connected" && (
                <p className="mt-1 text-sm text-muted" title={notice.address}>
                  {notice.address.slice(0, 6)}…{notice.address.slice(-4)}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss wallet status message"
            onClick={() => setNotice(null)}
            className="absolute right-2 top-2 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-black/5 hover:text-bone"
          >
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
