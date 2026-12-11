import type { Metadata } from "next";
import Link from "next/link";
import { GaryStoryMap } from "@/components/GaryStoryMap";

export const metadata: Metadata = {
  title: "Explore Gary",
  description:
    "Explore an illustrated map of Gary, Indiana, and uncover the stories of the Ammons family haunting and City Methodist Church in the city that inspired Gary Ghosts.",
};

export default function ExploreGaryPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:py-12 lg:py-14">
      <nav className="flex items-center gap-2 text-xs text-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-bone">Home</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Explore Gary</span>
      </nav>

      <header className="mb-8 mt-7 grid gap-4 sm:mb-10 lg:grid-cols-[1fr_25rem] lg:items-end lg:gap-10">
        <div>
          <p className="eyebrow mb-3">The city behind the ghosts</p>
          <h1 className="font-display text-5xl leading-none sm:text-7xl">
            Explore <span className="text-wisp">Gary</span>
          </h1>
        </div>
        <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
          Get to know the city that inspired Gary Ghosts. Pick a marked location
          to uncover its story.
        </p>
      </header>

      <GaryStoryMap />
    </div>
  );
}
