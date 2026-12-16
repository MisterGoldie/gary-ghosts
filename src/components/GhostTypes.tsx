"use client";

import { useEffect, useRef, useState } from "react";
import { ghostTypeImageProps, type GhostArtworkPreview } from "@/lib/ghost-types-artwork";
import artisticArtwork from "../../public/artistic.webp";
import artisticBackground from "../../public/artistbg.webp";
import fighterArtwork from "../../public/fighter.webp";
import fighterBackground from "../../public/boxingbg.webp";
import responsibleArtwork from "../../public/responsible.webp";
import responsibleBackground from "../../public/responsiblebg.webp";
import standardArtwork from "../../public/standard.webp";
import standardBackground from "../../public/standardbg.webp";
import childishArtwork from "../../public/childish-ghost.webp";
import childishBackground from "../../public/childbg.webp";
import sideprofileArtwork from "../../public/sideprofile.webp";
import sideprofileBackground from "../../public/sideprofilebg.webp";

const ghostTypes = [
  {
    id: "artistic",
    name: "The Artistic Ghost",
    image: artisticArtwork,
    background: artisticBackground,
    alt: "Blue Artistic Ghost holding a paintbrush and a palette",
    description:
      "A creative spirit with a paintbrush in one hand and a palette in the other. The Artistic Ghost is always looking for a new way to express itself.",
  },
  {
    id: "fighter",
    name: "The Fighter Ghost",
    image: fighterArtwork,
    background: fighterBackground,
    alt: "Fighter Ghost wearing red boxing gloves",
    description:
      "With boxing gloves on and a heart that never quits, the Fighter Ghost brings determination to every challenge. Even when knocked down, it gets right back up.",
  },
  {
    id: "responsible",
    name: "The Responsible Ghost",
    image: responsibleArtwork,
    background: responsibleBackground,
    alt: "Responsible Ghost with a small white ghost pet",
    description:
      "The Responsible Ghost looks after his ghost pet, making sure his little companion is safe, happy, and never left behind.",
  },
  {
    id: "standard",
    name: "The Standard Ghost",
    image: standardArtwork,
    background: standardBackground,
    alt: "Orange Standard Ghost with a simple smile and a patched sheet",
    description:
      "A pretty average ghost. The Standard Ghost keeps things simple and takes each day as it comes.",
  },
  {
    id: "childish",
    name: "The Childish Ghost",
    image: childishArtwork,
    background: childishBackground,
    alt: "Hooded Childish Ghost holding a green trick-or-treat bucket",
    description:
      "The youngest ghost in the group, the Childish Ghost is a kid who just likes to have fun. Every day is a chance to play and find a new adventure.",
  },
  {
    id: "sideprofile",
    name: "The Side Profile Ghost",
    image: sideprofileArtwork,
    background: sideprofileBackground,
    alt: "Purple Side Profile Ghost holding a paintbrush",
    description:
      "The Side Profile Ghost loves being the center of attention. He knows his best angle and is always ready to steal the spotlight.",
  },
];

type GhostType = (typeof ghostTypes)[number];

function GhostArtwork({ ghost, expanded = false, preview, onReady }: {
  ghost: GhostType;
  expanded?: boolean;
  preview?: GhostArtworkPreview;
  onReady?: (artwork: GhostArtworkPreview) => void;
}) {
  const [loaded, setLoaded] = useState<Partial<GhostArtworkPreview>>({});
  const loadedRef = useRef<Partial<GhostArtworkPreview>>({});
  const [failed, setFailed] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const ready = Boolean(loaded.foreground && (!ghost.background || loaded.background));
  const showingPreview = Boolean(expanded && preview?.foreground &&
    (!ghost.background || preview.background) && !previewFailed && !ready);

  const markLoaded = (layer: keyof GhostArtworkPreview, image: HTMLImageElement) => {
    if (generation.current !== attempt) return;
    const source = image.currentSrc || image.src;
    if (loadedRef.current[layer] === source) return;
    const layers = { ...loadedRef.current, [layer]: source };
    loadedRef.current = layers;
    setLoaded(layers);
    if (layers.foreground && (!ghost.background || layers.background)) {
      onReady?.({ foreground: layers.foreground, background: layers.background });
    }
  };

  const checkCached = (layer: keyof GhostArtworkPreview, image: HTMLImageElement | null) => {
    // Cached images can finish before React attaches the load event handler.
    if (!image?.complete || generation.current !== attempt) return;
    if (image.naturalWidth > 0) markLoaded(layer, image);
    else if (!failed) setFailed(true);
  };

  return (
    <span aria-busy={!ready && !showingPreview && !failed}
      className={"artwork-surface relative block aspect-square w-full shrink-0 overflow-hidden" + (expanded ? " mx-auto max-h-[45dvh] sm:max-h-[65dvh]" : "")}>
      {showingPreview && preview && (
        <span className="absolute inset-0" aria-hidden="true">
          {preview.background && <img src={preview.background} alt="" loading="eager" decoding="async"
            onError={() => setPreviewFailed(true)} className="absolute inset-0 h-full w-full object-cover opacity-75" />}
          <img src={preview.foreground} alt="" loading="eager" decoding="async"
            onError={() => setPreviewFailed(true)} className="absolute inset-0 z-10 h-full w-full object-contain" />
        </span>
      )}
      <span key={attempt} className={"absolute inset-0 transition-opacity duration-200 motion-reduce:transition-none " + (ready ? "opacity-100" : "opacity-0")}>
        {ghost.background && <img
          {...ghostTypeImageProps(ghost.background, { expanded, background: true })}
          ref={image => checkCached("background", image)}
          alt=""
          aria-hidden="true"
          onLoad={event => markLoaded("background", event.currentTarget)}
          onError={() => { if (generation.current === attempt) setFailed(true); }}
          className="absolute inset-0 h-full w-full object-cover opacity-75"
        />}
        <img
          {...ghostTypeImageProps(ghost.image, { expanded })}
          ref={image => checkCached("foreground", image)}
          alt={ghost.alt}
          onLoad={event => markLoaded("foreground", event.currentTarget)}
          onError={() => { if (generation.current === attempt) setFailed(true); }}
          className="absolute inset-0 z-10 h-full w-full object-contain"
        />
      </span>
      {!ready && !showingPreview && (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-3 text-center text-xs text-neutral-600" role={expanded ? "status" : undefined}>
          <span>{failed ? "Artwork is temporarily unavailable." : "Loading artwork..."}</span>
          {failed && expanded && (
            <button type="button" className="underline underline-offset-4" onClick={() => {
              generation.current++;
              loadedRef.current = {};
              setLoaded({});
              setFailed(false);
              setAttempt(generation.current);
            }}>Try again</button>
          )}
        </span>
      )}
    </span>
  );
}

