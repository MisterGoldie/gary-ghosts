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
import { houseChapters, type HouseSceneProps } from "@/lib/ammons-house";
import { hospitalMode, locationAccess, isSessionForWallet } from "@/lib/exploration/access";
import { verifyWallet, type SessionResult } from "@/lib/verify-wallet";
import { directory, hospitalChapters, levels, viewsOn, type Level, type HospitalView } from "@/lib/st-marys/layout";
import { walkKey } from "@/lib/exploration/movement";
import type { HospitalControls } from "./HospitalScene";
import type { ViewControls } from "@/lib/exploration/view";
import { rooms, type Room, type WalkControls } from "@/lib/ammons-interior";
import { createAmbience } from "@/lib/exploration/ambience";
import { createDoorEffects } from "@/lib/exploration/door-sound";
import type { GaryStory } from "@/lib/gary-stories";
import { ShelfBook } from "../ammons/ShelfBook";
import { watchTourMenus } from "@/lib/exploration/menu-buttons";
import { handwriting } from "../ammons/book-handwriting";
import { useHydrated } from "@/lib/useHydrated";

const HospitalScene = dynamic(() => import("./HospitalScene"), { ssr: false });
const ShoeViewer = dynamic(() => import("../ammons/ShoeViewer"), { ssr: false });
const HouseScene = dynamic(() => import("@/components/ammons/AmmonsHouseScene"), {
  ssr: false,
  loading: () => <p className="tour-loading" role="status">Opening Carolina Street…</p>,
});

