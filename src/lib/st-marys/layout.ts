import { Vector3 } from "three";
import type { WalkPose } from "../exploration/movement";

// Imagined departments for the tour. The original fifth-floor rooms stay in place.
export const hospitalChapters = [
  { id: "origins", number: "01", label: "Early days", section: 0 },
  { id: "shadows", number: "02", label: "Fifth floor", section: 1 },
  { id: "questions", number: "03", label: "Open questions", section: 2 },
] as const;

export const levels = [1,2,3,4,5] as const;
export type Level = typeof levels[number];
export const directory = {
  1: { hall: "Main lobby", ward: "Reception", records: "Waiting room" },
  2: { hall: "Diagnostics", ward: "Radiology", records: "Laboratory" },
  3: { hall: "Surgery", ward: "Operating room", records: "Scrub room" },
  4: { hall: "Recovery", ward: "Rehabilitation", records: "Nurses’ station" },
  5: { hall: "Fifth floor", ward: "Patient ward", records: "Records room" },
};
export type HospitalView = "street" | keyof typeof directory[1];
export function viewsOn(level: Level) {
  return { street: "Tyler Street", ...directory[level] };
}
export const storey = 3.6;
export const stairs = { start: 12, run: 3.1, landing: 2.2, steps: 10 };
export const elevatorZ = 8;
export const elevation = (level: Level) => (level-1)*storey;
export function levelAt(height: number): Level {
  return levels[Math.max(0,Math.min(4, Math.round(height/storey)))];
}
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
