"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConnection } from "wagmi";
import type { Address } from "viem";
import { OG_MAINNET_ADDRESS } from "@/lib/mint-target";
import { gen2Contract } from "@/lib/config";
import { ogGalleryQueryKey, type OwnedOgToken } from "@/lib/og-gallery";
import { fetchOwnedOgGhosts, fetchOwnedV2Ghosts, fetchOgMetadata, fetchV2Metadata, ghostImageProps, ghostImageSources, OG_GALLERY_PAGE_SIZE } from "@/lib/og-gallery-client";
import { previewBackground } from "@/lib/v2-preview-background";
import { useHydrated } from "@/lib/useHydrated";
import { WalletButton } from "./WalletButton";
import { GhostModelDownload } from "./GhostModelDownload";

const PAGE_SIZE = OG_GALLERY_PAGE_SIZE;
type LoadedGhostArtwork = { source: string; src: string };
type Collection = "OG" | "V2";
const contractFor = (collection: Collection) => collection === "OG" ? OG_MAINNET_ADDRESS : gen2Contract;
const OwnedGhost3DPreview = dynamic(() => import("./OwnedGhost3DPreview"), {
  ssr: false,
  loading: () => <div className="flex aspect-square items-center justify-center rounded-xl bg-black/10 text-sm text-muted" role="status">Preparing 3D model...</div>,
});

