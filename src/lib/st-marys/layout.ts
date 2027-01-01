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
// Floor-local coordinates shared by the fluorescent housings and their beams.
export const corridorFixtures = [-10,-6,-2,2,6,10].map(z => ({ z, y: 3.2, dim: z === -6 }));
export const wingFixture = { x: 5.45, y: 3.25, offsets: [-3,0,3] };

export function hospitalInteriorLighting(night: boolean) {
  return {
    hemisphere: {
      sky: night ? "#bfd6dc" : "#fff5df",
      ground: "#666b64",
      intensity: night ? .6 : 1.1,
    },
    key: { color: night ? "#9fb8d5" : "#ffe3bd", intensity: night ? .25 : .7 },
    corridor: {
      color: night ? "#ffe4bb" : "#dcefe5",
      center: night ? 34 : 21,
      dim: night ? 14 : 10,
    },
    coolWing: { color: night ? "#bdd1e4" : "#d2eaff", intensity: night ? 18 : 19 },
    warmWing: { color: night ? "#ffda9f" : "#ffe3bd", intensity: night ? 20 : 15 },
    elevator: { color: night ? "#ffc47c" : "#ffe2ac", intensity: night ? 4.2 : 3.2 },
    rooms: {
      chapel: night ? "#ffc17b" : "#ffd297",
      general: night ? "#ffe1b4" : "#e4f3dc",
      intensity: night ? 21 : 14,
    },
    fifthFloor: { color: night ? "#ffb66d" : "#ffe2b7", intensity: night ? 5.5 : 4 },
    surgery: { color: night ? "#b4cde5" : "#d6fff8", intensity: night ? 6.5 : 8 },
  };
}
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
