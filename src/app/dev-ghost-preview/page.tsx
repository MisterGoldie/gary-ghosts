import { notFound } from "next/navigation";
import OwnedGhost3DPreview from "@/components/OwnedGhost3DPreview";

export default function DevGhostPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <h1 className="mb-5 text-center font-display text-3xl font-semibold">Gary Ghost #146 — 3D preview</h1>
      <OwnedGhost3DPreview tokenId={146} name="Gary Ghost #146" />
    </main>
  );
}
