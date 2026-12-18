// Metres, with +Z toward Carolina Street. Yaw 0 looks toward the back of the house.
export const rooms = {
  living: { label: "Living room", x: 0.15, z: 2.63, yaw: -0.04, pitch: -0.14 },
  kitchen: { label: "Kitchen", x: -2.3, z: -1.65, yaw: 0.76, pitch: -0.15 },
  basement: { label: "Basement", x: 1.32, z: -3.97, yaw: -2.83, pitch: -0.12 },
  porch: { label: "Front porch", x: 2.48, z: 4.05, yaw: -1.66, pitch: -0.12 },
};

export type Room = keyof typeof rooms;
const walkKeys = ["w", "a", "s", "d", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;
export type WalkKey = (typeof walkKeys)[number];
export function walkKey(key: string) {
  const normalized = key.length === 1 ? key.toLowerCase() : key;
  return walkKeys.find(k => k === normalized);
}
export type WalkControls = {
  toggleSeat: () => void;
  visit: (room: Room) => void;
  press: (key: WalkKey) => void;
  release: (key: WalkKey) => void;
  stop: () => void;
};

export const stairs = { wallX: 1.91, topZ: -1.05, bottomZ: -3.57, floor: -2.72, steps: 14 };
export type Walker = { x: number; z: number; yaw: number; pitch: number; downstairs: boolean };
export const couchSeat: Walker = { x: -2.69, z: 1.17, yaw: Math.PI / 2, pitch: -0.12, downstairs: false };
export type Obstacle = { left: number; right: number; back: number; front: number; downstairs: boolean };

export function atRoom(room: Room): Walker {
  const { x, z, yaw, pitch } = rooms[room];
  return { x, z, yaw, pitch, downstairs: room === "basement" };
}

// Just over the threshold, facing the inner doorway rather than across the porch.
export const frontDoorArrival: Walker = { x: -0.76, z: 4.22, yaw: 0, pitch: -0.1, downstairs: false };

export function currentRoom({ x, z, downstairs }: Pick<Walker, "x" | "z" | "downstairs">): Room {
  if (downstairs || (x > stairs.wallX && z < stairs.topZ)) return "basement";
  if (z > 3) return "porch";
  return z < stairs.topZ ? "kitchen" : "living";
}

// Follow the slope across the treads so the view doesn't bounce on every step.
export function floorHeight({ x, z, downstairs }: Walker) {
  if (downstairs) return stairs.floor;
  if (x <= stairs.wallX || z >= stairs.topZ) return 0;
  return stairs.floor * Math.min(1, (stairs.topZ - z) / (stairs.topZ - stairs.bottomZ));
}

// Ease the view toward the treads from either end of the stairs, even on keyboard.
export function viewPitch({ x, z, yaw, pitch, downstairs }: Walker) {
  if (downstairs || x <= stairs.wallX) return pitch;
  const slope = Math.max(0, Math.min(1, (stairs.topZ + 0.78 - z) / 1.06, (z - stairs.bottomZ) / 0.82));
  const incline = Math.cos(yaw) * slope * Math.min(1, (x - stairs.wallX) * 2);
  return Math.max(-1.4, Math.min(1.4, pitch - incline * 0.53));
}

export function advance(pose: Walker, obstacles: Obstacle[], held: Set<WalkKey>, seconds: number) {
  const forward = Number(held.has("w") || held.has("ArrowUp")) - Number(held.has("s") || held.has("ArrowDown"));
  const right = Number(held.has("d")) - Number(held.has("a"));
  const turn = Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"));
  pose.yaw += turn * seconds * 1.65;
  const distance = seconds * 1.75 / Math.max(1, Math.hypot(forward, right));
  walk(pose, obstacles, distance * forward, distance * right);
}

export function walk(walker: Walker, obstacles: Obstacle[], forward: number, right: number) {
  // Resolve each axis separately so a glancing collision slides along the wall.
  // Small steps also prevent tunnelling through a thin wall on a slow frame.
  const steps = Math.max(1, Math.ceil(Math.hypot(forward, right) / 0.08));
  const dx = (Math.sin(walker.yaw) * forward + Math.cos(walker.yaw) * right) / steps;
  const dz = (-Math.cos(walker.yaw) * forward + Math.sin(walker.yaw) * right) / steps;
  function tryStep(x: number, z: number) {
    let downstairs = walker.downstairs;
    if (x > stairs.wallX && z < stairs.topZ) {
      if (z <= stairs.bottomZ) downstairs = true;
      else if (walker.z <= stairs.bottomZ) downstairs = false;
    }
    const radius = 0.22;
    if (obstacles.some(o => o.downstairs === downstairs &&
      x > o.left - radius && x < o.right + radius && z > o.back - radius && z < o.front + radius)) return;
    walker.x = x;
    walker.z = z;
    walker.downstairs = downstairs;
  }
  for (let i = 0; i < steps; i++) {
    tryStep(walker.x + dx, walker.z);
    tryStep(walker.x, walker.z + dz);
  }
}
