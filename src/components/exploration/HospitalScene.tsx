"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { WindowLightEffects } from "./WindowLightEffects";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { AdditiveBlending, Box3, DirectionalLight, InstancedMesh, Matrix4, Object3D, PerspectiveCamera, Raycaster, TextureLoader, Vector2, Vector3 } from "three";
import { corridorFixtures, wingFixture } from "@/lib/st-marys/layout";
import { createHallwayPower } from "@/lib/st-marys/hallway-power";
import { Color, type Group, type SpotLight } from "three";
import { createInteriorGesture } from "@/lib/exploration/gesture";
import { look, readController, type MovementControls, type WalkPose } from "@/lib/exploration/movement";
import type { ViewControls } from "@/lib/exploration/view";
import { chapel, type HospitalPlans } from "@/lib/st-marys/plan";
import { createHospitalEntry, streetTarget } from "@/lib/st-marys/entry";
import { createHospitalGhost } from "@/lib/st-marys/roaming";
import { tornPaperMask } from "@/lib/ammons-interior-textures";
import { drawerAction, interactDrawer, advanceHospital, beginRoomEntry, buildHospital, cancelRoomEntry, createRide, hospitalAction, nearbyBible, nearbyDoor, nearElevator, roomAt, updateRoomDoors, type Building } from "@/lib/st-marys/building";
import { elevation, elevatorZ, hospitalArrivals, hospitalInteriorLighting, hospitalRoom, hospitalStreetView, levelAt, type Level, type HospitalRoom, type HospitalView } from "@/lib/st-marys/layout";
import { softRadialTexture, structure, type HospitalModel } from "@/lib/st-marys/structure";
import { createStreetTraffic } from "@/lib/st-marys/traffic";
import { ExteriorOrbit } from "./ExteriorOrbit";
import { DoorwayShot } from "./DoorwayShot";
import { FifthFloor } from "./FifthFloor";
import { RendererLifecycle } from "./RendererLifecycle";
import { useWalking } from "./useWalking";
import { usePlayer } from "./usePlayer";
import { buildingLayer, trackCeilingShadows } from "@/lib/exploration/ceiling-shadows";

export type HospitalControls = MovementControls<HospitalRoom> & {
  ride: (floor: Level) => void;
  interact: () => void;
};

type Props = {
  view: HospitalView;
  visible: boolean;
  night: boolean;
  thirdPerson: boolean;
  avatarId?: number;
  avatarOptions?: readonly { tokenId: number }[];
  controlsRef: MutableRefObject<ViewControls | null>;
  walkRef: MutableRefObject<HospitalControls | null>;
  level: Level;
  onLevel: (level: Level) => void;
  onElevator: () => void;
  onCabin: (inside: boolean) => void;
  onRecordsNoise: () => void;
  onPrompt: (prompt: string) => void;
  onReadBible: () => void;
  noteOpen: boolean;
  onReadNote: (text: string | null) => void;
  onRoomLabel: (label: string) => void;
  onRiding: (riding: boolean) => void;
  onRoomChange: (room: HospitalRoom) => void;
  entering: boolean;
  entryShade: MutableRefObject<HTMLDivElement | null>;
  onDoorOpen: () => void;
  onRoomDoorOpen: () => void;
  onEnter: () => void;
  onStep: () => void;
  onReady: () => void;
  onUnavailable: () => void;
};

type LoadedProps = Props & { plans: HospitalPlans };

