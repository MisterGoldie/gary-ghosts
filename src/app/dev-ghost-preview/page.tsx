import { notFound } from "next/navigation";
import OwnedGhost3DPreview from "@/components/OwnedGhost3DPreview";

export default async function DevGhostPreviewPage({ searchParams }: {
  searchParams: Promise<{ id?: string | string[] }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { id } = await searchParams;
  const tokenId = id === undefined ? 675 : typeof id === "string" ? Number(id) : NaN;
  if (!Number.isInteger(tokenId) || tokenId < 1 || tokenId > 750) notFound();
  const name = `Gary Ghost #${tokenId}`;

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <h1 className="mb-5 text-center font-display text-3xl font-semibold">{name}</h1>
      <div className="grid gap-5 md:grid-cols-2">
        <OwnedGhost3DPreview tokenId={tokenId} name={`${name} front`} />
        <OwnedGhost3DPreview tokenId={tokenId} name={`${name} back`} rearView />
      </div>
    </main>
  );
}
