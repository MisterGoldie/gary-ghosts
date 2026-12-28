"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { PerspectiveCamera, TextureLoader } from "three";
import { createInteriorGesture } from "@/lib/exploration/gesture";
import { advance, look, type MovementControls } from "@/lib/exploration/movement";
import type { ViewControls } from "@/lib/exploration/view";
import type { HospitalPlans } from "@/lib/st-marys/plan";
import { createHospitalEntry, streetTarget } from "@/lib/st-marys/entry";
import { createHospitalGhost } from "@/lib/st-marys/roaming";
import { hospitalArrivals, hospitalRoom, hospitalStreetView, type HospitalRoom, type HospitalView } from "@/lib/st-marys/layout";
import { structure, type HospitalModel } from "@/lib/st-marys/structure";
import { createStreetTraffic } from "@/lib/st-marys/traffic";
import { ExteriorOrbit } from "./ExteriorOrbit";
import { DoorwayShot } from "./DoorwayShot";
import { RendererLifecycle } from "./RendererLifecycle";
import { useWalking } from "./useWalking";
import { usePlayer } from "./usePlayer";

type Props = {
  view: HospitalView;
  visible: boolean;
  night: boolean;
  thirdPerson: boolean;
  avatarId?: number;
  controlsRef: MutableRefObject<ViewControls | null>;
  walkRef: MutableRefObject<MovementControls<HospitalRoom> | null>;
  onRoomChange: (room: HospitalRoom) => void;
  entering: boolean;
  entryShade: MutableRefObject<HTMLDivElement | null>;
  onDoorOpen: () => void;
  onEnter: () => void;
  onStep: () => void;
  onReady: () => void;
  onUnavailable: () => void;
};

type LoadedProps = Props & { plans: HospitalPlans };

function Street({ night, visible, controlsRef, onReady, plans, entering, entryShade, onDoorOpen, onEnter }: LoadedProps) {
  const [model, setModel] = useState<HospitalModel | null>(null);
  const traffic = useRef<ReturnType<typeof createStreetTraffic> | null>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const building = structure(plans.street, night);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const cars = createStreetTraffic(night);
    building.group.add(cars.group);
    setModel(building);
    function syncMotion() {
      cars.group.visible = !reduced.matches;
      traffic.current = reduced.matches ? null : cars;
      invalidate();
    }
    syncMotion();
    reduced.addEventListener("change", syncMotion);
    return () => {
      reduced.removeEventListener("change", syncMotion);
      traffic.current = null;
      cars.dispose();
      building.dispose();
    };
  }, [plans, night, invalidate]);
  useEffect(() => { if (visible) invalidate(); }, [visible, invalidate]);
  useFrame((_, delta) => {
    if (!visible || !traffic.current) return;
    traffic.current.update(Math.min(delta,.1));
    invalidate();
  });
  useEffect(() => { if (model && !entering) onReady(); }, [model, entering, onReady]);
  const sky = night ? "#172235" : "#d2cbb9";
  return <>
    <color attach="background" args={[sky]} />
    <fog attach="fog" args={[sky, 65, 220]} />
    <hemisphereLight args={[night ? "#b8ccf9" : "#fff5dc", "#938373", night ? 1.25 : 2]} />
    <directionalLight position={[-28, 36, 25]} color={night ? "#b7d5ff" : "#ffe0ae"}
      intensity={night ? 1.95 : 3} castShadow shadow-mapSize={[1024,1024]}
      shadow-camera-left={-45} shadow-camera-right={45} shadow-camera-bottom={-38}
      shadow-camera-top={38} shadow-camera-far={110} shadow-normalBias={.08} />
    {night && <pointLight position={[0,3,10]} color="#ffc471" intensity={36} distance={12} />}
    {entering && <pointLight position={[0,3.35,4]} color="#fff0cd" intensity={16} distance={7} />}
    {model && <primitive object={model.group} dispose={null} />}
    {entering && model ? (
      <DoorwayShot doors={model.doors} createEntry={createHospitalEntry} visible={visible}
        entryShade={entryShade} onDoorOpen={onDoorOpen} onComplete={onEnter} />
    ) : (
      <ExteriorOrbit controlsRef={controlsRef} visible={visible} start={hospitalStreetView}
        target={streetTarget} near={35} far={190} />
    )}
  </>;
}

