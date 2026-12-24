"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { zeroAddress } from "viem";
import { useQuery } from "@tanstack/react-query";
import { fetchOwnedV2Ghosts } from "@/lib/og-gallery-client";
import { useConnection, useReadContract, useSignMessage } from "wagmi";
import { mainnet } from "wagmi/chains";
import { gen2Contract, gen2MintConfigured } from "@/lib/config";
import { OG_MAINNET_ADDRESS } from "@/lib/mint-target";
import { ogGalleryAbi } from "@/lib/og-gallery";
import { hasAmmonsHouseAccess, houseChapters, isHouseSessionForWallet, type HouseChapterId, type HouseSceneProps, type HouseViewControls } from "@/lib/ammons-house";
import { rooms, walkKey, type Room, type WalkControls } from "@/lib/ammons-interior";
import { createHouseAmbience } from "@/lib/house-ambience";
import { createDoorEffects } from "@/lib/ammons-door-sound";
import type { GaryStory } from "@/lib/gary-stories";
import { ShelfBook } from "./ammons/ShelfBook";
import { handwriting } from "./ammons/book-handwriting";
import { useHydrated } from "@/lib/useHydrated";

const ShoeViewer = dynamic(() => import("./ammons/ShoeViewer"), { ssr: false });
const HouseScene = dynamic(() => import("@/components/ammons/AmmonsHouseScene"), {
  ssr: false,
  loading: () => <p className="ammons-loading" role="status">Opening Carolina Street…</p>,
});

