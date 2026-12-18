"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { houseHotspots, type HouseSceneProps } from "@/lib/ammons-house";
import { createAmmonsHouseModel } from "@/lib/ammons-house-model";

const AmmonsInterior = lazy(() => import("./AmmonsInterior"));
const cameraOptions = { position: [10, 7.5, 14] as [number, number, number], fov: 42, near: 0.1, far: 70 };
const rendererOptions = { antialias: true, alpha: false, powerPreference: "low-power" as const };

function CameraControls({ controlsRef, visible }: Pick<HouseSceneProps, "controlsRef" | "visible">) {
  const { camera, gl, invalidate, size } = useThree();
  const orbitRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    orbitRef.current = orbit;
    orbit.enableDamping = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    orbit.dampingFactor = 0.09;
    orbit.enablePan = false;
    orbit.rotateSpeed = 0.65;
    orbit.zoomSpeed = 0.8;
    orbit.minDistance = 8;
    orbit.maxDistance = 28;
    orbit.minPolarAngle = Math.PI / 6;
    orbit.maxPolarAngle = Math.PI / 2 - 0.08;
    orbit.target.set(0, 1.5, 0.25);
    const scale = Math.max(1, 1.05 / Math.max(size.width / size.height, 0.5));
    camera.position.set(10 * scale, 7.5 * scale, 14 * scale);
    orbit.update();
    orbit.saveState();
    const requestRender = () => invalidate();
    orbit.addEventListener("change", requestRender);
    controlsRef.current = {
      reset() { orbit.reset(); invalidate(); },
      zoom(factor) {
        const offset = camera.position.clone().sub(orbit.target);
        offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, orbit.minDistance, orbit.maxDistance));
        camera.position.copy(orbit.target).add(offset);
        orbit.update();
        invalidate();
      },
      rotate(horizontal, vertical) {
        const offset = camera.position.clone().sub(orbit.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta += horizontal;
        spherical.phi = THREE.MathUtils.clamp(spherical.phi + vertical, orbit.minPolarAngle, orbit.maxPolarAngle);
        camera.position.copy(orbit.target).add(offset.setFromSpherical(spherical));
        orbit.update();
        invalidate();
      },
    };
    invalidate();
    return () => {
      controlsRef.current = null;
      orbitRef.current = null;
      orbit.removeEventListener("change", requestRender);
      orbit.dispose();
    };
  }, [camera, gl, invalidate, controlsRef, size.width, size.height]);

  useEffect(() => { if (visible) invalidate(); }, [visible, invalidate]);
  useFrame(() => { orbitRef.current?.update(); });
  return null;
}

function HotspotPositions({ markerRefs }: Pick<HouseSceneProps, "markerRefs">) {
  const projected = useRef(new THREE.Vector3());
  const towardCamera = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    for (const hotspot of houseHotspots) {
      const marker = markerRefs.current[hotspot.id];
      if (!marker) continue;
      const point = projected.current.set(hotspot.position[0], hotspot.position[1], hotspot.position[2]);
      const direction = towardCamera.current.copy(camera.position).sub(point);
      const facing = direction.x * hotspot.normal[0] + direction.y * hotspot.normal[1] + direction.z * hotspot.normal[2] > 0;
      point.project(camera);
      const inView = facing && point.z > -1 && point.z < 1 && Math.abs(point.x) < 0.94 && Math.abs(point.y) < 0.9;
      // Out-of-view markers remain available in the story buttons below the scene.
      marker.style.visibility = inView ? "visible" : "hidden";
      marker.style.left = `${(point.x * 0.5 + 0.5) * size.width}px`;
      marker.style.top = `${(-point.y * 0.5 + 0.5) * size.height}px`;
    }
  });
  return null;
}

function House({ night, onReady }: Pick<HouseSceneProps, "night" | "onReady">) {
  const invalidate = useThree(state => state.invalidate);
  const [model, setModel] = useState<ReturnType<typeof createAmmonsHouseModel> | null>(null);
  useEffect(() => {
    const created = createAmmonsHouseModel();
    setModel(created);
    return () => created.dispose();
  }, []);
  useEffect(() => { model?.setNight(night); invalidate(); }, [model, night, invalidate]);
  useEffect(() => { if (model) onReady(); }, [model, onReady]);
  return model ? <primitive object={model.group} dispose={null} /> : null;
}

function RendererLifecycle({ onUnavailable }: Pick<HouseSceneProps, "onUnavailable">) {
  const gl = useThree(state => state.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    const contextLost = (event: Event) => { event.preventDefault(); onUnavailable(); };
    canvas.addEventListener("webglcontextlost", contextLost);
    return () => canvas.removeEventListener("webglcontextlost", contextLost);
  }, [gl, onUnavailable]);
  return null;
}

function Exterior(props: HouseSceneProps) {
  return (
    <>
      <color attach="background" args={[props.night ? "#1b2226" : "#e3ddd0"]} />
      <fog attach="fog" args={[props.night ? "#1b2226" : "#e3ddd0", 22, 48]} />
      <hemisphereLight args={[props.night ? "#c7d3dc" : "#fff3d4", "#84765e", props.night ? 1.55 : 2.4]} />
      <directionalLight
        position={[3, 10, 7]}
        color={props.night ? "#cbdce6" : "#ffe7b5"}
        intensity={props.night ? 2.1 : 3.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-camera-near={0.5}
        shadow-camera-far={35}
        shadow-normalBias={0.04}
        shadow-bias={-0.0002}
      />
      <directionalLight position={[-5, 4, -3]} intensity={props.night ? 0.45 : 0.7} color="#a8b7be" />
      <House night={props.night} onReady={props.onReady} />
      <CameraControls controlsRef={props.controlsRef} visible={props.visible} />
      <HotspotPositions markerRefs={props.markerRefs} />
    </>
  );
}

export default function AmmonsHouseScene(props: HouseSceneProps) {
  preload("/livingroom.webp", { as: "image", crossOrigin: "anonymous" });
  return (
    <Canvas
      shadows
      dpr={[1, 1.5]}
      frameloop={props.visible ? "demand" : "never"}
      camera={cameraOptions}
      gl={rendererOptions}
      fallback={<span>Your browser cannot display the 3D house. Read the story below.</span>}
      aria-hidden="true"
    >
      <RendererLifecycle onUnavailable={props.onUnavailable} />
      {props.inside ? (
        <Suspense fallback={null}>
          <AmmonsInterior {...props} />
        </Suspense>
      ) : <Exterior {...props} />}
    </Canvas>
  );
}