export function GhostTypes() {
  const [selected, setSelected] = useState<GhostType | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const artworkPreviews = useRef(new Map<string, GhostArtworkPreview>());

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!selected || !dialog) return;
    const source = triggerRef.current?.getBoundingClientRect();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();

    let animation: Animation | undefined;
    if (source && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && typeof dialog.animate === "function") {
      const target = dialog.getBoundingClientRect();
      const x = source.left + source.width / 2 - target.left - target.width / 2;
      const y = source.top + source.height / 2 - target.top - target.height / 2;
      const scale = Math.min(source.width / target.width, source.height / target.height);
      animation = dialog.animate([
        { transform: "translate(" + x + "px, " + y + "px) scale(" + scale + ")", opacity: 0.4 },
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
      ], { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }

    return () => {
      animation?.cancel();
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [selected]);

  return (
    <section className="mt-16" aria-labelledby="ghost-types-heading">
      <h2 id="ghost-types-heading" className="text-center font-display text-3xl font-semibold sm:text-4xl">
        What kind of ghost are you?
      </h2>
      <p className="mt-3 text-center text-sm text-muted">Pick a ghost to learn more about them.</p>

      <div className="mt-8 grid grid-cols-2 items-start gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
        {ghostTypes.map((ghost) => (
          <button
            key={ghost.id}
            type="button"
            aria-haspopup="dialog"
            aria-controls="ghost-detail-dialog"
            onClick={(event) => { triggerRef.current = event.currentTarget; setSelected(ghost); }}
            className="ghost-type-card group min-w-0 cursor-pointer overflow-hidden pb-4 text-center transition-colors hover:border-wisp/50 focus-visible:-outline-offset-4"
          >
            <GhostArtwork ghost={ghost} onReady={artwork => { artworkPreviews.current.set(ghost.id, artwork); }} />
            <span className="relative mt-3 flex min-h-12 items-center justify-center px-5">
              <span className="w-full text-center font-display text-base font-semibold leading-snug sm:text-lg">{ghost.name}</span>
              <span aria-hidden="true" className="absolute right-1 top-1/2 -translate-y-1/2 text-xl text-wisp">+</span>
            </span>
            <span className="mt-1 block text-center text-xs text-muted">More information</span>
          </button>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        id="ghost-detail-dialog"
        aria-labelledby="ghost-detail-name"
        aria-describedby="ghost-detail-description"
        className="panel fixed inset-0 m-auto h-fit max-h-[90dvh] w-[92vw] max-w-3xl overflow-y-auto p-0 text-bone backdrop:bg-black/45 backdrop:backdrop-blur-sm"
        onClose={() => {
          setSelected(null);
          if (triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true });
        }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close();
        }}
      >
        {selected && (
          <div className="relative p-5 pt-16 sm:p-8 sm:pt-16">
            <button type="button" autoFocus onClick={() => dialogRef.current?.close()} className="btn btn-outline absolute right-4 top-4 min-h-8 !px-3 !py-1 !text-[0.65rem] !tracking-[0.06em]">
              Close
            </button>
            <div className="grid items-center gap-5 sm:grid-cols-[1.15fr_1fr] sm:gap-8">
              <GhostArtwork key={selected.id} ghost={selected} expanded preview={artworkPreviews.current.get(selected.id)} />
              <div className="text-center">
                <h3 id="ghost-detail-name" className="font-display text-3xl font-semibold sm:text-4xl">{selected.name}</h3>
                <p id="ghost-detail-description" className="mt-4 text-base leading-relaxed text-muted">{selected.description}</p>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
