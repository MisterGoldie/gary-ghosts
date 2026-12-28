"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { lazy, Suspense, useEffect, useState } from "react";
import { preload } from "react-dom";
import { DoorwayShot } from "@/components/exploration/DoorwayShot";
import { RendererLifecycle } from "@/components/exploration/RendererLifecycle";
import { ExteriorOrbit } from "@/components/exploration/ExteriorOrbit";
import type { HouseSceneProps } from "@/lib/ammons-house";
import { createAmmonsHouseModel } from "@/lib/ammons-house-model";
import { createHouseEntry, streetView } from "@/lib/ammons-entry";

const AmmonsInterior = lazy(() => import("./AmmonsInterior"));
const cameraOptions = { position: [10, 7.5, 14] as [number, number, number], fov: 42, near: 0.1, far: 70 };
const rendererOptions = { antialias: true, alpha: false, powerPreference: "low-power" as const };

function House(props: HouseSceneProps) {
  const { night, onReady, passage } = props;
  const invalidate = useThree(state => state.invalidate);
  const [model, setModel] = useState<ReturnType<typeof createAmmonsHouseModel> | null>(null);
  useEffect(() => {
    const created = createAmmonsHouseModel();
    setModel(created);
    return () => created.dispose();
  }, []);
  useEffect(() => { model?.setNight(night); invalidate(); }, [model, night, invalidate]);
  useEffect(() => { if (model && !passage) onReady(); }, [model, onReady, passage]);
  return model ? (
    <>
      <primitive object={model.group} dispose={null} />
      {passage ? <DoorwayShot {...props} doors={model.door} createEntry={createHouseEntry}
        exitView={passage === "exit" ? streetView : undefined}
        onComplete={passage === "exit" ? onReady : () => props.onThreshold(true)} /> : <ExteriorOrbit {...props} start={streetView} target={[0, 1.5, 0.25]} near={8} far={28} />}
    </>
  ) : null;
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
      <House {...props} />
    </>
  );
}

export default function AmmonsHouseScene(props: HouseSceneProps) {
  preload("/livingroom.webp", { as: "image", crossOrigin: "anonymous" });
  useEffect(() => {
    if (props.passage === "enter") void import("./AmmonsInterior").catch(props.onUnavailable);
  }, [props.passage, props.onUnavailable]);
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