class SceneBoundary extends Component<{ children: ReactNode; onUnavailable: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onUnavailable(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function LocationIcon({ hospital }: { hospital: boolean }) {
  if (hospital) return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M5 21V3h14v18H5ZM9 9h6m-3-3v6M9 21v-6h6v6" />
    </svg>
  );
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m3 10 9-7 9 7v10H3V10Z" /><path d="M9 20v-7h6v7M6 9v-4h3" /></svg>;
}

const hasV2Contract = gen2MintConfigured && gen2Contract.toLowerCase() !== OG_MAINNET_ADDRESS.toLowerCase();

export function LocationExperience({ story, title, onReadStory }: { story: GaryStory; title: string; onReadStory: (trigger: HTMLButtonElement) => void }) {
  const hospital = story.id === "st-marys-mercy-hospital";
  const permission = hospital ? "canAccessHospital" : "canAccessHouse";
  const [hospitalView, setHospitalView] = useState<HospitalView>("street");
  const hospitalWalk = useRef<HospitalControls | null>(null);
  const [level, setLevel] = useState<Level>(1);
  const [controllerPrompt, setControllerPrompt] = useState("");
  const [nearCouch, setNearCouch] = useState(false);
  const [hospitalPrompt, setHospitalPrompt] = useState("");
  const [roomLabel, setRoomLabel] = useState("");
  const [riding, setRiding] = useState(false);
  const hospitalViews = viewsOn(level);
  const elevator = useRef<HTMLDialogElement>(null);
  const callElevator = useCallback(() => {
    hospitalWalk.current?.stop();
    elevator.current?.showModal();
  }, []);
  const hospitalHint = hospitalPrompt === "Locked" || hospitalPrompt === "Step back";
  function activateHospitalAction() {
    if (hospitalPrompt==="Elevator") callElevator();
    else {
      hospitalWalk.current?.interact();
      viewerRef.current?.focus({ preventScroll: true });
    }
  }
  const hydrated = useHydrated();
  const { address, isConnected } = useConnection();
  const { mutateAsync: signMessageAsync } = useSignMessage();
  const connectedWallet = hydrated && isConnected ? address : undefined;
  const mode = hospital ? hospitalMode(connectedWallet) : "holders";
  const locked = mode === "locked";
  const checkBalances = Boolean(connectedWallet) && !locked;
  const ownership = useReadContract({
    address: OG_MAINNET_ADDRESS,
    abi: ogGalleryAbi,
    functionName: "balanceOf",
    args: [connectedWallet ?? zeroAddress],
    chainId: mainnet.id,
    query: {
      enabled: checkBalances,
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
      enabled: checkBalances && hasV2Contract,
      staleTime: 15_000,
      refetchInterval: 15_000,
      retry: 1,
      refetchOnWindowFocus: true,
    },
  });
  const ownershipChecks = [
    { enabled: checkBalances, balance: ownership.data, error: ownership.isError },
    { enabled: checkBalances && hasV2Contract, balance: v2Ownership.data, error: v2Ownership.isError },
  ];
  const ownsLocally = locationAccess(connectedWallet, ownershipChecks.map(check =>
    check.enabled && !check.error ? check.balance : undefined
  ))[permission];
  const checkingOwnership = Boolean(connectedWallet && !ownsLocally && ownershipChecks.some(check => check.enabled && check.balance === undefined && !check.error));
  const verificationError = Boolean(connectedWallet && !ownsLocally && !checkingOwnership && ownershipChecks.some(check => check.enabled && check.error));
  const [serverAccess, setServerAccess] = useState<SessionResult | null>(null);
  const [retrySession, setRetrySession] = useState(0);
  const [authChecking, setAuthChecking] = useState(false);
  const [authError, setAuthError] = useState("");
  const verified = serverAccess?.authenticated === true && isSessionForWallet(serverAccess.address, connectedWallet);
  const canAccess = ownsLocally && verified && serverAccess[permission] === true;
  const requirement = mode === "preview" ? "Verify your wallet to enter the preview." : hospital
    ? hasV2Contract
      ? "The hospital requires at least two Gary Ghosts in one wallet. Any mix of OG and V2 counts."
      : "The hospital requires at least two OG Gary Ghosts in one wallet."
    : hasV2Contract ? "The house requires at least one OG or V2 Gary Ghost." : "The house requires at least one OG Gary Ghost.";
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [night, setNight] = useState(true);
  const [inside, setInside] = useState(false);
  const [thirdPerson, setThirdPerson] = useState(false);
  const [choice, setChoice] = useState<{ wallet: string; id: number }>();
  const hasV2 = hasV2Contract && !v2Ownership.isError && !!v2Ownership.data;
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
  const avatarOptions = tokens.length ? tokens : undefined;
  const [seated, setSeated] = useState(false);
  const [passage, setPassage] = useState<HouseSceneProps["passage"]>(null);
  const entryShade = useRef<HTMLDivElement>(null);
  const [noteText, setNoteText] = useState<string | null>(null);
  const [room, setRoom] = useState<Room>("living");
  const chapters = hospital ? hospitalChapters : houseChapters;
  const [selected, setSelected] = useState<string>(chapters[0].id);
  const [visible, setVisible] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [soundStarting, setSoundStarting] = useState(false);
  const [soundError, setSoundError] = useState("");
  const sectionRef = useRef<HTMLElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<ViewControls | null>(null);
  const walkRef = useRef<WalkControls | null>(null);
  const movement = hospital ? hospitalWalk : walkRef;
  const [volume, setVolume] = useState<GaryStory | "chapel" | null>(null);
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
    // Once the reads settle, check even a zero balance so the server can
    // revoke a sold-out wallet's session without revoking one-ghost holders.
    if (locked || checkingOwnership) {
      setAuthChecking(false);
      return () => controller.abort();
    }
    setAuthChecking(true);
    fetch("/api/auth/session", { cache: "no-store", signal: controller.signal })
      .then(response => response.json() as Promise<SessionResult>)
      .then(result => { if (!controller.signal.aborted) setServerAccess(result); })
      .catch(() => { if (!controller.signal.aborted) setServerAccess({ authenticated: false }); })
      .finally(() => { if (!controller.signal.aborted) setAuthChecking(false); });
    return () => controller.abort();
  }, [connectedWallet, hydrated, locked, checkingOwnership, ownsLocally, retrySession]);

  const onHospitalDenied = useCallback((status: number) => {
    if (status === 401) setServerAccess({ authenticated: false });
    else setServerAccess(previous => ({ ...previous, canAccessHospital: false }));
  }, []);

  const authenticateWallet = useCallback(async () => {
    if (!connectedWallet || !ownsLocally) return;
    const address = connectedWallet;
    setAuthChecking(true);
    setAuthError("");
    try {
      const result = await verifyWallet(address, message => signMessageAsync({ account:address, message }));
      setServerAccess(result);
    } catch {
      setServerAccess({ authenticated: false });
      setAuthError("Wallet verification was not completed. No transaction was sent.");
    } finally {
      setAuthChecking(false);
    }
  }, [connectedWallet, ownsLocally, signMessageAsync]);
  const readShelfBook = useCallback((volume: GaryStory) => {
    walkRef.current?.stop();
    setVolume(volume);
  }, []);
  const readBible = useCallback(() => {
    doorEffectsRef.current?.turnPage();
    setVolume("chapel");
  }, []);
  const caseFile = useRef<HTMLDialogElement>(null);
  const controlsGuide = useRef<HTMLDialogElement>(null);
  const ambienceRef = useRef<ReturnType<typeof createAmbience> | null>(null);
  const doorEffectsRef = useRef<ReturnType<typeof createDoorEffects> | null>(null);
  const audioRequestRef = useRef(0);
  const active = chapters.find(entry => entry.id === selected)!;
  const chapter = story.sections[active.section];
  const sceneVisible = visible && pageVisible && canAccess;
  const sceneActive = started && !unavailable && canAccess;
  useEffect(() => {
    if (sceneVisible && sectionRef.current) return watchTourMenus(sectionRef.current);
  }, [sceneActive, sceneVisible]);
  useEffect(() => () => { doorEffectsRef.current?.dispose(); doorEffectsRef.current = null; }, []);
  const onDoorOpen = useCallback(() => { doorEffectsRef.current?.playDoorPassage(); }, []);
  const onRoomDoorOpen = useCallback(() => { doorEffectsRef.current?.playRoomDoor(); }, []);
  const onRecordsNoise = useCallback(() => { doorEffectsRef.current?.recordsNoise(); }, []);
  const onCabin = useCallback((inside: boolean) => { doorEffectsRef.current?.insideElevator(inside); }, []);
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
    setHospitalView("street");
    setLevel(1);
    setRiding(false);
    setHospitalPrompt("");
    setRoomLabel("");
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
    if (interior && !hospital) setRoom("porch");
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      entryShade.current?.style.removeProperty("--shade");
      setPassage(interior ? "enter" : "exit");
    } else {
      onDoorOpen();
      ambienceRef.current?.setWindEnabled(!interior);
      if (hospital) setHospitalView("hall");
      setInside(interior);
    }
  }

  function visitHospital(destination: HospitalView) {
    setNoteText(null);
    const entering = destination !== "street";
    if (!entering) { setLevel(1); setHospitalPrompt(""); setRoomLabel(""); }
    if (entering !== inside) setReady(false);
    hospitalWalk.current?.stop();
    if (destination !== "street") hospitalWalk.current?.visit(destination);
    ambienceRef.current?.setWindEnabled(!entering);
    setInside(entering);
    setHospitalView(destination);
    centerViewer();
    viewerRef.current?.focus({ preventScroll: true });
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
      const ambience = createAmbience();
      ambienceRef.current = ambience;
      const effects = createDoorEffects(ambience.context, { doorOnly: hospital });
      doorEffectsRef.current = effects;
      ambience.setWindEnabled(!inside && passage !== "exit");
      await Promise.all([ambience.context.resume(), effects.ready]);
      if (audioRequestRef.current !== request || ambienceRef.current !== ambience) return;
      setSoundOn(true);
      setSoundStarting(false);
    } catch {
      if (audioRequestRef.current !== request) return;
      stopSound();
      setSoundError("Could not start the sounds. Tap Animation sound to try again.");
    }
  }

  if (locked) {
    return (
      <section ref={sectionRef} className="tour-experience" id={story.id + "-3d"} aria-label={title}>
        <div className="tour-viewer" style={{ cursor: "default" }}>
          <div className="tour-poster">
            <Image src={story.image!.src} alt="" fill sizes="(min-width: 1200px) 1080px, calc(100vw - 40px)" className="object-cover" />
            <p className="tour-poster-content font-display text-4xl sm:text-5xl" role="status">coming soon</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section ref={sectionRef} className="tour-experience" id={story.id + "-3d"} aria-labelledby="tour-3d-heading">
      <header className="tour-heading">
        <div>
          <p className="eyebrow mb-2">Location {story.number} / A closer look</p>
          <h2 id="tour-3d-heading" className="font-display text-4xl sm:text-5xl">{title}</h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-muted">{hospital
          ? "Enter the lobby from Tyler Street. Take the elevator or follow the stairs at either end of the hall to the fifth-floor ward."
          : "Explore the house from the street, then step inside and follow the stairs down to the basement."}</p>
      </header>

      <div
        ref={viewerRef}
        className="tour-viewer"
        data-night={night}
        data-inside={inside && !unavailable && canAccess}
        role="region"
        aria-label={title + (inside && sceneActive ? " interior in 3D" : " exterior in 3D")}
        aria-describedby="tour-viewer-help"
        tabIndex={sceneActive && ready ? 0 : -1}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) movement.current?.stop(); }}
        onKeyUp={event => {
          const key = walkKey(event.key);
          if (key) movement.current?.release(key);
        }}
        onKeyDown={event => {
          if (!ready || riding || event.ctrlKey || event.altKey || event.metaKey) return;
          if (hospital && noteText && event.key === "Escape") { event.preventDefault(); setNoteText(null); return; }
          if (hospital && inside && event.key === "Escape") { event.preventDefault(); visitHospital("street"); return; }
          if (seated && event.key === "Escape") { event.preventDefault(); walkRef.current?.toggleSeat(); return; }
          if (inside && room === "porch" && event.key === "Escape") { event.preventDefault(); switchView(false); return; }
          if (inside) {
            if (hospital && hospitalPrompt && event.key.toLowerCase()==="e" && !event.repeat) {
              event.preventDefault();
              activateHospitalAction();
              return;
            }
            if (event.key.toLowerCase() === "v" && !seated && !event.repeat) {
              setThirdPerson(value => !value);
              return;
            }
            const key = walkKey(event.key);
            if (key) { event.preventDefault(); movement.current?.press(key); }
            if (event.key === "Home") { event.preventDefault(); if (hospital) visitHospital("hall"); else visit("living"); }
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
            {hospital && connectedWallet ? (
              <HospitalScene wallet={connectedWallet} onDenied={onHospitalDenied} night={night} visible={sceneVisible} controlsRef={controlsRef} onReady={onReady}
                onReadBible={readBible} noteOpen={!!noteText} onReadNote={setNoteText}
                entering={passage === "enter"} entryShade={entryShade} onDoorOpen={onDoorOpen} onRoomDoorOpen={onRoomDoorOpen} onEnter={() => visitHospital("hall")}
                onUnavailable={onUnavailable} thirdPerson={thirdPerson} avatarId={avatarId} avatarOptions={avatarOptions} onStep={onStep}
                view={hospitalView} walkRef={hospitalWalk} onRoomChange={setHospitalView}
                level={level} onLevel={setLevel} onElevator={callElevator} onCabin={onCabin} onRecordsNoise={onRecordsNoise} onPrompt={setHospitalPrompt} onRoomLabel={setRoomLabel} onRiding={setRiding} />
            ) : <HouseScene wallet={connectedWallet ?? ""} night={night} visible={sceneVisible} controlsRef={controlsRef} onReady={onReady} onUnavailable={onUnavailable}
              thirdPerson={thirdPerson} avatarId={avatarId} avatarOptions={avatarOptions}
              passage={passage} entryShade={entryShade} onThreshold={onThreshold} onDoorOpen={onDoorOpen} onStep={onStep} onCoffeeSip={onCoffeeSip}
              inside={inside} walkRef={walkRef} onRoomChange={setRoom} onControllerPrompt={setControllerPrompt} onNearCouch={setNearCouch} onSeatChange={setSeated} onReadNote={setNoteText} onReadBook={readShelfBook} onInspectShoe={setShoe} />}
          </SceneBoundary>
        )}

        {sceneActive && (passage || inside) && (
          <div ref={entryShade} className="tour-entry-shade" data-moving={!!passage} aria-hidden="true" />
        )}
        {sceneActive && passage && <span className="sr-only" role="status">
          {hospital ? "Entering St. Mary’s Mercy Hospital…" : passage === "enter" ? "Entering the front porch…" : "Going outside…"}
        </span>}
        {sceneActive && noteText && (
          <div className="ammons-book-note" role="status" aria-live="polite">
            <button type="button" aria-label="Close note" onClick={() => setNoteText(null)}>×</button>
            <small className="pad-hint">B &middot; Close {noteText === "boo" ? "book" : "note"}</small>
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
            ) : <p className={hospital ? handwriting.className : "font-display"}>{noteText}</p>}
          </div>
        )}

        {!sceneActive && (
          <div className="tour-poster">
            <Image src={story.image!.src} alt={story.image!.alt} fill sizes="(min-width: 1200px) 1080px, calc(100vw - 40px)" className="object-cover" />
            <div className="tour-poster-content">
              <span className="tour-address">{story.address} · Gary, Indiana</span>
              {unavailable ? (
                <>
                  <p className="max-w-sm text-center text-sm" role="status">The 3D view couldn’t open. The full story is still available below.</p>
                  {canAccess && <button type="button" data-pad-default className="tour-enter" onClick={startScene}><LocationIcon hospital={hospital} />Try 3D again</button>}
                </>
              ) : canAccess ? (
                <>
                  <p className="font-display text-3xl sm:text-4xl">Some stories stay with a place.</p>
                  <button type="button" data-pad-default className="tour-enter" onClick={startScene}><LocationIcon hospital={hospital} />Explore in 3D</button>
                </>
              ) : !connectedWallet ? (
                <p className="max-w-sm text-center text-sm" role="status">Connect your wallet to check access. {requirement}</p>
              ) : checkingOwnership ? (
                <p className="max-w-sm text-center text-sm" role="status">
                  Checking {gen2MintConfigured ? "OG and V2 Gary Ghost" : "OG Gary Ghost"} ownership on Ethereum mainnet…
                </p>
              ) : verificationError || (verified && ownsLocally && !canAccess) ? (
                <>
                  <p className="max-w-sm text-center text-sm" role="alert">We couldn’t confirm eligibility. {requirement}</p>
                  <button type="button" className="tour-enter" disabled={ownership.isFetching || v2Ownership.isFetching} onClick={() => {
                    void ownership.refetch();
                    if (hasV2Contract) void v2Ownership.refetch();
                    setRetrySession(value => value + 1);
                  }}>
                    {ownership.isFetching || v2Ownership.isFetching ? "Checking…" : "Retry ownership check"}
                  </button>
                </>
              ) : !ownsLocally ? (
                <p className="max-w-sm text-center text-sm" role="status">This wallet doesn’t qualify yet. {requirement}</p>
              ) : authChecking || serverAccess === null ? (
                <p className="max-w-sm text-center text-sm" role="status">Verifying your wallet session securely</p>
              ) : (
                <>
                  <p className="max-w-sm text-center text-sm" role={authError ? "alert" : "status"}>
                    {authError || "Sign a free message to verify ownership and open the 3D tour. No transaction is sent."}
                  </p>
                  <button type="button" className="tour-enter" onClick={() => void authenticateWallet()} disabled={authChecking}>
                    Verify wallet
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {sceneActive && !passage && (
          <>
            {!ready && <p className="tour-loading" role="status">{inside ? "Stepping inside…" : hospital ? "Opening Tyler Street…" : "Opening Carolina Street…"}</p>}
            {ready && !riding && !noteText && (
              <button className="tour-guide-trigger" type="button" aria-label="Xbox controls" aria-haspopup="dialog"
                title="Xbox controls (Y)" onClick={() => controlsGuide.current?.showModal()}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                  <path d="M7 6h10c3 0 4 4 5 11 0 3-2 3-4 1l-2-2H8l-2 2c-2 2-4 2-4-1C3 10 4 6 7 6Z M6 11h4m-2-2v4m7-1h.2m2-2h.2"/>
                </svg>
                <span aria-hidden="true">Y</span>
              </button>
            )}
            <div className="tour-scene-label" role="status">{hospital ? riding ? "Elevator" : roomLabel || hospitalViews[hospitalView] : inside ? rooms[room].label : "Carolina Street"}<span>{hospital && inside && `Floor ${level} · `}{night ? "After dark" : "Daylight"}</span></div>
            {hospital && inside && hospitalPrompt && !riding && (hospitalHint ? (
              <span className="tour-door controller-action" role="status">{hospitalPrompt}</span>
            ) : (
              <button type="button" className="tour-door" aria-haspopup={(hospitalPrompt==="Elevator" || hospitalPrompt==="Open Bible") ? "dialog" : undefined}
                disabled={!ready} onClick={activateHospitalAction}>
                {hospitalPrompt === "Take key"
                  ? <span className="hospital-open-key hospital-take-key" aria-hidden="true">A</span>
                  : <span className="hospital-open-key" aria-hidden="true">X</span>}
                {hospitalPrompt}
              </button>
            ))}
            {!hospital && inside && controllerPrompt && (
              <span className="tour-door controller-action" role="status">
                {controllerPrompt !== "Stand up" && <><span>A</span>{controllerPrompt}</>}
                {seated && <><span className="controller-back">B</span>Stand up</>}
              </span>
            )}
            {!hospital && inside && !controllerPrompt && room === "living" && (nearCouch || seated) && (
              <button type="button" className="tour-door" disabled={!ready} onClick={() => walkRef.current?.toggleSeat()}>
                {seated ? "Stand up" : "Sit on couch"}
              </button>
            )}
            {seated || riding ? null : inside ? (
              <div className="tour-walk" role="group" aria-label="Walk through the building">
                {(["w", "s"] as const).map(key => (
                  <button key={key} type="button" disabled={!ready} aria-label={key === "w" ? "Walk forward" : "Walk backward"}
                    onPointerDown={event => {
                      if (event.button !== 0) return;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      movement.current?.press(key);
                    }}
                    onLostPointerCapture={() => movement.current?.release(key)}
                    onContextMenu={event => event.preventDefault()}
                    onClick={event => {
                      if (event.detail === 0) { movement.current?.press(key); movement.current?.release(key); }
                    }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d={key === "w" ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7"} />
                    </svg>
                  </button>
                ))}
              </div>
            ) : hospital ? null : (
              <button type="button" className="ammons-case-trigger" aria-label="Case file" aria-haspopup="dialog"
                disabled={!ready} onClick={() => caseFile.current?.showModal()}>
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2 19V5h7l2 2h10v4M2 19l3-8h18l-3 8H2Z" />
                </svg>
                <span>Case file</span>
              </button>
            )}
            {(!inside || (!hospital && !controllerPrompt && room === "porch")) && (
              <button type="button" data-pad-door className="tour-door" disabled={!ready} onClick={() => switchView(!inside)}>
                <span className="hospital-open-key" aria-hidden="true">X</span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M4 21V3h12v18H4Zm4-9h2m6-8 4 1v14l-4 1" />
                </svg>
                {inside ? "Go outside" : hospital ? "Enter hospital" : "Enter house"}
              </button>
            )}
          </>
        )}
      </div>

      {sceneActive && (
        <dialog ref={controlsGuide} className="tour-guide" aria-labelledby="tour-guide-title"
          onKeyDown={event=>event.stopPropagation()} onClose={event=>{event.currentTarget.scrollTop=0;}}>
          <header>
            <h3 id="tour-guide-title">Xbox controls</h3>
            <button type="button" aria-label="Close controls" onClick={()=>controlsGuide.current?.close()}>×</button>
          </header>
          <p>{hospital ? "St. Mary’s Mercy Hospital" : "The Ammons house"}</p>
          <dl>
            <dt>Left stick</dt><dd>Walk · Hold stick in while moving forward to sprint</dd>
            <dt>Right stick</dt><dd>Look around</dd>
            <dt>D-pad</dt><dd>Walk · Navigate menus · Scroll guide</dd>
            <dt>A</dt>
            <dd>
              {hospital ? "Confirm choice or floor · Take key" : "Confirm · Use items · Sit · Drink coffee · Next page"}
              <br /><strong>Double-tap</strong> to jump
            </dd>
            <dt>B</dt><dd>Back · Close{!hospital && " · Stand up"}</dd>
            <dt>X</dt>
            <dd>{hospital
              ? "Enter · Open doors or drawers · Pick up notes · Call elevator"
              : "Enter or leave house · Previous page"}</dd>
            <dt>Y</dt><dd>Open guide</dd>
            <dt>LB / RB</dt><dd>Cycle tour controls</dd>
          </dl>
        </dialog>
      )}
      {sceneActive && hospital && inside && (
        <div className="tour-rooms" role="group" aria-label="Hospital locations">
          {(Object.keys(hospitalViews) as HospitalView[]).map(destination => (
            <button key={destination} type="button" aria-pressed={!roomLabel && hospitalView === destination}
              disabled={!ready || riding} onClick={() => visitHospital(destination)}>{hospitalViews[destination]}</button>
          ))}
        </div>
      )}
      {sceneActive && hospital && inside && (
        <dialog ref={elevator} className="hospital-elevator" aria-labelledby="elevator-title"
          onClose={() => viewerRef.current?.focus({ preventScroll: true })}>
          <header>
            <h3 id="elevator-title">Elevator</h3>
            <button type="button" aria-label="Close elevator" onClick={() => elevator.current?.close()}>×</button>
          </header>
          <small className="pad-hint">D-pad to choose · A to ride · B to close</small>
          {levels.map(number => (
            <button key={number} type="button" disabled={number===level} aria-current={number===level ? "location" : undefined}
              onClick={() => { elevator.current?.close(); hospitalWalk.current?.ride(number); }}>
              <b>{number}</b> {directory[number].hall}
              {number===level && <small>Here</small>}
            </button>
          ))}
        </dialog>
      )}

      {sceneActive && !hospital && inside && (
        <div className="tour-rooms" role="group" aria-label="Go to a room">
          {(["porch", "living", "kitchen", "basement"] as const).map(destination => (
            <button key={destination} type="button" aria-pressed={destination === room} disabled={!ready} onClick={() => visit(destination)}>
              {rooms[destination].label}
            </button>
          ))}
        </div>
      )}
      {sceneActive && (
        <div className="tour-tools" aria-label="3D tour controls" role="group">
          <div className="tour-tool-group">
            <button type="button" className="tour-tool" disabled={hospital && !!passage} aria-pressed={!night} onClick={() => {
              setNight(false);
              if (room === "basement" || noteText === "3:03 AM") setNoteText(null);
            }}>Day</button>
            <button type="button" className="tour-tool" disabled={hospital && !!passage} aria-pressed={night} onClick={() => setNight(true)}>Night</button>
          </div>
          {inside && (
            <button type="button" className="tour-tool" aria-pressed={thirdPerson && !seated}
              disabled={!ready || seated || riding} onClick={() => {
                setThirdPerson(value => !value);
                viewerRef.current?.focus({ preventScroll: true });
              }}>Third person</button>
          )}
          {inside && thirdPerson && hasV2 && !seated && (
            tokens.length ? (
              <select aria-label="Play as your V2 ghost" disabled={riding} className="tour-tool bg-panel" value={avatarId}
                style={{ backgroundColor: "var(--color-panel)" }}
                onChange={event => {
                  if (connectedWallet) setChoice({ wallet: connectedWallet, id: Number(event.target.value) });
                }}>
                {tokens.map(({ tokenId }) => <option key={tokenId} value={tokenId}>Ghost #{tokenId}</option>)}
              </select>
            ) : wardrobe.isFetching ? <span role="status" className="text-xs">Finding your ghosts…</span>
              : <button type="button" className="tour-tool" onClick={() => void wardrobe.refetch()}>Retry loading ghosts</button>
          )}
          {!inside && <div className="tour-tool-group">
            <button type="button" className="tour-tool tour-tool-square" aria-label="Zoom out" disabled={!ready} onClick={() => controlsRef.current?.zoom(1.19)}>−</button>
            <button type="button" className="tour-tool tour-tool-square" aria-label="Zoom in" disabled={!ready} onClick={() => controlsRef.current?.zoom(0.84)}>+</button>
            <button type="button" className="tour-tool" disabled={!ready} onClick={() => controlsRef.current?.reset()}>Reset view</button>
          </div>}
          <button type="button" className="tour-tool" aria-pressed={soundOn} disabled={!ready || soundStarting} onClick={() => void toggleSound()}>{soundStarting ? "Loading sound..." : soundOn ? "Animation sound on" : "Animation sound off"}</button>
          <button type="button" className="tour-tool ml-auto" onClick={exitScene}>View photo</button>
        </div>
      )}
      <p id="tour-viewer-help" className="tour-caption">
        {sceneActive && (seated
          ? "Drag to look around. Select Stand up or press B or Escape to return to your spot. "
          : inside
          ? (thirdPerson ? "Drag to orbit your ghost. " : "Drag to look around. ") +
            "Walk with the left stick or D-pad. Press and hold the left stick (L3) while moving forward to sprint. Look with the right stick. You can also use the on-screen arrows, WASD or arrow keys. Press V to switch views. "
          : "Drag to turn. Pinch or use + / − to zoom. Arrow keys turn the building when the view is focused. ")}
        {sceneActive && "Press X for doors and the elevator. "}
        {sceneActive && inside && !hospital && "Press A to interact with objects. "}
        {sceneActive && "Use LB and RB to highlight controls, A to select and B to go back. Use the D-pad in menus. In bookshelf books, A turns forward and X turns back. "}
        {sceneActive && inside && hospital && `Walk up to a door with a lit sign and press X, press E or select Open. Select ${hospitalViews.hall} to return to the elevator. `}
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
      {sceneActive && !hospital && !inside && (
        <dialog ref={caseFile} className="ammons-case" aria-labelledby="ammons-case-title">
          <header>
            <div>
              <span>Gary, Indiana / 2011?2012</span>
              <h3 id="ammons-case-title">3860 Carolina Street</h3>
            </div>
            <button type="button" aria-label="Close case file" onClick={() => caseFile.current?.close()}>Close</button>
          </header>
          <div role="group" aria-label="Case file chapters">
            {chapters.map(entry => (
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

      <div className="tour-story-navigation" role="group" aria-label="Story chapters">
        {chapters.map(entry => (
          <button key={entry.id} type="button" className="tour-chapter-button" aria-pressed={selected === entry.id} aria-controls="tour-story-chapter" onClick={() => setSelected(entry.id)}>
            <span>{entry.number}</span>{entry.label}
          </button>
        ))}
      </div>
      <div className="tour-story-chapter" id="tour-story-chapter" aria-live="polite" aria-atomic="true">
        <p className="eyebrow mb-2">Chapter {active.number}</p>
        <h3 className="font-display text-3xl">{chapter.heading}</h3>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-bone/80">{chapter.paragraphs[0]}</p>
      </div>
      <button type="button" className="tour-read-story" aria-haspopup="dialog" aria-controls="gary-story-dialog" onClick={event => onReadStory(event.currentTarget)}>Read the complete story <span aria-hidden="true">↗</span></button>
    </section>
  );
}
