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

export function advance<P extends WalkPose, O extends Bounds>(pose: P, obstacles: O[], held: Set<WalkKey>, seconds: number, canEnter: Passage<P,O> = clearPath) {
  const forward = Number(held.has("w") || held.has("ArrowUp")) - Number(held.has("s") || held.has("ArrowDown"));
  const right = Number(held.has("d")) - Number(held.has("a"));
  const turn = Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"));
  pose.yaw += turn * seconds * 1.65;
  const distance = seconds * 1.75 / Math.max(1, Math.hypot(forward, right));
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