function Street({ night, visible, controlsRef, onReady, plans, entering, entryShade, onDoorOpen, onEnter }: LoadedProps) {
  const [model, setModel] = useState<HospitalModel | null>(null);
  const [traffic, setTraffic] = useState<ReturnType<typeof createStreetTraffic> | null>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const building = structure(plans.street, night);
    setModel(building);
    return () => building.dispose();
  }, [plans, night]);
  // Keep traffic independent of the exterior, which rebuilds its windows at night.
  useLayoutEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const cars = createStreetTraffic();
    setTraffic(cars);
    function syncMotion() {
      cars.group.visible = !reduced.matches;
      invalidate();
    }
    syncMotion();
    reduced.addEventListener("change", syncMotion);
    return () => {
      reduced.removeEventListener("change", syncMotion);
      cars.dispose();
    };
  }, [invalidate]);
  useLayoutEffect(() => {
    traffic?.setNight(night);
    invalidate();
  }, [traffic, night, invalidate]);
  useEffect(() => { if (visible) invalidate(); }, [visible, invalidate]);
  useFrame((_, delta) => {
    if (!visible || !traffic?.group.visible) return;
    traffic.update(Math.min(delta,.1));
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
    {traffic && <primitive object={traffic.group} dispose={null} />}
    {entering && model ? (
      <DoorwayShot doors={model.doors} createEntry={createHospitalEntry} visible={visible}
        entryShade={entryShade} onDoorOpen={onDoorOpen} onComplete={onEnter} />
    ) : (
      <ExteriorOrbit controlsRef={controlsRef} visible={visible} start={hospitalStreetView}
        target={streetTarget} near={35} far={190} />
    )}
  </>;
}

function Interior({ night, view, walkRef, onReady, thirdPerson, avatarId, avatarOptions, visible, onRoomChange, onStep, plans, openedRooms,
  level, onLevel, onElevator, onPrompt, onRoomLabel, onRiding, onRoomDoorOpen, onCabin, onRecordsNoise, noteOpen, onReadNote, onReadBible }: LoadedProps & {openedRooms: Set<number>}) {
  const { camera, gl, scene } = useThree();
  const shadowLight = useRef<DirectionalLight | null>(null);
  const fixtures = useRef<Group>(null);
  const shadows = useRef<ReturnType<typeof trackCeilingShadows> | null>(null);
  const [model, setModel] = useState<Building | null>(null);
  const { player, follow } = usePlayer(model?.group ?? null, thirdPerson, avatarId, avatarOptions, true);
  const spirit = useRef<ReturnType<typeof createHospitalGhost> | null>(null);
  const eye = useRef(new Vector3());
  const pose = useRef<WalkPose>({ ...hospitalArrivals.hall, floor: 0 });
  const riding = useRef<{ shot: ReturnType<typeof createRide>; time: number } | null>(null);
  useEffect(() => () => onCabin(false), [onCabin, visible]);
  const nearby = useRef("");
  const selectDoor = useRef<((pressed?: boolean) => void) | null>(null);
  const label = useRef("");
  const walking = useWalking(pose, model?.obstacles, advanceHospital, onStep, player, maxWalkStep);
  const reduced = useRef(false);

  useLayoutEffect(() => {
    if (!fixtures.current || !thirdPerson || !model) return;
    const tracker = trackCeilingShadows(fixtures.current, isTouchDevice());
    scene.add(tracker.projector);
    shadows.current = tracker;
    return () => { tracker.dispose(); shadows.current = null; };
  }, [model, thirdPerson, scene]);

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
    const light = shadowLight.current;
    if (!light) return;
    light.target.position.set(0, elevation(level), 0);
    light.target.updateMatrixWorld();
    light.shadow.camera.layers.set(buildingLayer);
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
  }, [level, model]);

  useLayoutEffect(() => {
    const building = buildHospital(plans.floor,openedRooms);
    let disposed = false;
    const poster = new TextureLoader().load("/poster2.webp", art => {
      if (!disposed) building.floors[0].addPoster(art,tornPaperMask());
    });
    setModel(building);
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => { reduced.current = motionPreference.matches; };
    syncMotion();
    motionPreference.addEventListener("change",syncMotion);
    const texture = new TextureLoader().load("/ghost-items/hooded-ghost.webp?v=2", art => {
      if (disposed) return;
      spirit.current = createHospitalGhost(art);
      building.floors[4].group.add(spirit.current.group);
    });
    return () => {
      disposed = true;
      motionPreference.removeEventListener("change",syncMotion);
      spirit.current?.group.removeFromParent();
      spirit.current?.dispose();
      spirit.current = null;
      poster.dispose();
      texture.dispose();
      building.dispose();
    };
  }, [plans,openedRooms]);

  useEffect(() => {
    if (model && !noteOpen) model.activeNote?.reset();
  }, [model,noteOpen]);

  useEffect(() => {
    if (!model || !visible) return;
    const canvas = gl.domElement;
    const ray = new Raycaster();
    const pointer = new Vector2();
    const gesture = createInteriorGesture((x,y,touch) => {
      const p = pose.current;
      const rect = canvas.getBoundingClientRect();
      pointer.set(2*(x-rect.left)/rect.width-1, 1-2*(y-rect.top)/rect.height);
      ray.setFromCamera(pointer,camera);
      const bible = nearbyBible(model,p);
      if (bible) {
        const box = new Box3().setFromCenterAndSize(bible,new Vector3(.07,.28,.18));
        return ray.ray.intersectsBox(box.expandByScalar(touch ? .1 : .035)) ? "bible" : null;
      }
      const note = model.nearbyNote(p);
      if (note) {
        const box = new Box3().setFromObject(note.mesh).expandByScalar(touch ? .12 : .045);
        return ray.ray.intersectsBox(box) ? "note" : null;
      }
      if (Math.abs(p.x)>=2) {
        const drawer = roomAt(model,p)?.drawer;
        if (!drawer || !drawerAction(model,p)) return null;
        const center = drawer.group.localToWorld(new Vector3(0,.76,-.08));
        const box = new Box3().setFromCenterAndSize(center,new Vector3(drawer.width,.3,.44));
        return ray.ray.intersectsBox(box.expandByScalar(touch ? .13 : .04)) ? "drawer" : null;
      }
      const { origin, direction } = ray.ray;
      const side = Math.sign(direction.x);
      if (!side) return null;
      const t = (side*2-origin.x)/direction.x;
      const height = origin.y+t*direction.y-(p.floor ?? 0);
      if (t<=0 || height<=0 || height>3.1) return null;
      const z = origin.z+t*direction.z;
      if (side===1 && nearElevator(p) && Math.abs(z-elevatorZ)<(touch?1.72:1.48)) return "elevator";
      const door = nearbyDoor(model,p);
      return door && door.side===side && Math.abs(z-door.z)<(touch?1.15:.95) ? door : null;
    }, (dx,dy) => look(pose.current, dx, dy, canvas.clientHeight), target => {
      if (target==="elevator") onElevator();
      else if (target) interact();
    });
    function down(event: PointerEvent) {
      if (riding.current || model?.entry || model?.activeNote || !gesture.start(event)) return;
      canvas.closest<HTMLElement>('[role="region"]')?.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
    }
    function stop() { walking.stop(); gesture.cancel(); }
    const interact = () => {
      if (riding.current || model.entry || model.handling || model.activeNote) return;
      const p = pose.current;
      if (model.nearbyNote(p)?.take(p)) { stop(); return; }
      if (nearbyBible(model,p)) { stop(); onReadBible(); return; }
      const handForDrawer=model.key.status==="carried" ? player.current?.otherHand : player.current?.carryHand;
      if (interactDrawer(model,p,handForDrawer?.side)) {
        if (model.handling) stop();
        return;
      }
      const unlocking = model.key.status==="carried" && nearbyDoor(model,p)?.number===chapel;
      const hand = unlocking ? player.current?.carryHand.side : player.current?.preferredHand;
      if (beginRoomEntry(model,p,hand)) stop();
    };
    selectDoor.current = pressed => {
      const p = pose.current;
      const target = nearbyBible(model,p) ? "bible" : model.nearbyNote(p) ? "note" :
        drawerAction(model,p)==="Open drawer" ? "drawer" :
        nearbyDoor(model,p) ?? (nearElevator(p) ? "elevator" : null);
      gesture.select(target, pressed);
    };
    walkRef.current = {
      stop,
      press(key) { if (!riding.current && !model.entry && !model.activeNote && !model.handling) walking.press(key); },
      release: walking.release,
      interact,
      ride(to) {
        const from = levelAt(pose.current.floor ?? 0);
        if (riding.current || model.entry || !nearElevator(pose.current) || from===to) return;
        stop();
        const shot = createRide(model, camera, from, to);
        riding.current = { shot, time: reduced.current ? shot.duration : 0 };
        onRiding(true);
      },
      visit(room) {
        if (riding.current) return;
        stop();
        model.activeNote?.reset();
        model.key.finishAction();
        model.pull?.finish();
        model.pull=null;
        onReadNote(null);
        cancelRoomEntry(model);
        pose.current = { ...hospitalArrivals[room], floor: elevation(levelAt(pose.current.floor ?? 0)) };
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
      selectDoor.current = null;
      stop();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", gesture.move);
      canvas.removeEventListener("pointerup", gesture.end);
      canvas.removeEventListener("pointercancel", gesture.cancel);
      canvas.removeEventListener("lostpointercapture", gesture.cancel);
      window.removeEventListener("blur", stop);
    };
  }, [gl, camera, model, walkRef, follow, player, walking, onReady, visible, onElevator, onRiding, onReadNote, onReadBible]);

  useFrame((_, delta) => {
    if (!model || !visible) return;
    const dt = Math.min(delta, .07);
    const ride = riding.current;
    const pad = ride || model.entry || model.activeNote || model.handling ? undefined : readController(true);
    selectDoor.current?.(pad?.menu ? undefined : pad?.open);
    const now = performance.now();
    if (ride || model.entry || model.activeNote || model.handling || pad?.open) walking.jump.reset();
    else if (walking.jump.poll(pad?.menu ? undefined : pad?.select, now)) {
      if (model.key.prompt(pose.current)==="Take key") walkRef.current?.interact();
    }
    const jump = walking.jump.arc(now);
    if (ride) {
      if (model.key.status === "carried") model.key.mesh.visible = false;
      ride.time = Math.min(ride.time+dt, ride.shot.duration);
      const current = ride.shot.pose(ride.time);
      // The sliding doors sit at x=2 on every floor.
      onCabin(camera.position.x > 2 && ride.time < ride.shot.duration);
      model.show(current);
      if (level!==current) onLevel(current);
      if (player.current) player.current.group.visible = false;
      if (ride.time < ride.shot.duration) return;
      pose.current = ride.shot.exit;
      riding.current = null;
      walking.reset();
      follow.current?.reset();
      player.current?.reset();
      if (player.current) player.current.group.visible = true;
      onRiding(false);
    }
    const p = pose.current;
    // Collision checking already subdivides travel into steps of at most 8 cm.
    // Retain elapsed movement on slow frames without fast-forwarding cutscenes.
    const walkDt = Math.min(delta, maxWalkStep);
    if (!model.entry && !model.activeNote && !model.handling) walking.update(walkDt);
    const current = levelAt(p.floor ?? 0);
    model.show(current,p.floor);
    if (current!==level) onLevel(current);
    if (updateRoomDoors(model,p,dt,reduced.current)) onRoomDoorOpen();
    const inside = roomAt(model,p);
    const prompt = hospitalAction(model,p);
    if (prompt!==nearby.current) { nearby.current = prompt; onPrompt(prompt); }
    const title = model.key.collecting ? "Chapel key · 509" : inside ? inside.number+" · "+inside.name : "";
    if (title!==label.current) { label.current = title; onRoomLabel(title); }
    const room = inside ? "hall" : hospitalRoom(p);
    if (room !== view) onRoomChange(room);
    if (player.current && follow.current) {
      const hand=model.key.status==="carried" ? player.current.otherHand : player.current.carryHand;
      const pickup=model.handReach ?? (!reduced.current ? model.activeNote?.approach(p,hand.side,dt) : undefined);
      const viewPose = model.entry ? {...p,yaw:p.yaw+model.entry.cameraOffset} :
        pickup ? {...p,yaw:p.yaw+pickup.side*.52*pickup.weight} : p;
      const opacity = follow.current.place(camera,viewPose,dt,reduced.current);
      const landed = player.current.update(p,now/1000,walkDt,reduced.current,opacity,undefined,model.entry?.reach ?? pickup,jump,model.obstacles[current-1]);
      shadows.current?.update(player.current.group,walkDt);
      if (landed) onStep();
    } else {
      camera.position.set(p.x,1.51+(p.floor ?? 0)+(reduced.current ? 0 : .32*jump),p.z);
      const reach = model.entry?.reach;
      const weight = reach?.weight ?? 0;
      const unlocking = reach?.twist !== undefined;
      camera.rotation.set(p.pitch-(unlocking ? .94 : .56)*weight,
        -p.yaw+(reach?.side ?? 0)*(unlocking ? .72 : .52)*weight,0,"YXZ");
    }
    model.key.update(dt,reduced.current,player.current,camera,model.entry?.reach);
    const note = model.activeNote;
    if (note?.update(dt,reduced.current,camera,player.current,model.key.status==="carried")) onReadNote(note.text);
    if (current===5) {
      eye.current.copy(camera.position).y -= elevation(5);
      spirit.current?.update(dt,eye.current,reduced.current);
    }
  });
  const haze = night ? "#192627" : "#989782";
  const lighting = hospitalInteriorLighting(night);
  return <>
    <color attach="background" args={[haze]} />
    <fog attach="fog" args={[haze, night ? 4 : 9, night ? 25 : 38]} />
    <hemisphereLight args={[lighting.hemisphere.sky,lighting.hemisphere.ground,lighting.hemisphere.intensity]} />
    <directionalLight ref={shadowLight} name="Hospital interior key shadow" position={[3,elevation(level)+6,2]}
      color={lighting.key.color} intensity={lighting.key.intensity} castShadow shadow-mapSize={[512,512]}
      shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={14} shadow-camera-bottom={-14}
      shadow-camera-near={.1} shadow-camera-far={22} shadow-normalBias={.04} shadow-bias={-.0002} />
    <group ref={fixtures} position-y={elevation(level)}>
    <WindowLightEffects interior="hospital" active={visible && !!model} reduced={reduced} night={night}/>
    <FifthFloor active={level===5 && visible && !!model} reduced={reduced} noise={onRecordsNoise}/>
    <CeilingGlow night={night} model={model} level={level} active={visible} reduced={reduced} />
    {wingFixture.offsets.map(z => <group key={z}>
      <Downlight position={[-wingFixture.x,wingFixture.y,z]} {...lighting.coolWing} distance={6} angle={.77} />
      <Downlight position={[wingFixture.x,wingFixture.y,z]} {...lighting.warmWing} distance={6} angle={.77} />
    </group>)}
    <Downlight position={[3.55,2.54,elevatorZ]} {...lighting.elevator} distance={4} />
    {/* Just in front of the call button so the panel catches the amber spill. */}
    <pointLight name="Elevator call light" position={[1.65,1.23,elevatorZ+1.32]}
      color="#ffb638" intensity={night ? .85 : .6} decay={1} distance={.72} />
    {/* Changing the light count forces new shader variants at the landing. */}
    {Array.from({length: model ? Math.max(...model.floors.map(f=>f.rooms.length)) : 0}, (_,i) => {
      const room = model!.floors[level-1].rooms[i];
      const source: [number, number, number] = !room ? [0,0,0] : room.number === chapel
        ? [-5.95,2.43,room.z+1.62] : [room.side*5.6,3.21,room.z];
      return <Downlight key={`room-${i}`} position={source}
        color={room?.number===chapel ? lighting.rooms.chapel : lighting.rooms.general}
        intensity={room ? lighting.rooms.intensity : 0} distance={5} />;
    })}
    <pointLight position={level===5 ? [-10.18,2.22,8.6] : [-7.2,2.34,0]}
      color={level===5 ? lighting.fifthFloor.color : lighting.surgery.color}
      intensity={level===5 ? lighting.fifthFloor.intensity : level===3 ? lighting.surgery.intensity : 0}
      distance={level===5 ? 5 : 6} />
    </group>
    {model && <primitive object={model.group} dispose={null} />}
  </>;
}

