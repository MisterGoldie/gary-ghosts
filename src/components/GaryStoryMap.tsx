"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { garyStories, type GaryStory } from "@/lib/gary-stories";
import { LocationExperience } from "@/components/exploration/LocationExperience";

const locations = [
  { id: "ammons-house", name: "The Ammons house" },
  { id: "st-marys-mercy-hospital", name: "St. Mary’s Mercy Hospital" },
];
const zoomLevels = [1, 1.5, 2];
const minimumMapWidth = 640;
const mapIdleDelay = 3000;

export function GaryStoryMap() {
  const [location, setLocation] = useState(locations[0]);
  const tour = garyStories.find(story => story.id === location.id)!;
  const [zoomIndex, setZoomIndex] = useState(0);
  const [selected, setSelected] = useState<GaryStory | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [controlsVisible, setControlsVisible] = useState(true);
  const idleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const zoom = zoomLevels[zoomIndex];

  const revealMapControls = useCallback(() => {
    setControlsVisible(true);
    if (idleTimeoutRef.current !== null) clearTimeout(idleTimeoutRef.current);
    idleTimeoutRef.current = setTimeout(() => setControlsVisible(false), mapIdleDelay);
  }, []);

  useEffect(() => {
    revealMapControls();
    return () => {
      if (idleTimeoutRef.current !== null) clearTimeout(idleTimeoutRef.current);
    };
  }, [revealMapControls]);

  useEffect(() => {
    const followHash = () => {
      const story = garyStories.find(item => window.location.hash === `#${item.id}`);
      setSelected(story ?? null);
    };
    followHash();
    window.addEventListener("hashchange", followHash);
    window.addEventListener("popstate", followHash);
    return () => {
      window.removeEventListener("hashchange", followHash);
      window.removeEventListener("popstate", followHash);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!selected || !dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setCopyStatus("");
    dialog.showModal();
    dialog.scrollTop = 0;
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [selected]);

  function openStory(story: GaryStory, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    window.history.replaceState(window.history.state, "", `#${story.id}`);
    setSelected(story);
  }

  function finishClosing() {
    if (selected && window.location.hash === `#${selected.id}`) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
    setSelected(null);
    if (triggerRef.current?.isConnected) {
      triggerRef.current.focus({ preventScroll: true });
    } else {
      viewportRef.current?.focus({ preventScroll: true });
    }
  }

  function changeZoom(next: number) {
    const viewport = viewportRef.current;
    if (!viewport || next === zoomIndex) return;
    const centerX = (viewport.scrollLeft + viewport.clientWidth / 2) / viewport.scrollWidth;
    const centerY = (viewport.scrollTop + viewport.clientHeight / 2) / viewport.scrollHeight;
    setZoomIndex(next);
    window.requestAnimationFrame(() => {
      viewport.scrollLeft = centerX * viewport.scrollWidth - viewport.clientWidth / 2;
      viewport.scrollTop = centerY * viewport.scrollHeight - viewport.clientHeight / 2;
    });
  }

  async function copyStoryLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyStatus("Story link copied.");
    } catch {
      setCopyStatus("Copy the link from your address bar to share this story.");
    }
  }

  return (
    <>
      <div className="space-y-8">
        <figure className="mx-auto w-full min-w-0 max-w-[960px]">
          <div
            className="gary-map-frame"
            data-controls-visible={controlsVisible}
            onPointerEnter={revealMapControls}
            onPointerMove={revealMapControls}
            onPointerDownCapture={revealMapControls}
            onPointerUpCapture={revealMapControls}
            onPointerCancelCapture={revealMapControls}
            onScrollCapture={revealMapControls}
            onWheelCapture={revealMapControls}
            onFocusCapture={revealMapControls}
            onKeyDownCapture={revealMapControls}
          >
            <div
              ref={viewportRef}
              className="gary-map-viewport"
              tabIndex={0}
              role="region"
              aria-label="Illustrated map of Gary with story locations"
              aria-describedby="gary-map-help"
            >
              <div
                className="gary-map-canvas"
                style={{ width: `${zoom * 100}%`, minWidth: minimumMapWidth * zoom }}
              >
                <Image
                  src="/garymap.webp"
                  width={2336}
                  height={1752}
                  alt="Illustrated map of Gary, Indiana, showing Lake Michigan, Gary Works, Marquette Park, Broadway, and the city's neighborhoods."
                  priority
                  fetchPriority="high"
                  sizes="(min-width: 1000px) 1920px, (min-width: 680px) calc(200vw - 80px), 1280px"
                  className="block h-auto w-full select-none"
                  draggable={false}
                />
                {garyStories.map(story => (
                  <button
                    key={story.id}
                    type="button"
                    className="gary-map-marker group"
                    style={{ left: `${story.position.x}%`, top: `${story.position.y}%` }}
                    aria-label={`Read ${story.title} at ${story.address}`}
                    aria-haspopup="dialog"
                    aria-controls="gary-story-dialog"
                    onClick={event => openStory(story, event.currentTarget)}
                  >
                    <span
                      className="gary-map-marker-label"
                      style={{
                        ...(story.position.x < 20 ? { left: "-0.5rem", transform: "none" } : {}),
                        ...(story.position.x > 75 ? { left: "auto", right: "-0.5rem", transform: "none" } : {}),
                        ...(story.labelPosition === "below" ? { bottom: "auto", top: "calc(100% + 6px)" } : {}),
                      }}
                    >
                      {story.nickname}
                    </span>
                    <svg width="48" height="60" viewBox="0 0 48 60" fill="none" aria-hidden="true">
                      <path d="M24 58S2 35 2 24a22 22 0 1 1 44 0c0 11-22 34-22 34Z" fill="currentColor" stroke="#faf6ee" strokeWidth="3" />
                      <circle cx="24" cy="24" r="15" fill="#faf6ee" />
                      <text x="24" y="29" textAnchor="middle" fontSize="17" fontWeight="700" fill="#171310">{story.number}</text>
                    </svg>
                  </button>
                ))}
              </div>
            </div>

            <div className="gary-map-zoom" role="group" aria-label="Map zoom controls">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoomIndex === 0}
                onClick={() => changeZoom(Math.max(0, zoomIndex - 1))}
              >
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 10h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              </button>
              <span className="min-w-12 text-center text-xs tabular-nums" aria-live="polite">{zoom * 100}%</span>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoomIndex === zoomLevels.length - 1}
                onClick={() => changeZoom(Math.min(zoomLevels.length - 1, zoomIndex + 1))}
              >
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 10h12M10 4v12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              </button>
            </div>
          </div>
          <figcaption className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs leading-relaxed text-muted">
            <span>Gary, Indiana · Illustrated map</span>
            <span>Story locations are approximate.</span>
          </figcaption>
          <p id="gary-map-help" className="mt-2 text-sm leading-relaxed text-muted">
            Scroll or swipe to move around the map. Use + and − for a closer look. Pick a pin or a story to begin.
            {" "}Pins and controls fade when idle. Touch or move the map to show them again.
          </p>
        </figure>

        <div className="min-w-0">
          <div className="tour-locations" role="group" aria-label="3D locations">
            {locations.map(place => (
              <button type="button" key={place.id} aria-pressed={location.id === place.id}
                onClick={() => setLocation(place)}>{place.name}</button>
            ))}
          </div>
          <LocationExperience key={tour.id} story={tour} title={location.name}
            onReadStory={trigger => openStory(tour, trigger)} />
        </div>

        <section aria-labelledby="gary-locations-heading" className="min-w-0">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="gary-locations-heading" className="font-display text-3xl">Stories on the map</h2>
            <span className="text-xs text-muted">{garyStories.length} {garyStories.length === 1 ? "story" : "stories"}</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {garyStories.map(story => (
              <button
                key={story.id}
                type="button"
                className="gary-story-card group h-full"
                aria-haspopup="dialog"
                aria-controls="gary-story-dialog"
                onClick={event => openStory(story, event.currentTarget)}
              >
                <span className="mb-5 flex items-center justify-between gap-3">
                  <span className="gary-story-number" aria-hidden="true">{story.number}</span>
                  <span className="text-xs text-muted">{story.dates}</span>
                </span>
                <span className="text-xs text-wisp">{story.category}</span>
                <span className="mt-2 block font-display text-3xl leading-tight">{story.nickname}</span>
                <span className="mt-2 block text-xs text-muted">{story.address}</span>
                <span className="mt-4 block text-sm leading-relaxed text-bone/80">{story.preview}</span>
                <span className="mt-6 inline-block border-b border-wisp/40 pb-1 text-sm font-semibold text-wisp group-hover:border-wisp">Read story</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <dialog
        ref={dialogRef}
        id="gary-story-dialog"
        aria-labelledby="gary-story-title"
        aria-describedby="gary-story-introduction"
        className="gary-story-dialog"
        onClose={event => {
          if (!event.currentTarget.open) finishClosing();
        }}
        onClick={event => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
            event.currentTarget.close();
          }
        }}
      >
        {selected && (
          <article>
            <div className="gary-story-toolbar">
              <span className="text-xs text-muted">Explore Gary / Story {selected.number}</span>
              <button type="button" autoFocus className="gary-story-close" onClick={() => dialogRef.current?.close()}>
                Close
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
              </button>
            </div>

            <div className="px-6 pb-8 pt-5 sm:px-10 sm:pb-10 sm:pt-7">
              <p className="eyebrow">{selected.category} · {selected.dates}</p>
              <h2 id="gary-story-title" className="mt-4 max-w-lg font-display text-4xl leading-tight sm:text-5xl">{selected.title}</h2>
              <p className="mt-3 text-sm text-muted">{selected.address} · Gary, Indiana</p>
              {selected.image && (
                <figure className="mt-6">
                  <Image
                    src={selected.image.src}
                    alt={selected.image.alt}
                    width={selected.image.width}
                    height={selected.image.height}
                    priority
                    fetchPriority="high"
                    sizes="(min-width: 736px) 622px, (min-width: 640px) calc(100vw - 114px), calc(100vw - 82px)"
                    className="block h-auto w-full rounded-xl border border-hairline"
                  />
                  {selected.image.caption && (
                    <figcaption className="mt-2 text-xs leading-relaxed text-muted">{selected.image.caption}</figcaption>
                  )}
                </figure>
              )}
              <p id="gary-story-introduction" className="my-7 border-y border-hairline py-6 text-lg leading-relaxed text-bone sm:text-xl">{selected.introduction}</p>

              <div className="space-y-7">
                {selected.sections.map(section => (
                  <section key={section.heading}>
                    <h3 className="font-display text-2xl">{section.heading}</h3>
                    {section.paragraphs.map(paragraph => <p key={paragraph} className="mt-3 text-base leading-relaxed text-bone/80">{paragraph}</p>)}
                  </section>
                ))}
              </div>

              <section className="mt-8 border-t border-hairline pt-6" aria-labelledby="gary-story-sources">
                <h3 id="gary-story-sources" className="text-xl">Read the reporting</h3>
                <ul className="mt-3 space-y-3">
                  {selected.sources.map(source => (
                    <li key={source.url}>
                      <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-sm text-hex underline decoration-hex/30 underline-offset-4 hover:decoration-hex">
                        <span className="font-semibold">{source.publication}</span>: {source.title}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button type="button" onClick={copyStoryLink} className="btn btn-outline">Copy story link</button>
                <p role="status" className="text-sm text-muted">{copyStatus}</p>
              </div>
            </div>
          </article>
        )}
      </dialog>
    </>
  );
}
