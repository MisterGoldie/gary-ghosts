import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { PerspectiveCamera, Vector3 } from "three";

type Shot = {
  duration: number;
  pose: (seconds: number) => number;
  isOpen: () => boolean;
  reset: () => void;
};

type Props<T> = {
  doors: T;
  createEntry: (camera: PerspectiveCamera, doors: T) => Shot;
  exitView?: (aspect: number) => Vector3;
  visible: boolean;
  entryShade: RefObject<HTMLDivElement | null>;
  onDoorOpen: () => void;
  onComplete: () => void;
};

// Locations supply their own camera path and hinges. Keep playback, audio
// cues and the fade between exterior and interior on one frame clock.
export function DoorwayShot<T>({ doors, createEntry, exitView, visible, entryShade, onDoorOpen, onComplete }: Props<T>) {
  const { camera, invalidate } = useThree();
  const entry = useRef<Shot | null>(null);
  const opened = useRef(false);
  const elapsed = useRef(0);
  useLayoutEffect(() => {
    const lens = camera as PerspectiveCamera;
    const initialFov = lens.fov;
    if (exitView) lens.position.copy(exitView(lens.aspect));
    const shot = createEntry(lens, doors);
    entry.current = shot;
    elapsed.current = 0;
    opened.current = false;
    return () => {
      lens.fov = initialFov;
      lens.updateProjectionMatrix();
      shot.reset();
    };
  }, [camera, doors, createEntry, exitView]);
  useEffect(() => {
    if (visible) invalidate();
  }, [visible, invalidate]);
  useFrame((_, delta) => {
    const shot = entry.current;
    if (!visible || !shot) return;
    elapsed.current = Math.min(shot.duration, elapsed.current + Math.min(delta, .06) * (exitView ? 1.5 : 1));
    const opacity = shot.pose(exitView ? shot.duration - elapsed.current : elapsed.current);
    if (!exitView && !opened.current && shot.isOpen()) {
      opened.current = true;
      onDoorOpen();
    }
    entryShade.current?.style.setProperty("--shade", String(opacity));
    if (elapsed.current >= shot.duration) {
      entry.current = null;
      onComplete();
    } else invalidate();
  });
  return null;
}
