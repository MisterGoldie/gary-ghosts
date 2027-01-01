import { useMemo, type RefObject } from "react";
import { controllerLook, createJump, readController, type WalkInput, type WalkKey, type WalkPose } from "@/lib/exploration/movement";

// Inputs use the same stride and tap length in every building. Each floor
// supplies its collision routine, including any stairs or level transitions.
export function useWalking<P extends WalkPose, O>(
  walker: RefObject<P>, obstacles: O[] | undefined,
  advance: (pose: P, obstacles: O[], keys: Set<WalkKey>, dt: number, avatar: boolean) => void,
  onStep: () => void, player: RefObject<unknown>,
  maxStep = .07,
) {
  return useMemo(() => {
    const keys: WalkInput = new Set<WalkKey>();
    let stride = .64;
    const jump = createJump();

    function move(seconds: number, stick?: WalkInput["stick"]) {
      keys.stick = stick;
      if ((!keys.size && !stick) || !obstacles) return false;
      const p = walker.current;
      const { x, z } = p;
      advance(p, obstacles, keys, seconds, !!player.current);
      // In third person the animated boot landing supplies the sound.
      if (!player.current && !jump.arc(performance.now())) {
        stride += Math.hypot(p.x - x, p.z - z);
        if (stride >= .76) { onStep(); stride = 0; }
      }
      return true;
    }
    return {
      jump,
      press(key: WalkKey) {
        if (keys.has(key)) return;
        keys.add(key);
        // Even a tap released before the next frame should move the walker.
        move(.085);
      },
      release(key: WalkKey) { keys.delete(key); },
      stop() { keys.clear(); },
      reset() { keys.clear(); stride = .64; jump.reset(); },
      update(delta: number, allowController = true, seated = false) {
        const dt = Math.min(delta, maxStep);
        const input = allowController ? readController() : undefined;
        controllerLook(walker.current, input?.view, dt);
        return move(dt, seated ? undefined : input?.move) || !!input?.view;
      },
    };
  }, [walker, obstacles, advance, onStep, player, maxStep]);
}
