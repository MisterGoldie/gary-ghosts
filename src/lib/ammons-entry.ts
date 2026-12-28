import { MathUtils, Spherical, Vector3, type Object3D, type PerspectiveCamera } from "three";
import type { Walker } from "./ammons-interior";

// Both the exit shot and the orbit controls finish at this same street view.
export function streetView(aspect: number) {
  const scale = Math.max(1, 1.05 / Math.max(aspect, 0.5));
  const target = new Vector3(0, 1.5, 0.25);
  return new Vector3(10, 7.5, 14).multiplyScalar(scale).sub(target).clampLength(8, 28).add(target);
}

export function createPorchExit(camera: PerspectiveCamera, door: Object3D, walker: Walker) {
  const { x, z, pitch, yaw } = walker;
  const { lerp, smootherstep } = MathUtils;
  // Take the shortest turn, even after multiple rotations looking around.
  const turn = Math.atan2(Math.sin(Math.PI - yaw), Math.cos(Math.PI - yaw));
  const approach = 0.72 + 0.19 * Math.abs(x + 0.76) + 0.12 * Math.abs(turn);
  const duration = approach + 1.48;
  function pose(seconds: number) {
    const align = smootherstep(seconds, 0, approach);
    const t = seconds - approach;
    const step = smootherstep(t, 0.58, 1.62);
    // Stand clear of the inward swing, then step over the mat.
    camera.position.set(lerp(x, -0.76, align), 1.51 + 0.018 * Math.sin(step * Math.PI * 2), lerp(z, 3.44, align) + 1.34 * step);
    camera.rotation.set(lerp(pitch, -0.17, align) + 0.11 * step, -(yaw + turn * align), 0, "YXZ");
    door.rotation.y = -1.5 * smootherstep(t, -0.08, 0.86);
    return smootherstep(seconds, duration - 0.47, duration);
  }
  return { duration, pose };
}

// Arc around the building before moving in, even from a rear or side view.
export function createHouseEntry(camera: PerspectiveCamera, door: Object3D) {
  const target = new Vector3(0, 1.5, 0.25);
  const doorway = new Vector3(-0.59, 1.92, 3.25);
  const start = new Spherical().setFromVector3(camera.position.clone().sub(target));
  const fov = camera.fov;
  const aim = new Vector3();
  const { smootherstep, lerp } = MathUtils;
  const alignTime = 0.85 + Math.abs(start.theta) * 0.32;
  const duration = alignTime + 2.25;

  function pose(seconds: number) {
    const align = smootherstep(seconds, 0, alignTime);
    const t = seconds - alignTime;
    const approach = smootherstep(t, -0.22, 1.06);
    const pass = smootherstep(t, 1.23, 2.48);
    const radius = lerp(start.radius, 8.5, align);
    camera.position.setFromSphericalCoords(radius, lerp(start.phi, 1.46, align), start.theta * (1 - align)).add(target);
    camera.position.x += doorway.x * align;
    camera.position.y = lerp(camera.position.y, 2.12, approach) + 0.16 * pass;
    camera.position.z = lerp(camera.position.z, 5.75, approach) - 2.2 * pass;
    aim.copy(target).lerp(doorway, align);
    aim.z -= pass * 2;
    aim.y += pass * 0.24;
    camera.lookAt(aim);
    camera.fov = lerp(fov, 67, smootherstep(t, -0.15, 1.8));
    camera.updateProjectionMatrix();
    door.rotation.y = -1.49 * smootherstep(t, 0.78, 1.83);
    return smootherstep(seconds, duration - 0.36, duration);
  }
  return { duration, pose, isOpen: () => door.rotation.y < -0.04, reset() { door.rotation.y = 0; } };
}
