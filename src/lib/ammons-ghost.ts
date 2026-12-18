import * as THREE from "three";
import { rooms, stairs, type Room } from "./ammons-interior";
import { createGhostModel } from "./ammons-ghost-model";

// Each excursion starts in front of the mantel, visits a room, then returns
// to the same spot. The control points follow the open aisles and doorways.
type Waypoint = [x: number, z: number, y?: number];
const mantel: Waypoint = [-0.11, 0.31];
const kitchen: Waypoint[] = [
  mantel, [-0.52, 0.08], [-1.12, 0.05], [-1.72, -0.08], [-1.76, -1.13],
  [-1.66, -2.25], [-1.33, -2.88], [-0.78, -3.06],
];
const porch: Waypoint[] = [
  mantel, [0.52, 0.85], [0.37, 1.72], [-0.58, 2.48], [-0.76, 3.18], [-0.7, 4.02],
];
const basement: Waypoint[] = [
  mantel, [0.82, 0.7], [2.22, 0.52], [2.75, -0.25], [2.75, stairs.topZ],
  [2.75, stairs.bottomZ, stairs.floor], [2.5, -4.02, stairs.floor],
  [1.33, -4.03, stairs.floor], [0.33, -3.26, stairs.floor],
  [-0.06, -1.56, stairs.floor], [0.33, -0.25, stairs.floor],
];

function route(points: Waypoint[]) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z, y = 0]) => new THREE.Vector3(x, y, z)));
  return { curve, duration: curve.getLength() * 1.48 };
}

const routes = [route(kitchen), route(basement), route(porch)];
const pause = 1.45;
export const circuitDuration = routes.reduce((total, path) => total + 2 * (pause + path.duration), 0);
const start: Record<Room, number> = {
  living: 0,
  kitchen: pause + routes[0].duration,
  basement: 2 * (pause + routes[0].duration) + pause + routes[1].duration,
  porch: circuitDuration - pause - routes[2].duration,
};

export function patrolPosition(room: Room, seconds: number, target: THREE.Vector3) {
  let t = (start[room] + seconds) % circuitDuration;
  for (const { curve, duration } of routes) {
    const leg = duration + pause;
    if (t < 2 * leg) {
      const progress = Math.max(0, (t % leg - pause) / duration);
      const fraction = 0.5 - 0.5 * Math.cos(progress * Math.PI);
      curve.getPointAt(t < leg ? fraction : 1 - fraction, target);
      // Match the treads instead of following the spline through the floor.
      if (target.x > stairs.wallX && target.z < stairs.topZ) {
        target.y = stairs.floor * THREE.MathUtils.clamp((target.z - stairs.topZ) / (stairs.bottomZ - stairs.topZ), 0, 1);
      } else {
        target.y = target.y < stairs.floor / 2 ? stairs.floor : 0;
      }
      return target;
    }
    t -= leg * 2;
  }
  return routes[0].curve.getPointAt(0, target);
}

export function createHouseGhost(texture: THREE.Texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const model = createGhostModel(texture);
  const { group } = model;
  let origin: Room = "living";
  let elapsed = 0;

  function visit(room: Room) {
    // The visitor can jump straight to any room via the shortcuts. Start at
    // its encounter point so they don't need to wait a full circuit.
    origin = room;
    elapsed = 0;
    patrolPosition(origin, 0, group.position);
    group.rotation.y = Math.atan2(rooms[room].x - group.position.x, rooms[room].z - group.position.z);
  }
  visit(origin);

  function update(delta: number, eye: THREE.Vector3, reducedMotion: boolean) {
    const step = reducedMotion ? 0 : Math.min(delta, 0.12);
    elapsed += step;
    const p = patrolPosition(origin, elapsed, group.position);
    const onStairs = p.y < 0 && p.y > stairs.floor;
    const dx = eye.x - p.x, dz = eye.z - p.z;
    const angle = Math.atan2(dx, dz) - group.rotation.y;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    // Lead with the eyes, then allow the heavier folds to catch up.
    group.rotation.y += reducedMotion ? turn : THREE.MathUtils.clamp(turn, -1.6 * step, 1.6 * step);
    const glance = reducedMotion ? 0 : THREE.MathUtils.clamp(turn * 0.68, -0.42, 0.42);
    const distance = Math.hypot(dx, dz, eye.y - p.y - 1.51);
    model.animate(elapsed, glance, THREE.MathUtils.smoothstep(distance, 0.47, 1.05), onStairs);
  }
  return { group, update, visit, dispose: model.dispose };
}
