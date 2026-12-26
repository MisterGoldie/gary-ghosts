import { notFound } from "next/navigation";
import OwnedGhost3DPreview from "@/components/OwnedGhost3DPreview";

export default function DevGhostPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <h1 className="mb-5 text-center font-display text-3xl font-semibold">Gary Ghost #292 — 3D preview</h1>
      <OwnedGhost3DPreview tokenId={292} name="Gary Ghost #292" rearView />
    </main>
  );
}
