"use client";

import { useEffect, useRef } from "react";
import { useConnection } from "wagmi";

/** Keep the connected-wallet palette active across pages and native dialogs. */
export function WalletTheme() {
  const { isConnected, isReconnecting } = useConnection();
  const previousConnection = useRef(isConnected);
  const mistRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const changed = previousConnection.current !== isConnected;
    previousConnection.current = isConnected;
    let cancelled = false;
    let transition: ViewTransition | undefined;
    let mistAnimation: Animation | undefined;
    let switchTimer: number | undefined;

    const applyTheme = () => {
      // A skipped transition can still invoke its update callback later.
      if (cancelled) return;
      if (isConnected) root.dataset.walletTheme = "haunted";
      else delete root.dataset.walletTheme;
    };

    const finish = () => {
      if (cancelled) return;
      delete root.dataset.walletTransition;
      window.clearTimeout(switchTimer);
      mistAnimation?.cancel();
    };

    const dissolveThroughMist = () => {
      const mist = mistRef.current;
      if (!mist || typeof mist.animate !== "function") {
        applyTheme();
        return;
      }
      // Older browsers use a veil, switching palettes while the mist is opaque.
      mistAnimation = mist.animate([
        { opacity: 0, transform: "translate3d(-2%, 1%, 0)", offset: 0 },
        { opacity: 1, transform: "translate3d(0, 0, 0)", offset: 0.35 },
        { opacity: 1, offset: 0.45 },
        { opacity: 0, transform: "translate3d(2%, -1%, 0)", offset: 1 },
      ], { duration: 1400, easing: "ease-in-out" });
      switchTimer = window.setTimeout(applyTheme, 600);
      void mistAnimation.finished.then(() => {
        applyTheme();
        finish();
      }, () => { /* Cancellation is expected when wallet state changes again. */ });
    };

    const alreadyApplied = (root.dataset.walletTheme === "haunted") === isConnected;
    if (!changed || alreadyApplied || isReconnecting || document.visibilityState === "hidden" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Initial loads and restored sessions should not replay the entrance.
      applyTheme();
    } else if (typeof document.startViewTransition === "function") {
      root.dataset.walletTransition = "active";
      try {
        transition = document.startViewTransition(applyTheme);
        void transition.ready.catch(() => { /* The browser may skip the visuals. */ });
        void transition.finished.then(finish, () => {
          applyTheme();
          finish();
        });
      } catch {
        delete root.dataset.walletTransition;
        dissolveThroughMist();
      }
    } else {
      dissolveThroughMist();
    }

    return () => {
      cancelled = true;
      window.clearTimeout(switchTimer);
      transition?.skipTransition();
      mistAnimation?.cancel();
      delete root.dataset.walletTransition;
    };
  }, [isConnected, isReconnecting]);

  useEffect(() => () => {
    delete document.documentElement.dataset.walletTheme;
  }, []);

  return <div ref={mistRef} className="wallet-theme-mist" aria-hidden="true" />;
}
