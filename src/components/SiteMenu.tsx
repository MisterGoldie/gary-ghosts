"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useConnection } from "wagmi";
import { WalletButton } from "./WalletButton";

const links = [
  { href: "/", label: "Home" },
  { href: "/mint", label: "OG" },
  { href: "/v2", label: "V2" },
  { href: "/explore", label: "Explore Gary" },
  { href: "/my-ghosts", label: "My Ghosts" },
  { href: "/faq", label: "FAQ" },
];

export function SiteMenu() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { isConnected } = useConnection();
  const wrapper = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname, isConnected]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div
      className="relative"
      ref={wrapper}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={toggle}
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={open}
        aria-controls="site-navigation"
        className="flex h-11 w-11 items-center justify-center text-bone transition-colors hover:text-wisp"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
          <path d={open ? "M6 6l12 12M18 6 6 18" : "M4 6h16M4 12h16M4 18h16"} />
        </svg>
      </button>

      {open && (
        <div id="site-navigation" className="panel absolute right-0 top-[calc(100%+0.75rem)] z-50 max-h-[calc(100dvh-7rem)] w-72 max-w-[calc(100vw-2.5rem)] overflow-y-auto p-2">
          <nav aria-label="Main navigation">
            {links.map(link => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                aria-current={pathname === link.href ? "page" : undefined}
                className={"block rounded-xl px-4 py-3 text-base transition-colors " + (pathname === link.href ? "bg-wisp/10 font-semibold text-wisp" : "text-bone/80 hover:bg-black/5 hover:text-bone")}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-2 border-t border-hairline p-2 pt-4">
            <p className="mb-2 text-center text-xs text-muted">Wallet</p>
            <WalletButton className="w-full" inlineOptions />
          </div>
        </div>
      )}
    </div>
  );
}