class SceneBoundary extends Component<{ children: ReactNode; onUnavailable: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onUnavailable(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function HouseIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m3 10 9-7 9 7v10H3V10Z" /><path d="M9 20v-7h6v7M6 9v-4h3" /></svg>;
}

export function AmmonsHouseExperience({ story, onReadStory }: { story: GaryStory; onReadStory: (trigger: HTMLButtonElement) => void }) {
  const hydrated = useHydrated();
  const { address, isConnected } = useConnection();
  const { mutateAsync: signMessageAsync } = useSignMessage();
  const connectedWallet = hydrated && isConnected ? address : undefined;
  const ownership = useReadContract({
    address: OG_MAINNET_ADDRESS,
    abi: ogGalleryAbi,
    functionName: "balanceOf",
    args: [connectedWallet ?? zeroAddress],
    chainId: mainnet.id,
    query: {
      enabled: Boolean(connectedWallet),
      staleTime: 15_000,
      refetchInterval: 15_000,
      retry: 1,
      refetchOnWindowFocus: true,
    },
  });
  const v2Ownership = useReadContract({
    address: gen2Contract,
    abi: ogGalleryAbi,
    functionName: "balanceOf",
    args: [connectedWallet ?? zeroAddress],
    chainId: mainnet.id,
    query: {
      enabled: Boolean(connectedWallet) && gen2MintConfigured,
      staleTime: 15_000,
      refetchInterval: 15_000,
      retry: 1,
      refetchOnWindowFocus: true,
    },
  });
  const ownershipChecks = [
    { enabled: Boolean(connectedWallet), balance: ownership.data, error: ownership.isError },
    { enabled: Boolean(connectedWallet) && gen2MintConfigured, balance: v2Ownership.data, error: v2Ownership.isError },
  ];
  const ownsLocally = hasAmmonsHouseAccess(Boolean(connectedWallet), ownershipChecks.map(check => check.balance));
  const checkingOwnership = Boolean(connectedWallet && !ownsLocally && ownershipChecks.some(check => check.enabled && check.balance === undefined && !check.error));
  const verificationError = Boolean(connectedWallet && !ownsLocally && !checkingOwnership && ownershipChecks.some(check => check.enabled && check.error));
  const [serverAccess, setServerAccess] = useState<{ address: string; allowed: boolean } | null>(null);
  const [authChecking, setAuthChecking] = useState(false);
  const [authError, setAuthError] = useState("");
  const canAccess = Boolean(connectedWallet && ownsLocally && serverAccess?.allowed && isHouseSessionForWallet(serverAccess.address, connectedWallet));
  const collectionLabel = gen2MintConfigured ? "OG or V2" : "OG";
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [night, setNight] = useState(true);
  const [inside, setInside] = useState(false);
  const [thirdPerson, setThirdPerson] = useState(false);
  const [choice, setChoice] = useState<{ wallet: string; id: number }>();
  const hasV2 = gen2MintConfigured && !v2Ownership.isError && !!v2Ownership.data;
  const wardrobe = useQuery({
    queryKey: ["v2-ghosts", gen2Contract, connectedWallet?.toLowerCase()],
    queryFn: ({ signal }) => fetchOwnedV2Ghosts(connectedWallet!, signal),
    enabled: canAccess && inside && thirdPerson && hasV2,
    refetchInterval: 30_000,
    retry: 1,
  });
  const tokens = hasV2 && !wardrobe.isError && wardrobe.data?.balance === Number(v2Ownership.data)
    ? wardrobe.data.tokens : [];
  const avatarId = (choice && choice.wallet === connectedWallet && tokens.some(t => t.tokenId === choice.id))
    ? choice.id : tokens[0]?.tokenId;
  const [seated, setSeated] = useState(false);
  const [passage, setPassage] = useState<HouseSceneProps["passage"]>(null);
  const entryShade = useRef<HTMLDivElement>(null);
  const [noteText, setNoteText] = useState<string | null>(null);
  const [room, setRoom] = useState<Room>("living");
  const [selected, setSelected] = useState<HouseChapterId>("arrival");
  const [visible, setVisible] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [soundStarting, setSoundStarting] = useState(false);
  const [soundError, setSoundError] = useState("");
  const sectionRef = useRef<HTMLElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HouseViewControls | null>(null);
  const walkRef = useRef<WalkControls | null>(null);
  const [volume, setVolume] = useState<GaryStory | null>(null);
  const [shoe, setShoe] = useState<import("three").Object3D | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    const controller = new AbortController();
    setAuthError("");
    setServerAccess(null);
    if (!connectedWallet) {
      void fetch("/api/auth/logout", { method: "POST", cache: "no-store" }).catch(() => undefined);
      setAuthChecking(false);
      return () => controller.abort();
    }
    setAuthChecking(true);
    fetch("/api/auth/session", { cache: "no-store", signal: controller.signal })
      .then(async response => response.json() as Promise<{ authenticated?: boolean; canAccessHouse?: boolean; address?: string }>)
      .then(result => setServerAccess({
        address: connectedWallet,
        allowed: result.authenticated === true && result.canAccessHouse === true && isHouseSessionForWallet(result.address, connectedWallet),
      }))
      .catch(error => { if (error?.name !== "AbortError") setServerAccess({ address: connectedWallet, allowed: false }); })
      .finally(() => { if (!controller.signal.aborted) setAuthChecking(false); });
    return () => controller.abort();
  }, [connectedWallet, hydrated]);

  const authenticateWallet = useCallback(async () => {
    if (!connectedWallet || !ownsLocally) return;
    const address = connectedWallet;
    setAuthChecking(true);
    setAuthError("");
    try {
      const challengeResponse = await fetch("/api/auth/challenge", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ address }),
      });
      if (!challengeResponse.ok) throw new Error("challenge");
      const challenge = await challengeResponse.json() as { nonce?: string; message?: string };
      if (!challenge.nonce || !challenge.message) throw new Error("challenge");
      const signature = await signMessageAsync({ message: challenge.message });
      const verifyResponse = await fetch("/api/auth/verify", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ address, nonce: challenge.nonce, message: challenge.message, signature }),
      });
      if (!verifyResponse.ok) throw new Error("verification");
      const result = await verifyResponse.json() as { authenticated?: boolean; address?: string };
      if (result.authenticated !== true || !isHouseSessionForWallet(result.address, address)) throw new Error("verification");
      setServerAccess({ address, allowed: true });
    } catch {
      setServerAccess({ address, allowed: false });
      setAuthError("Wallet verification was not completed. No transaction was sent.");
    } finally {
      setAuthChecking(false);
    }
  }, [connectedWallet, ownsLocally, signMessageAsync]);
  const readShelfBook = useCallback((volume: GaryStory) => {
    walkRef.current?.stop();
    setVolume(volume);
  }, []);
  const caseFile = useRef<HTMLDialogElement>(null);
  const ambienceRef = useRef<ReturnType<typeof createHouseAmbience> | null>(null);
  const doorEffectsRef = useRef<ReturnType<typeof createDoorEffects> | null>(null);
  const audioRequestRef = useRef(0);
  const active = houseChapters.find(entry => entry.id === selected)!;
  const chapter = story.sections[active.section];
  const sceneVisible = visible && pageVisible && canAccess;
  const sceneActive = started && !unavailable && canAccess;
  useEffect(() => () => { doorEffectsRef.current?.dispose(); doorEffectsRef.current = null; }, []);
  const onDoorOpen = useCallback(() => { doorEffectsRef.current?.playDoorPassage(); }, []);
  const onStep = useCallback(() => { doorEffectsRef.current?.step(); }, []);
  const onCoffeeSip = useCallback(() => { doorEffectsRef.current?.sip(); }, []);
  const onThreshold = useCallback((entered: boolean) => {
    if (entered) {
      ambienceRef.current?.setWindEnabled(false);
    }
    setInside(entered);
  }, []);
  useEffect(() => {
    const viewer = viewerRef.current;
    const section = sectionRef.current;
    if (!viewer || !section || !sceneActive || !sceneVisible || !ready) return;

    let timer: number;
    const reveal = () => {
      viewer.dataset.controlsVisible = "true";
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        viewer.dataset.controlsVisible = "false";
      }, 3000);
    };
    const events = ["pointermove", "pointerdown", "pointerup", "pointercancel",
      "lostpointercapture", "wheel", "focusin", "keydown", "keyup"];
    for (const event of events) section.addEventListener(event, reveal, true);
    reveal();
    return () => {
      window.clearTimeout(timer);
      for (const event of events) section.removeEventListener(event, reveal, true);
      delete viewer.dataset.controlsVisible;
    };
  }, [sceneActive, sceneVisible, ready, inside, room]);
  const onReady = useCallback(() => {
    if (passage === "exit") {
      ambienceRef.current?.setWindEnabled(true);
    }
    setReady(true);
    setPassage(null);
  }, [passage]);
  const onUnavailable = useCallback(() => { setUnavailable(true); setReady(false); }, []);

  const stopSound = useCallback(() => {
    audioRequestRef.current++;
    ambienceRef.current?.stop();
    ambienceRef.current = null;
    doorEffectsRef.current?.dispose();
    doorEffectsRef.current = null;
    setSoundOn(false);
    setSoundStarting(false);
  }, []);

  useEffect(() => {
    const element = sectionRef.current;
    const observer = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "80px" }) : null;
    if (element) observer?.observe(element);
    const followVisibility = () => setPageVisible(!document.hidden);
    followVisibility();
    document.addEventListener("visibilitychange", followVisibility);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", followVisibility);
      audioRequestRef.current++;
      ambienceRef.current?.stop();
      ambienceRef.current = null;
      doorEffectsRef.current?.dispose();
      doorEffectsRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!started || unavailable) stopSound();
  }, [started, unavailable, stopSound]);

  useEffect(() => {
    const context = ambienceRef.current?.context;
    if (!soundOn || !context) return;
    if (!sceneVisible) {
      void context.suspend().catch(() => {});
      return;
    }
    // Some mobile browsers require another gesture after an audio interruption.
    const resume = () => {
      if (context.state !== "running" && context.state !== "closed") {
        void context.resume().catch(() => {});
      }
    };
    void context.resume().catch(() => {});
    const section = sectionRef.current;
    section?.addEventListener("pointerdown", resume, true);
    section?.addEventListener("keydown", resume, true);
    return () => {
      section?.removeEventListener("pointerdown", resume, true);
      section?.removeEventListener("keydown", resume, true);
    };
  }, [sceneVisible, soundOn]);

  useEffect(() => {
    if (canAccess) return;
    stopSound();
    doorEffectsRef.current?.dispose();
    doorEffectsRef.current = null;
    setStarted(false);
    setReady(false);
    setInside(false);
    setPassage(null);
    setUnavailable(false);
  }, [canAccess, stopSound]);

  useEffect(() => {
    setNoteText(null);
    setVolume(null);
    setShoe(null);
    if (!inside) setSeated(false);
  }, [inside, room]);

  useEffect(() => {
    if (ready && (document.activeElement === document.body || sectionRef.current?.contains(document.activeElement))) viewerRef.current?.focus({ preventScroll: true });
  }, [ready]);

  function centerViewer() {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const bounds = viewer.getBoundingClientRect();
    const header = parseFloat(getComputedStyle(viewer).scrollMarginTop);
    if (bounds.top < header || bounds.bottom > window.innerHeight) {
      viewer.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }

  function startScene() {
    if (!canAccess) return;
    setPassage(null);
    setNoteText(null);
    setInside(false);
    setUnavailable(false);
    setReady(false);
    setAttempt(value => value + 1);
    setStarted(true);
    centerViewer();
  }

  function exitScene() {
    stopSound();
    doorEffectsRef.current?.dispose();
    doorEffectsRef.current = null;
    setPassage(null);
    setNoteText(null);
    setInside(false);
    setStarted(false);
    setReady(false);
    setUnavailable(false);
  }

  function switchView(interior: boolean) {
    if (!ready || (!interior && room !== "porch")) return;
    centerViewer();
    walkRef.current?.stop();
    setReady(false);
    if (interior) setRoom("porch");
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      entryShade.current?.style.removeProperty("--shade");
      setPassage(interior ? "enter" : "exit");
    } else {
      onDoorOpen();
      ambienceRef.current?.setWindEnabled(!interior);
      setInside(interior);
    }
  }

  function visit(destination: Room) {
    walkRef.current?.visit(destination);
    centerViewer();
    viewerRef.current?.focus({ preventScroll: true });
  }

  async function toggleSound() {
    if (!canAccess) return;
    if (ambienceRef.current) { stopSound(); return; }
    const request = ++audioRequestRef.current;
    setSoundError("");
    setSoundStarting(true);
    try {
      // Create and resume directly from the click, including on mobile Safari.
      const ambience = createHouseAmbience();
      ambienceRef.current = ambience;
      const effects = createDoorEffects(ambience.context);
      doorEffectsRef.current = effects;
      ambience.setWindEnabled(!inside && passage !== "exit");
      await Promise.all([ambience.context.resume(), effects.ready]);
      if (audioRequestRef.current !== request || ambienceRef.current !== ambience) return;
      setSoundOn(true);
      setSoundStarting(false);
    } catch {
      if (audioRequestRef.current !== request) return;
      stopSound();
      setSoundError("Could not start the house sounds. Tap Animation sound to try again.");
    }
  }

  return (
    <section ref={sectionRef} className="ammons-experience" id="ammons-house-3d" aria-labelledby="ammons-3d-heading">
      <header className="ammons-heading">
        <div>
          <p className="eyebrow mb-2">Location 01 / A closer look</p>
          <h2 id="ammons-3d-heading" className="font-display text-4xl sm:text-5xl">The Ammons house</h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-muted">Explore the house from the street, then step inside and follow the stairs down to the basement.</p>
      </header>

      <div
        ref={viewerRef}
        className="ammons-viewer"
        data-night={night}
        data-inside={inside && !unavailable && canAccess}
        role="region"
        aria-label={inside && !unavailable && canAccess ? "Ammons house interior in 3D" : "Ammons house exterior in 3D"}
        aria-describedby="ammons-viewer-help"
        tabIndex={sceneActive && ready ? 0 : -1}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) walkRef.current?.stop(); }}
        onKeyUp={event => {
          const key = walkKey(event.key);
          if (key) walkRef.current?.release(key);
        }}
        onKeyDown={event => {
          if (!ready || event.ctrlKey || event.altKey || event.metaKey) return;
          if (seated && event.key === "Escape") { event.preventDefault(); walkRef.current?.toggleSeat(); return; }
          if (inside && room === "porch" && event.key === "Escape") { event.preventDefault(); switchView(false); return; }
          if (inside) {
            if (event.key.toLowerCase() === "v" && !seated && !event.repeat) {
              setThirdPerson(value => !value);
              return;
            }
            const key = walkKey(event.key);
            if (key) { event.preventDefault(); walkRef.current?.press(key); }
            if (event.key === "Home") { event.preventDefault(); visit("living"); }
            return;
          }
          if (event.target !== event.currentTarget) return;
          const action = {
            ArrowLeft: () => controlsRef.current?.rotate(-0.12, 0),
            ArrowRight: () => controlsRef.current?.rotate(0.12, 0),
            ArrowUp: () => controlsRef.current?.rotate(0, -0.1),
            ArrowDown: () => controlsRef.current?.rotate(0, 0.1),
            "+": () => controlsRef.current?.zoom(0.84),
            "=": () => controlsRef.current?.zoom(0.84),
            "-": () => controlsRef.current?.zoom(1.19),
            Home: () => controlsRef.current?.reset(),
            Escape: exitScene,
          }[event.key];
          if (action) { event.preventDefault(); action(); }
        }}
      >
        {sceneActive && (
          <SceneBoundary key={attempt} onUnavailable={onUnavailable}>
            <HouseScene night={night} visible={sceneVisible} controlsRef={controlsRef} onReady={onReady} onUnavailable={onUnavailable}
              thirdPerson={thirdPerson} avatarId={avatarId}
              passage={passage} entryShade={entryShade} onThreshold={onThreshold} onDoorOpen={onDoorOpen} onStep={onStep} onCoffeeSip={onCoffeeSip}
              inside={inside} walkRef={walkRef} onRoomChange={setRoom} onSeatChange={setSeated} onReadNote={setNoteText} onReadBook={readShelfBook} onInspectShoe={setShoe} />
          </SceneBoundary>
        )}

        {sceneActive && (passage || inside) && (
          <div ref={entryShade} className="ammons-entry-shade" data-moving={!!passage} aria-hidden="true" />
        )}
        {sceneActive && passage && <span className="sr-only" role="status">
          {passage === "enter" ? "Entering the front porch…" : "Going outside…"}
        </span>}
        {sceneActive && noteText && (
          <div className="ammons-book-note" role="status" aria-live="polite">
            <button type="button" aria-label="Close note" onClick={() => setNoteText(null)}>×</button>
            {noteText === "groceries" ? (
              <div className={handwriting.className}>
                <p className="underline">Groceries</p>
                <ul className="list-disc pl-6 text-2xl leading-tight">
                  <li>Eggs</li>
                  <li>Milk</li>
                  <li>Bread</li>
                  <li>Cereal</li>
                </ul>
              </div>
            ) : <p className="font-display">{noteText}</p>}
          </div>
        )}

        {!sceneActive && (
          <div className="ammons-poster">
            <Image src="/demon.webp" alt="The Ammons house, with its gabled roof and enclosed front porch." fill sizes="(min-width: 1200px) 1080px, calc(100vw - 40px)" className="object-cover" />
            <div className="ammons-poster-content">
              <span className="ammons-address">3860 Carolina Street · Gary, Indiana</span>
              {unavailable ? (
                <>
                  <p className="max-w-sm text-center text-sm" role="status">The 3D view couldn’t open. The full story is still available below.</p>
                  {canAccess && <button type="button" className="ammons-enter" onClick={startScene}><HouseIcon />Try 3D again</button>}
                </>
              ) : canAccess ? (
                <>
                  <p className="font-display text-3xl sm:text-4xl">Some stories stay with a place.</p>
                  <button type="button" className="ammons-enter" onClick={startScene}><HouseIcon />Explore in 3D</button>
                </>
              ) : !connectedWallet ? (
                <p className="max-w-sm text-center text-sm" role="status">Connect your wallet to check access. It must own at least one Gary Ghost from the {collectionLabel} collection to explore in 3D.</p>
              ) : checkingOwnership ? (
                <p className="max-w-sm text-center text-sm" role="status">
                  Checking {gen2MintConfigured ? "OG and V2 Gary Ghost" : "OG Gary Ghost"} ownership on Ethereum mainnet…
                </p>
              ) : verificationError ? (
                <>
                  <p className="max-w-sm text-center text-sm" role="alert">Collection ownership could not be verified. Retry the check to access the 3D house.</p>
                  <button type="button" className="ammons-enter" disabled={ownership.isFetching || v2Ownership.isFetching} onClick={() => {
                    void ownership.refetch();
                    if (gen2MintConfigured) void v2Ownership.refetch();
                  }}>
                    {ownership.isFetching || v2Ownership.isFetching ? "Checking…" : "Retry ownership check"}
                  </button>
                </>
              ) : !ownsLocally ? (
                <p className="max-w-sm text-center text-sm" role="status">This wallet does not own a Gary Ghost from the {collectionLabel} collection. Connect a wallet that owns at least one to explore in 3D.</p>
              ) : authChecking || serverAccess === null ? (
                <p className="max-w-sm text-center text-sm" role="status">Verifying your wallet session securely</p>
              ) : (
                <>
                  <p className="max-w-sm text-center text-sm" role={authError ? "alert" : "status"}>
                    {authError || "Sign a free message to verify ownership and open the 3D house. No transaction is sent."}
                  </p>
                  <button type="button" className="ammons-enter" onClick={() => void authenticateWallet()} disabled={authChecking}>
                    Verify wallet
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {sceneActive && !passage && (
          <>
            {!ready && <p className="ammons-loading" role="status">{inside ? "Stepping inside…" : "Opening Carolina Street…"}</p>}
            <div className="ammons-scene-label" role="status">{inside ? rooms[room].label : "Carolina Street"}<span>{night ? "After dark" : "Daylight"}</span></div>
            {inside && room === "living" && (
              <button type="button" className="ammons-door" disabled={!ready} onClick={() => walkRef.current?.toggleSeat()}>
                {seated ? "Stand up" : "Sit on couch"}
              </button>
            )}
            {seated ? null : inside ? (
              <div className="ammons-walk" role="group" aria-label="Walk through the house">
                {(["w", "s"] as const).map(key => (
                  <button key={key} type="button" disabled={!ready} aria-label={key === "w" ? "Walk forward" : "Walk backward"}
                    onPointerDown={event => {
                      if (event.button !== 0) return;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      walkRef.current?.press(key);
                    }}
                    onLostPointerCapture={() => walkRef.current?.release(key)}
                    onContextMenu={event => event.preventDefault()}
                    onClick={event => {
                      if (event.detail === 0) { walkRef.current?.press(key); walkRef.current?.release(key); }
                    }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d={key === "w" ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7"} />
                    </svg>
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" className="ammons-case-trigger" aria-label="Case file" aria-haspopup="dialog"
                disabled={!ready} onClick={() => caseFile.current?.showModal()}>
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2 19V5h7l2 2h10v4M2 19l3-8h18l-3 8H2Z" />
                </svg>
                <span>Case file</span>
              </button>
            )}
            {(!inside || room === "porch") && (
              <button type="button" className="ammons-door" disabled={!ready} onClick={() => switchView(!inside)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M4 21V3h12v18H4Zm4-9h2m6-8 4 1v14l-4 1" />
                </svg>
                {inside ? "Go outside" : "Enter house"}
              </button>
            )}
          </>
        )}
      </div>

      {sceneActive && inside && (
        <div className="ammons-rooms" role="group" aria-label="Go to a room">
          {(["porch", "living", "kitchen", "basement"] as const).map(destination => (
            <button key={destination} type="button" aria-pressed={destination === room} disabled={!ready} onClick={() => visit(destination)}>
              {rooms[destination].label}
            </button>
          ))}
        </div>
      )}
      {sceneActive && (
        <div className="ammons-tools" aria-label="3D house controls" role="group">
          <div className="ammons-tool-group">
            <button type="button" className="ammons-tool" aria-pressed={!night} onClick={() => {
              setNight(false);
              if (room === "basement" || noteText === "3:03 AM") setNoteText(null);
            }}>Day</button>
            <button type="button" className="ammons-tool" aria-pressed={night} onClick={() => setNight(true)}>Night</button>
          </div>
          {inside && (
            <button type="button" className="ammons-tool" aria-pressed={thirdPerson && !seated}
              disabled={!ready || seated} onClick={() => {
                setThirdPerson(value => !value);
                viewerRef.current?.focus({ preventScroll: true });
              }}>Third person</button>
          )}
          {inside && thirdPerson && hasV2 && !seated && (
            tokens.length ? (
              <select aria-label="Play as your V2 ghost" className="ammons-tool bg-panel" value={avatarId}
                style={{ backgroundColor: "var(--color-panel)" }}
                onChange={event => {
                  if (connectedWallet) setChoice({ wallet: connectedWallet, id: Number(event.target.value) });
                }}>
                {tokens.map(({ tokenId }) => <option key={tokenId} value={tokenId}>Ghost #{tokenId}</option>)}
              </select>
            ) : wardrobe.isFetching ? <span role="status" className="text-xs">Finding your ghosts…</span>
              : <button type="button" className="ammons-tool" onClick={() => void wardrobe.refetch()}>Retry loading ghosts</button>
          )}
          {!inside && <div className="ammons-tool-group">
            <button type="button" className="ammons-tool ammons-tool-square" aria-label="Zoom out on the house" disabled={!ready} onClick={() => controlsRef.current?.zoom(1.19)}>−</button>
            <button type="button" className="ammons-tool ammons-tool-square" aria-label="Zoom in on the house" disabled={!ready} onClick={() => controlsRef.current?.zoom(0.84)}>+</button>
            <button type="button" className="ammons-tool" disabled={!ready} onClick={() => controlsRef.current?.reset()}>Reset view</button>
          </div>}
          <button type="button" className="ammons-tool" aria-pressed={soundOn} disabled={!ready || soundStarting} onClick={() => void toggleSound()}>{soundStarting ? "Loading sound..." : soundOn ? "Animation sound on" : "Animation sound off"}</button>
          <button type="button" className="ammons-tool ml-auto" onClick={exitScene}>View photo</button>
        </div>
      )}
      <p id="ammons-viewer-help" className="ammons-caption">
        {sceneActive && (seated
          ? "Drag to look around. Select Stand up or press Escape to return to your spot. "
          : inside
          ? (thirdPerson ? "Drag to orbit your ghost. " : "Drag to look around. ") +
            "Hold the arrows to walk, use WASD or the arrow keys, or choose a room. Press V to switch views. "
          : "Drag to turn. Pinch or use + / − to zoom. Arrow keys turn the house when the view is focused. ")}
        {sceneActive && "Tap or move over the scene to bring back hidden controls. "}
        The exterior draws on the photograph. The floor plan and furnishings are imagined.
      </p>
      {soundError && <p role="status" className="mt-2 text-sm text-muted">{soundError}</p>}

      {sceneActive && inside && shoe && (
        <ShoeViewer shoe={shoe} onClose={() => {
          setShoe(null);
          viewerRef.current?.focus({ preventScroll: true });
        }} />
      )}
      {sceneActive && inside && volume && (
        <ShelfBook story={volume} onTurnPage={() => doorEffectsRef.current?.turnPage()} onClose={() => {
          setVolume(null);
          viewerRef.current?.focus({ preventScroll: true });
        }} />
      )}
      {sceneActive && !inside && (
        <dialog ref={caseFile} className="ammons-case" aria-labelledby="ammons-case-title">
          <header>
            <div>
              <span>Gary, Indiana / 2011?2012</span>
              <h3 id="ammons-case-title">3860 Carolina Street</h3>
            </div>
            <button type="button" aria-label="Close case file" onClick={() => caseFile.current?.close()}>Close</button>
          </header>
          <div role="group" aria-label="Case file chapters">
            {houseChapters.map(entry => (
              <button type="button" key={entry.id} aria-pressed={entry.id === selected}
                onClick={() => setSelected(entry.id)}>{entry.label}</button>
            ))}
          </div>
          <article key={selected} aria-live="polite" tabIndex={0}>
            <span>Chapter {active.number} / The Ammons family</span>
            <h4>{chapter.heading}</h4>
            {chapter.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </article>
        </dialog>
      )}

      <div className="ammons-story-navigation" role="group" aria-label="Chapters of the Ammons house story">
        {houseChapters.map(entry => (
          <button key={entry.id} type="button" className="ammons-chapter-button" aria-pressed={selected === entry.id} aria-controls="ammons-story-chapter" onClick={() => setSelected(entry.id)}>
            <span>{entry.number}</span>{entry.label}
          </button>
        ))}
      </div>
      <div className="ammons-story-chapter" id="ammons-story-chapter" aria-live="polite" aria-atomic="true">
        <p className="eyebrow mb-2">Chapter {active.number}</p>
        <h3 className="font-display text-3xl">{chapter.heading}</h3>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-bone/80">{chapter.paragraphs[0]}</p>
      </div>
      <button type="button" className="ammons-read-story" aria-haspopup="dialog" aria-controls="gary-story-dialog" onClick={event => onReadStory(event.currentTarget)}>Read the complete story <span aria-hidden="true">↗</span></button>
    </section>
  );
}
