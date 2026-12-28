import { useMemo, type RefObject } from "react";
import type { Bounds, WalkKey, WalkPose } from "@/lib/exploration/movement";

// Inputs use the same stride and tap length in every building. Each floor
// supplies its collision routine, including any stairs or level transitions.
export function useWalking<P extends WalkPose, O extends Bounds>(
  walker: RefObject<P>, obstacles: O[] | undefined,
  advance: (pose: P, obstacles: O[], keys: Set<WalkKey>, dt: number) => void,
  onStep: () => void,
) {
  return useMemo(() => {
    const keys = new Set<WalkKey>();
    let stride = .64;

    function move(seconds: number) {
      if (!keys.size || !obstacles) return false;
      const p = walker.current;
      const { x, z } = p;
      advance(p, obstacles, keys, seconds);
      stride += Math.hypot(p.x - x, p.z - z);
      if (stride >= .76) { onStep(); stride = 0; }
      return true;
    }
    return {
      press(key: WalkKey) {
        if (keys.has(key)) return;
        keys.add(key);
        // Even a tap released before the next frame should move the walker.
        move(.085);
      },
      release(key: WalkKey) { keys.delete(key); },
      stop() { keys.clear(); },
      reset() { keys.clear(); stride = .64; },
      update(delta: number) { return move(Math.min(delta, .07)); },
    };
  }, [walker, obstacles, advance, onStep]);
}
