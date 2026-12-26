import { notFound } from "next/navigation";
import OwnedGhost3DPreview from "@/components/OwnedGhost3DPreview";

export default function DevGhostPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <h1 className="mb-5 text-center font-display text-3xl font-semibold">Gary Ghost #675</h1>
      <div className="grid gap-5 md:grid-cols-2">
        <OwnedGhost3DPreview tokenId={675} name="Gary Ghost #675 front" />
        <OwnedGhost3DPreview tokenId={675} name="Gary Ghost #675 back" rearView />
      </div>
    </main>
  );
}
