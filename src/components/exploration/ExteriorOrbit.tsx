import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ViewControls } from "@/lib/exploration/view";

export function ExteriorOrbit({ controlsRef, visible, start, target, near, far }: {
  controlsRef: MutableRefObject<ViewControls | null>;
  visible: boolean;
  start: (aspect: number) => THREE.Vector3;
  target: [number, number, number];
  near: number;
  far: number;
}) {
  const [x, y, z] = target;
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
    orbit.minDistance = near;
    orbit.maxDistance = far;
    orbit.minPolarAngle = Math.PI / 6;
    orbit.maxPolarAngle = Math.PI / 2 - 0.08;
    orbit.target.set(x, y, z);
    camera.position.copy(start(size.width / size.height));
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
  }, [camera, gl, invalidate, controlsRef, size.width, size.height, x, y, z, near, far, start]);

  useEffect(() => { if (visible) invalidate(); }, [visible, invalidate]);
  useFrame(() => { orbitRef.current?.update(); });
  return null;
}