function CeilingGlow({night,model,level,active,reduced}: {
  night:boolean; model:Building|null; level:Level; active:boolean; reduced:MutableRefObject<boolean>;
}) {
  const glow = useRef<InstancedMesh>(null);
  const beams=useRef<(SpotLight|null)[]>([]);
  const circuits=useMemo(()=>model?.floors.map(()=>createHallwayPower()),[model]);
  const {corridor}=hospitalInteriorLighting(night);
  const tint=useMemo(()=>new Color(),[]);
  const previous=useRef<number[]>([]);
  useLayoutEffect(()=>{ previous.current=[]; },[level,model]);
  useFrame((_,dt)=>{
    const circuit=circuits?.[level-1], mesh=glow.current;
    if (!active || !model || !circuit || !mesh) return;
    circuit.update(dt,reduced.current);
    let changed=false, slot=0;
    corridorFixtures.forEach(({dim},i)=>{
      const value=circuit.power[i], beam=beams.current[i];
      if (beam) beam.intensity=value*(dim ? corridor.dim : corridor.center);
      if (previous.current[i]!==value) {
        previous.current[i]=value;
        changed=true;
        if (!dim) mesh.setColorAt(slot,tint.setScalar(value));
      }
      if (!dim) slot++;
    });
    if (changed) {
      mesh.instanceColor!.needsUpdate=true;
      model.floors[level-1].setHallwayPower(circuit.power);
    }
  });
  const map = useMemo(() => softRadialTexture(true), []);
  useEffect(() => () => map.dispose(), [map]);
  useLayoutEffect(() => {
    const mesh = glow.current!;
    let index = 0;
    // Face down just below the tubes. Depth testing keeps the glow behind walls.
    function halo(x:number,y:number,z:number,width:number,length:number) {
      mesh.setMatrixAt(index++, new Matrix4().makeScale(width,length,1)
        .premultiply(new Matrix4().makeRotationX(Math.PI/2)).setPosition(x,y-.035,z));
    }
    for (const {y,z,dim} of corridorFixtures) if (!dim) halo(0,y,z,2.1,3.8);
    for (const z of wingFixture.offsets) for (const side of [-1,1])
      halo(side*wingFixture.x,wingFixture.y,z,4.2,1.9);
    mesh.count = index;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  return <>
    {corridorFixtures.map(({z,y,dim},i) => <Downlight key={z} position={[0,y,z]}
      beamRef={beam=>{beams.current[i]=beam;}}
      intensity={dim ? corridor.dim : corridor.center}
      color={corridor.color} distance={6} angle={.94} />)}
    <instancedMesh ref={glow} args={[undefined,undefined,corridorFixtures.length+2*wingFixture.offsets.length]}>
    <planeGeometry />
    <meshBasicMaterial map={map} color="#fff3ce" transparent opacity={night ? .55 : .34}
      blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  </>;
}

function Downlight({position, angle = 1.08, beamRef, ...light}: {
  beamRef?: (beam: SpotLight|null)=>void;
  position: [number, number, number]; color: string; intensity: number; distance: number; angle?: number;
}) {
  // Parent the target to the fixture so the beam stays vertical on every floor.
  const target = useMemo(() => new Object3D(), []);
  return <group position={position}>
    <primitive object={target} position-y={-1} />
    <spotLight name="Hospital downlight" ref={beamRef} {...light} target={target} position-y={-.045} angle={angle} penumbra={.8} />
  </group>;
}

const camera = { fov: 48, near: .05, far: 320 };
const maxWalkStep = .15;
const isTouchDevice = () => window.matchMedia("(pointer: coarse)").matches;
export default function HospitalScene(props: Props & {
  wallet: string;
  onDenied: (status: number) => void;
}) {
  const { wallet, onDenied, onUnavailable } = props;
  const openedRooms = useMemo(() => new Set<number>(), [wallet]);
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
  return <Canvas shadows dpr={!street && isTouchDevice() ? 1 : [1,1.5]} camera={camera} aria-hidden="true"
    frameloop={!props.visible ? "never" : street ? "demand" : "always"}>
    <RendererLifecycle onUnavailable={props.onUnavailable} />
    {street ? <Street {...props} plans={plans} /> : <Interior {...props} plans={plans} openedRooms={openedRooms} />}
  </Canvas>;
}