function useGhostMetadata(token: OwnedOgToken, collection: Collection, active = true, includeTraits = false) {
  return useQuery({
    queryKey: ["ghost-metadata", 5, contractFor(collection), token.tokenId, token.tokenURI],
    enabled: active && (!token.metadata || (includeTraits && token.metadata.attributes.length === 0)),
    initialData: token.metadata,
    queryFn: ({ signal }) => collection === "OG" ? fetchOgMetadata(token.tokenId, signal) : fetchV2Metadata(token.tokenId, signal),
    staleTime: includeTraits && token.metadata?.attributes.length === 0 ? 0 : 600_000,
    gcTime: 120_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}

function GhostArtwork({ token, metadata, background, expanded = false, allowRetry = false, preview, onReady }: {
  token: OwnedOgToken;
  metadata: ReturnType<typeof useGhostMetadata>;
  background?: string;
  expanded?: boolean;
  allowRetry?: boolean;
  preview?: LoadedGhostArtwork;
  onReady?: (artwork: LoadedGhostArtwork) => void;
}) {
  const [imageAttempt, setImageAttempt] = useState(0);
  const [loadedImage, setLoadedImage] = useState<string>();
  const [previewFailed, setPreviewFailed] = useState(false);
  const images = ghostImageSources(metadata.data?.images ?? [], preview?.source);
  const unavailable = (metadata.isError && !metadata.data) || (images.length > 0 && imageAttempt >= images.length);
  const image = unavailable ? undefined : images[imageAttempt];
  const name = metadata.data?.name || "Gary Ghosts #" + token.tokenId;
  const showingPreview = Boolean(expanded && preview && !previewFailed && (!image || loadedImage !== image));
  const onImageError = useCallback(() => {
    // Ignore duplicate errors from the previous source instead of skipping gateways.
    setImageAttempt(current => current === imageAttempt ? current + 1 : current);
  }, [imageAttempt]);
  return (
    <span style={background && (image || showingPreview) ? { background } : undefined}
      className={"relative block aspect-square w-full bg-black/5 " + (expanded ? "overflow-hidden rounded-xl" + (background ? "" : " max-h-[60dvh]") : "")}>
      {showingPreview && preview && (
        <img
          src={preview.src}
          width={640}
          height={640}
          alt={image ? "" : name}
          aria-hidden={image ? true : undefined}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 h-full w-full object-contain"
          onError={() => setPreviewFailed(true)}
        />
      )}
      {image ? (
        <img
          key={image}
          {...ghostImageProps(image, expanded)}
          alt={name}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          sizes={expanded ? "(min-width: 900px) 412px, (min-width: 640px) 45vw, 90vw" : "(min-width: 1152px) 358px, (min-width: 1024px) calc(33.333vw - 26px), (min-width: 640px) calc(50vw - 30px), calc(100vw - 42px)"}
          className={"h-full w-full object-contain" + (showingPreview ? " opacity-0" : "")}
          onLoad={event => {
            if (expanded) setLoadedImage(image);
            onReady?.({ source: image, src: event.currentTarget.currentSrc || event.currentTarget.src });
          }}
          onError={onImageError}
        />
      ) : !showingPreview ? (
        <span className="flex h-full flex-col items-center justify-center gap-3 px-5 text-center text-sm text-muted">
          <span>{unavailable ? "Artwork is temporarily unavailable." : "Loading artwork..."}</span>
          {unavailable && allowRetry && (
            <button type="button" onClick={() => {
              setImageAttempt(0);
              void metadata.refetch();
            }} className="text-wisp underline underline-offset-2">
              Retry artwork
            </button>
          )}
        </span>
      ) : null}
    </span>
  );
}

function GhostCard({ token, collection, onSelect }: {
  token: OwnedOgToken;
  collection: Collection;
  onSelect: (button: HTMLButtonElement, preview?: LoadedGhostArtwork) => void;
}) {
  const loadedArtwork = useRef<LoadedGhostArtwork | undefined>(undefined);
  const metadata = useGhostMetadata(token, collection);
  const name = metadata.data?.name || "Gary Ghosts " + collection + " #" + token.tokenId;
  return (
    <article className="panel overflow-hidden">
      <button
        type="button"
        onClick={event => onSelect(event.currentTarget, loadedArtwork.current)}
        aria-label={"View traits for " + name}
        aria-haspopup="dialog"
        aria-controls="owned-ghost-dialog"
        className="block w-full cursor-pointer text-bone focus-visible:-outline-offset-4"
      >
        <GhostArtwork
          key={ghostImageSources(metadata.data?.images ?? []).join("|") || token.tokenId}
          token={token}
          metadata={metadata}
          onReady={artwork => { loadedArtwork.current = artwork; }}
        />
        <span className="block p-4 text-center">
          <span className="block font-display text-xl font-semibold">{name}</span>
          <span className="mt-1 block text-xs text-muted">{collection} Collection / #{token.tokenId}</span>
        </span>
      </button>
    </article>
  );
}

function GhostDetails({ token, collection, address, preview, onClose }: { token: OwnedOgToken; collection: Collection; address: Address; preview?: LoadedGhostArtwork; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [artworkView, setArtworkView] = useState<"2d" | "3d">("2d");
  const metadata = useGhostMetadata(token, collection, true, true);
  const name = metadata.data?.name || "Gary Ghosts " + collection + " #" + token.tokenId;
  const attributes = metadata.data?.attributes ?? [];
  const has3DModel = collection === "V2" && token.tokenId >= 1 && token.tokenId <= 750;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!dialog.open) dialog.showModal();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [token.tokenId]);

  return (
    <dialog
      ref={dialogRef}
      id="owned-ghost-dialog"
      aria-labelledby="owned-ghost-title"
      className="panel fixed inset-0 m-auto max-h-[90dvh] w-[92vw] max-w-4xl overflow-y-auto p-0 text-bone backdrop:bg-black/45 backdrop:backdrop-blur-sm"
      onClose={onClose}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close();
      }}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-hairline bg-panel px-5 py-4">
        <h2 id="owned-ghost-title" className="min-w-0 break-words font-display text-2xl font-semibold">{name}</h2>
        <button type="button" autoFocus onClick={() => dialogRef.current?.close()} className="btn btn-outline shrink-0 !px-4 !py-2">Close</button>
      </div>
      <div className="grid items-start gap-6 p-5 sm:grid-cols-2 sm:p-6">
        <div>
          {has3DModel && (
            <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl border border-hairline p-1" role="group" aria-label="Ghost preview">
              <button type="button" aria-pressed={artworkView === "2d"} onClick={() => setArtworkView("2d")}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${artworkView === "2d" ? "bg-panel text-bone" : "text-muted hover:text-bone"}`}>
                2D artwork
              </button>
              <button type="button" aria-pressed={artworkView === "3d"} onClick={() => setArtworkView("3d")}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${artworkView === "3d" ? "bg-panel text-bone" : "text-muted hover:text-bone"}`}>
                3D model
              </button>
            </div>
          )}
          {artworkView === "3d" && has3DModel
            ? <OwnedGhost3DPreview tokenId={token.tokenId} name={name} poseOnIdle />
            : <GhostArtwork token={token} metadata={metadata} preview={preview} background={has3DModel ? previewBackground(token.tokenId) : undefined} expanded allowRetry />}
          {has3DModel && <GhostModelDownload address={address} tokenId={token.tokenId} />}
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-muted">{collection} Collection / #{token.tokenId}</p>
          <h3 className="mt-3 font-display text-2xl font-semibold">Traits</h3>
          {(metadata.isPending && Boolean(token.tokenURI)) || (metadata.isFetching && attributes.length === 0) ? (
            <p className="mt-4 text-sm text-muted" role="status">Loading traits...</p>
          ) : !metadata.data || (metadata.isError && attributes.length === 0) ? (
            <div className="mt-4 text-sm text-muted">
              <p>Trait metadata is temporarily unavailable.</p>
              <button type="button" onClick={() => void metadata.refetch()} className="mt-3 text-wisp underline underline-offset-2">Retry metadata</button>
            </div>
          ) : attributes.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No trait details are available in this NFT&apos;s metadata.</p>
          ) : (
            <dl className="mt-4 grid grid-cols-2 gap-3">
              {attributes.map((trait, index) => (
                <div key={trait.traitType + ":" + index} className="panel-soft min-w-0 p-3">
                  <dt className="break-words text-label uppercase tracking-[0.12em] text-muted">{trait.traitType}</dt>
                  <dd className="mt-1 break-words text-sm font-semibold">{trait.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <a href={"https://opensea.io/assets/ethereum/" + contractFor(collection) + "/" + token.tokenId} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 text-sm text-wisp underline underline-offset-2">
            <Image src="/opensea-mark.webp" width={20} height={20} priority fetchPriority="high" alt="" aria-hidden="true" />
            View on OpenSea
          </a>
        </div>
      </div>
    </dialog>
  );
}

function ConnectedGallery({ address, collection }: { address: Address; collection: Collection }) {
  const queryClient = useQueryClient();
  const [artworkVersion, setArtworkVersion] = useState(0);
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<{ tokenId: number; preview?: LoadedGhostArtwork } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const ownership = useQuery({
    queryKey: collection === "OG" ? ogGalleryQueryKey(address) : ["v2-ghosts", gen2Contract, address.toLowerCase()],
    queryFn: ({ signal }) => collection === "OG" ? fetchOwnedOgGhosts(address, signal) : fetchOwnedV2Ghosts(address, signal),
    staleTime: 60_000,
    gcTime: 120_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const refresh = () => {
    setArtworkVersion(version => version + 1);
    void queryClient.invalidateQueries({ queryKey: ["ghost-metadata", 5, contractFor(collection)] });
    void ownership.refetch();
  };
  const tokens = ownership.data?.tokens ?? [];
  const pageCount = Math.max(1, Math.ceil(tokens.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = tokens.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const selected = ownership.isError ? undefined : tokens.find(token => token.tokenId === selection?.tokenId);
  const closeDetails = useCallback(() => {
    setSelection(null);
    if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (selection && !selected) setSelection(null);
  }, [selection, selected]);

  return (
    <div className="mt-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted" role="status">
          {ownership.isError
            ? "Ownership could not be checked."
            : ownership.data
              ? "You own " + ownership.data.balance + (ownership.data.balance === 1 ? ` ${collection} Ghost.` : ` ${collection} Ghosts.`)
              : `Checking your ${collection} Ghosts...`}
        </p>
        <button type="button" onClick={refresh} disabled={ownership.isFetching} className="btn btn-outline !px-4 !py-2">
          {ownership.isFetching ? "Refreshing..." : "Refresh"}
        </button>
      </div>
      {ownership.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label={`Loading your ${collection} Ghosts`} aria-busy="true">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="panel overflow-hidden" aria-hidden="true">
              <div className="aspect-square animate-pulse bg-black/5 motion-reduce:animate-none" />
              <div className="h-20" />
            </div>
          ))}
        </div>
      ) : ownership.isError ? (
        <div className="panel p-6 text-center" role="alert">
          <p>We could not verify your full collection right now.</p>
          <p className="mt-2 text-sm text-muted">Please check your connection and try Refresh again.</p>
        </div>
      ) : tokens.length === 0 ? (
        <div className="panel p-6 text-center"><p>No {collection} Ghosts found in this wallet.</p></div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map(token => (
              <GhostCard key={token.tokenId + ":" + token.tokenURI + ":" + artworkVersion} token={token} collection={collection} onSelect={(button, preview) => { trigger.current = button; setSelection({ tokenId: token.tokenId, preview }); }} />
            ))}
          </div>
          {pageCount > 1 && (
            <nav className="mt-6 flex items-center justify-center gap-4" aria-label="Your ghost gallery pages">
              <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} className="btn btn-outline !px-4 !py-2">Previous</button>
              <span className="text-sm text-muted">Page {currentPage + 1} of {pageCount}</span>
              <button type="button" disabled={currentPage === pageCount - 1} onClick={() => setPage(currentPage + 1)} className="btn btn-outline !px-4 !py-2">Next</button>
            </nav>
          )}
        </>
      )}
      {selected && <GhostDetails key={selected.tokenId} token={selected} collection={collection} address={address} preview={selection?.preview} onClose={closeDetails} />}
    </div>
  );
}

export function OwnedOgGallery() {
  const { address, isConnected } = useConnection();
  const hydrated = useHydrated();
  const [collection, setCollection] = useState<Collection>("OG");
  return (
    <section className="mt-8" aria-labelledby="owned-og-heading">
      <h1 id="owned-og-heading" className="text-center font-display text-4xl font-bold sm:text-5xl">My Ghosts</h1>
      <p className="mt-3 text-center text-sm text-muted">Your Gary Ghosts, grouped by collection.</p>
      {!hydrated ? (
        <p className="mt-6 text-center text-sm text-muted">Loading wallet...</p>
      ) : isConnected && address ? (
        <div className="mt-8">
          <div role="group" aria-label="Ghost collection" className="mx-auto grid max-w-md grid-cols-2 gap-2 rounded-xl border border-hairline p-1.5">
            {(["OG", "V2"] as const).map(option => (
              <button key={option} type="button" aria-pressed={collection === option} aria-controls="ghost-collection-panel"
                onClick={() => setCollection(option)}
                className={`rounded-lg border px-4 py-3 text-center font-display text-lg font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wisp ${collection === option ? "border-wisp bg-panel text-bone" : "border-transparent text-muted hover:text-bone"}`}>
                {option} Ghosts
              </button>
            ))}
          </div>
          <section key={collection} id="ghost-collection-panel" aria-label={`${collection} Collection`} className="mt-7">
            <h2 className="border-b border-hairline pb-3 font-display text-3xl font-semibold">{collection} Collection</h2>
            <ConnectedGallery key={address.toLowerCase() + ":" + collection} address={address} collection={collection} />
          </section>
        </div>
      ) : (
        <div className="panel mt-6 p-6 text-center">
          <p>Connect your wallet to see your OG and V2 Ghosts.</p>
          <div className="mt-4 flex justify-center"><WalletButton /></div>
        </div>
      )}
    </section>
  );
}
