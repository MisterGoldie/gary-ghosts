const walkKeys = ["w", "a", "s", "d", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;
export type WalkKey = (typeof walkKeys)[number];
export function walkKey(key: string) {
  const normalized = key.length === 1 ? key.toLowerCase() : key;
  return walkKeys.find(k => k === normalized);
}
export type WalkPose = { x: number; z: number; yaw: number; pitch: number; floor?: number; onSteps?: boolean };
export type Bounds = { left: number; right: number; back: number; front: number };
type Passage<P, O> = (pose: P, obstacles: O[], x: number, z: number) => boolean;

export function blocks(o: Bounds, x: number, z: number, radius = 0.22) {
  return x > o.left - radius && x < o.right + radius && z > o.back - radius && z < o.front + radius;
}

function clearPath(_: WalkPose, obstacles: Bounds[], x: number, z: number) {
  return !obstacles.some(o => blocks(o, x, z));
}

export function look(pose: WalkPose, dx: number, dy: number, height: number) {
  const speed = 2.4 / Math.max(320, height);
  pose.yaw += dx * speed;
  pose.pitch = Math.max(-1.25, Math.min(1.25, pose.pitch - dy * speed));
}

export function stickVector(x: number, y: number): { right: number; forward: number; sprint?: boolean } | undefined {
  const radius = Math.hypot(x,y);
  if (!Number.isFinite(radius) || radius <= .2) return;
  const scale = Math.min(1,(radius-.2)/.8)/radius;
  return { right:x*scale, forward:-y*scale };
}

export function controllerInput(pad: Pick<Gamepad, "axes" | "buttons" | "mapping" | "id">) {
  if (pad.mapping !== "standard" && !/xbox|xinput/i.test(pad.id)) return;
  const pressed = (index: number) => Number(!!pad.buttons[index]?.pressed);
  const arrows = stickVector(pressed(15)-pressed(14), pressed(13)-pressed(12));
  const left = stickVector(pad.axes[0],pad.axes[1]);
  if (left && pressed(10) && left.forward >= Math.abs(left.right)) left.sprint = true;
  const right = stickVector(pad.axes[2],pad.axes[3]);
  const move = arrows ?? left;
  const view = right;
  const select = !!pressed(0);
  const back = !!pressed(1);
  const open = !!pressed(2);
  if (move || view || select || back || open) return { move, view, select, back, open };
}

export function createJump() {
  let armed = false, first = -Infinity, launch = -Infinity;
  return {
    reset() { armed = false; first = launch = -Infinity; },
    // A single tap activates the nearby object only after the double-tap window.
    poll(pressed: boolean | undefined, now: number) {
      if (pressed === undefined) { first = -Infinity; armed = false; return; }
      const tap = armed && pressed;
      armed = !pressed;
      if (now - launch < 560) return false;
      const single = Number.isFinite(first) && now - first > 280;
      if (single) first = -Infinity;
      if (tap) {
        if (Number.isFinite(first)) {
          launch = now;
          first = -Infinity;
        } else first = now;
      }
      return single;
    },
    arc(now: number) {
      const t = Math.min(1, Math.max(0, (now - launch) / 560));
      return 4 * t * (1 - t);
    },
  };
}

export function controllerLook(pose: WalkPose, view: ReturnType<typeof stickVector>, dt: number, mode: "first-person" | "orbit") {
  if (!view) return;
  const direction = mode === "first-person" ? -1 : 1;
  pose.yaw += direction * view.right * dt * 2.1;
  pose.pitch = Math.max(-1.25, Math.min(1.25, pose.pitch + direction * view.forward * dt * 1.6));
}

export function readController(includeIdle = false) {
  if (!navigator.getGamepads) return;
  try {
    let idle = false;
    for (const pad of navigator.getGamepads()) {
      if (!pad?.connected) continue;
      const input = controllerInput(pad);
      idle = true;
      if (!input) continue;
      if (!document.hasFocus()) return;
      if (document.querySelector("dialog[open], .ammons-book-note, [aria-modal=true]")) {
        // Only tour menus share movement. Keep face buttons inside menus.
        if (!document.querySelector("[data-tour-menu]") ||
            document.querySelector("dialog[open]:not([data-tour-menu]), [aria-modal=true]:not([data-tour-menu])")) return;
        return { ...input, move:stickVector(pad.axes[0],pad.axes[1]), menu:true, select:false, back:false, open:false };
      }
      if (document.querySelector("[data-pad-choice]")) return { ...input, menu:true, select:false, back:false, open:false };
      return { ...input, menu:false };
    }
    if (includeIdle && idle && document.hasFocus() && !document.querySelector("dialog[open], .ammons-book-note, [aria-modal=true]")) {
      return { move: undefined, view: undefined, select: false, back: false, open:false, menu:false };
    }
  } catch {
    // Embedded browsers may block controller access.
  }
}

export type WalkInput = Set<WalkKey> & { stick?: ReturnType<typeof stickVector> };
export function advance<P extends WalkPose, O extends Bounds>(pose: P, obstacles: O[], held: WalkInput, seconds: number, canEnter: Passage<P,O> = clearPath) {
  const forward = (held.stick?.forward ?? 0) + Number(held.has("w") || held.has("ArrowUp")) - Number(held.has("s") || held.has("ArrowDown"));
  const right = (held.stick?.right ?? 0) + Number(held.has("d")) - Number(held.has("a"));
  const turn = Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"));
  pose.yaw += turn * seconds * 1.65;
  const speed = held.stick?.sprint && forward > 0 ? 3.15 : 1.75;
  const distance = seconds * speed / Math.max(1, Math.hypot(forward, right));
  walk(pose, obstacles, distance * forward, distance * right, canEnter);
}

export function walk<P extends WalkPose, O extends Bounds>(walker: P, obstacles: O[], forward: number, right: number, canEnter: Passage<P,O> = clearPath) {
  // Resolve each axis separately so a glancing collision slides along the wall.
  // Small steps also prevent tunnelling through a thin wall on a slow frame.
  const steps = Math.max(1, Math.ceil(Math.hypot(forward, right) / 0.08));
  const dx = (Math.sin(walker.yaw) * forward + Math.cos(walker.yaw) * right) / steps;
  const dz = (-Math.cos(walker.yaw) * forward + Math.sin(walker.yaw) * right) / steps;
  function tryStep(x: number, z: number) {
    if (canEnter(walker, obstacles, x, z)) {
      walker.x = x;
      walker.z = z;
    }
  }
  for (let i = 0; i < steps; i++) {
    tryStep(walker.x + dx, walker.z);
    tryStep(walker.x, walker.z + dz);
  }
}

export type MovementControls<Room> = {
  visit: (room: Room) => void;
  press: (key: WalkKey) => void;
  release: (key: WalkKey) => void;
  stop: () => void;
};
