import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { couchSeat, type Walker } from "./ammons-interior";

// Trace the same route in reverse on standing, starting with the current gaze.
export function createSeatMotion(from: Walker, to: Walker, sitting: boolean) {
  const { x, z } = sitting ? from : to;
  const aisleX = -1.97;
  const points = [new Vector3(x, 0, z)];
  const add = (px: number, pz: number) => {
    const point = new Vector3(px, 0, pz);
    if (point.distanceTo(points[points.length - 1]) > 0.001) points.push(point);
  };
  // Pass the nearer end of the coffee table before backing onto the seat.
  if (x > -1.8 || Math.abs(z - couchSeat.z) > 0.96) {
    const end = z < 1.12 ? 0.06 : 2.15;
    if (x > 1.5 && (z < 0 || z > 2.35)) add(x, end);
    if (x > -0.56 && z > 0.15 && z < 2.05) add(-0.46, end);
    add(aisleX, end);
  }
  add(aisleX, couchSeat.z);
  const path = points.length > 1 ? new CatmullRomCurve3(points) : null;
  const travel = Math.min(1.85, (path?.getLength() ?? 0) / 2.25);
  const duration = travel + 1.05;
  const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
  const { smootherstep, lerp } = MathUtils;
  const position = points[0].clone();
  function sample(seconds: number) {
    const time = sitting ? seconds : duration - seconds;
    const walk = travel ? smootherstep(time, 0, travel) : 1;
    path?.getPointAt(walk, position);
    const bend = time - travel;
    const settle = smootherstep(bend, 0, 0.86);
    const lean = Math.sin(Math.PI * smootherstep(bend, 0, 0.74));
    const rebound = Math.sin(Math.PI * smootherstep(bend, 0.68, 1.05));
    const rotation = sitting
      ? smootherstep(seconds, 0, travel + 0.8)
      : smootherstep(seconds, 0.25, duration);
    const yaw = from.yaw + turn * rotation;
    const pitch = lerp(from.pitch, to.pitch, rotation) - 0.115 * lean;
    const height = lerp(1.51, 1.24, settle) - 0.023 * rebound;
    return { x: lerp(position.x, couchSeat.x, settle) + 0.08 * lean, z: position.z, height, yaw, pitch };
  }
  return { duration, sample, elapsed: 0 };
}
