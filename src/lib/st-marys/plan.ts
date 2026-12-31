// Serializable instructions for the renderer. The actual building plans
// are generated only by the protected hospital endpoint.
type Box = [x: number, y: number, z: number, width: number, height: number, depth: number,
  color: string, kind?: "solid" | "light" | "round" | "foliage" | "detail" | "window" | "metal", tilt?: number];
export const interiorSignGreen = "#406354";
export const chapel = 509;
export const chapelEnd = 12.5;
export const chapelWidth = 7;

type Sign = [text: string, x: number, y: number, z: number, width: number, height: number,
  yaw?: number, background?: string, ink?: string];
export type DrawerPlan = {
  x: number; z: number; dx: number; dz: number; width: number; tray: Plan;
};
export type RoomPlan = {
  number: number; name: string; side: number; z: number; leaf: Plan; handle: Plan;
  drawer?: DrawerPlan;
};
export type Plan = { name: string; boxes: Box[]; signs: Sign[]; ceilingHeight?: number; doors?: { x: number; z: number; leaf: Plan }[]; rooms?: RoomPlan[] };
export type InteriorPlans = { shell: Plan; levels: Plan[] };
export type HospitalPlans = { street: Plan; floor: InteriorPlans };

// Send the identical tile grid, walls and windows only once.
export function floorPlan(plans: InteriorPlans, level: number): Plan {
  const details = plans.levels[level-1];
  return { ...details, ceilingHeight: 3.4, boxes: [...plans.shell.boxes, ...details.boxes] };
}

export function plan(name: string) {
  const boxes: Box[] = [], signs: Sign[] = [];
  return {
    box(...args: Box) { boxes.push(args); },
    sign(...args: Sign) { signs.push(args); },
    finish(): Plan { return { name, boxes, signs }; },
  };
}
