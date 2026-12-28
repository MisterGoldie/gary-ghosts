import { Vector3 } from "three";
import type { WalkPose } from "../exploration/movement";

// A playable interpretation of the fifth floor. The open doorways face
// each other across the long north/south corridor.
export const hospitalChapters = [
  { id: "origins", number: "01", label: "Early days", section: 0 },
  { id: "shadows", number: "02", label: "Fifth floor", section: 1 },
  { id: "questions", number: "03", label: "Open questions", section: 2 },
] as const;

export const hospitalViews = {
  street: "Tyler Street", hall: "Fifth floor", ward: "Patient ward", records: "Records room",
};
export type HospitalView = keyof typeof hospitalViews;
export type HospitalRoom = Exclude<HospitalView, "street">;
export const hospitalArrivals: Record<HospitalRoom, WalkPose> = {
  hall: { x: 0, z: 9.4, yaw: 0, pitch: -0.075 },
  ward: { x: -3.65, z: 3.15, yaw: -0.43, pitch: -0.14 },
  records: { x: 3.5, z: -3.15, yaw: 2.55, pitch: -0.115 },
};

export function hospitalRoom({ x }: { x: number }): HospitalRoom {
  return x < -2 ? "ward" : x > 2 ? "records" : "hall";
}

export function hospitalStreetView(aspect: number) {
  const distance = Math.max(1, 1.68 / aspect);
  // Leave room below the entrance for both lanes of Tyler Street.
  return new Vector3(25, 13, 51).multiplyScalar(distance).add(new Vector3(0, 9, 1));
}