function FifthFloor({ night, view, walkRef, onReady, thirdPerson, avatarId, visible, onRoomChange, onStep, plans }: LoadedProps) {
  const { camera, gl, scene } = useThree();
  const [model, setModel] = useState<HospitalModel | null>(null);
  const { player, follow } = usePlayer(model?.group ?? null, thirdPerson, avatarId);
  const spirit = useRef<ReturnType<typeof createHospitalGhost> | null>(null);
  const pose = useRef({ ...hospitalArrivals[view === "street" ? "hall" : view] });
  const walking = useWalking(pose, model?.obstacles, advance, onStep);
  const reduced = useRef(false);

  // Widen the view even where corridor walls limit the follow distance.
  useLayoutEffect(() => {
    if (!thirdPerson || !(camera instanceof PerspectiveCamera)) return;
    const previousFov = camera.fov;
    camera.fov = 55;
    camera.updateProjectionMatrix();
    return () => {
      camera.fov = previousFov;
      camera.updateProjectionMatrix();
    };
  }, [camera, thirdPerson]);

  useLayoutEffect(() => {
    const floor = structure(plans.floor);
    setModel(floor);
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let disposed = false;
    const texture = new TextureLoader().load("/ghost-items/hooded-ghost.webp?v=2", art => {
      if (disposed) return;
      spirit.current = createHospitalGhost(art);
      scene.add(spirit.current.group);
    });
    return () => {
      disposed = true;
      spirit.current?.group.removeFromParent();
      spirit.current?.dispose();
      spirit.current = null;
      texture.dispose();
      floor.dispose();
    };
  }, [scene, plans]);

  useEffect(() => {
    if (!model || !visible) return;
    const canvas = gl.domElement;
    const gesture = createInteriorGesture(() => null,
      (dx,dy) => look(pose.current, dx, dy, canvas.clientHeight), () => {});
    function down(event: PointerEvent) {
      if (!gesture.start(event)) return;
      canvas.closest<HTMLElement>('[role="region"]')?.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
    }
    function stop() { walking.stop(); gesture.cancel(); }
    walkRef.current = {
      stop,
      press: walking.press,
      release: walking.release,
      visit(room) {
        stop();
        pose.current = { ...hospitalArrivals[room] };
        walking.reset();
        player.current?.reset();
        follow.current?.reset();
      },
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", gesture.move);
    canvas.addEventListener("pointerup", gesture.end);
    canvas.addEventListener("pointercancel", gesture.cancel);
    canvas.addEventListener("lostpointercapture", gesture.cancel);
    window.addEventListener("blur", stop);
    onReady();
    return () => {
      walkRef.current = null;
      stop();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", gesture.move);
      canvas.removeEventListener("pointerup", gesture.end);
      canvas.removeEventListener("pointercancel", gesture.cancel);
      canvas.removeEventListener("lostpointercapture", gesture.cancel);
      window.removeEventListener("blur", stop);
    };
  }, [gl, model, walkRef, follow, player, walking, onReady, visible]);

  useFrame((_, delta) => {
    if (!model || !visible) return;
    const dt = Math.min(delta, .07);
    const p = pose.current;
    walking.update(dt);
    const room = hospitalRoom(p);
    if (room !== view) onRoomChange(room);
    if (player.current && follow.current) {
      const opacity = follow.current.place(camera,p,dt,reduced.current);
      player.current.update(p,performance.now()/1000,dt,reduced.current,opacity);
    } else {
      camera.position.set(p.x,1.51,p.z);
      camera.rotation.set(p.pitch,-p.yaw,0,"YXZ");
    }
    spirit.current?.update(dt,camera.position,reduced.current);
  });
  const haze = night ? "#192627" : "#989782";
  return <>
    <color attach="background" args={[haze]} />
    <fog attach="fog" args={[haze, night ? 4 : 9, night ? 25 : 38]} />
    <hemisphereLight args={[night ? "#bfd6dc" : "#fff9dc","#969684",night ? .85 : 1.65]} />
    <directionalLight position={[3,6,2]} intensity={night ? .45 : 1.1} />
    {[-8,0,8].map(z => <pointLight key={z} position={[0,3,z]} intensity={z === -8 ? 4 : 10} color="#dcffec" distance={7} />)}
    <pointLight position={[-6,2.9,1]} color="#afdeff" intensity={12} distance={7} />
    <pointLight position={[6,2.9,-1]} color="#ffdda5" intensity={12} distance={7} />
    {model && <primitive object={model.group} dispose={null} />}
  </>;
}

const camera = { fov: 48, near: .05, far: 320 };
export default function HospitalScene(props: Props & {
  wallet: string;
  onDenied: (status: number) => void;
}) {
  const { wallet, onDenied, onUnavailable } = props;
  const [plans, setPlans] = useState<HospitalPlans | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch("/api/explore/st-marys", {
      signal, cache: "no-store", headers: { "X-Wallet-Address": wallet },
    }).then(async response => {
      if (signal.aborted) return;
      if (response.status === 401 || response.status === 403) return onDenied(response.status);
      if (!response.ok) return onUnavailable();
      const data: HospitalPlans = await response.json();
      if (!signal.aborted) setPlans(data);
    }).catch(() => { if (!signal.aborted) onUnavailable(); });
    return () => controller.abort();
  }, [wallet, onDenied, onUnavailable]);

  if (!plans) return null;
  const street = props.view === "street";
  return <Canvas shadows={street} dpr={[1,1.5]} camera={camera} aria-hidden="true"
    frameloop={!props.visible ? "never" : street ? "demand" : "always"}>
    <RendererLifecycle onUnavailable={props.onUnavailable} />
    {street ? <Street {...props} plans={plans} /> : <FifthFloor {...props} plans={plans} />}
  </Canvas>;
}
