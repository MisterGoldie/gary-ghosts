import type { Metadata } from "next";
import Link from "next/link";
import { OwnedOgGallery } from "@/components/OwnedOgGallery";

export const metadata: Metadata = {
  title: "My Ghosts",
  description: "View the Gary Ghosts from the OG collection held by your connected wallet.",
};

export default function MyGhostsPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 lg:py-16">
      <nav className="flex items-center gap-2 text-xs text-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-bone">Home</Link>
        <span aria-hidden="true">/</span>
        <span>My Ghosts</span>
      </nav>
      <OwnedOgGallery />
    </div>
  );
}
