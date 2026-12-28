// Serializable instructions for the renderer. The actual building plans
// are generated only by the protected hospital endpoint.
type Box = [x: number, y: number, z: number, width: number, height: number, depth: number,
  color: string, kind?: "solid" | "light" | "round" | "foliage" | "detail" | "window" | "metal"];
type Sign = [text: string, x: number, y: number, z: number, width: number, height: number,
  yaw?: number, background?: string, ink?: string];
export type Plan = { name: string; boxes: Box[]; signs: Sign[]; ceilingHeight?: number; doors?: { x: number; z: number; leaf: Plan }[] };
export type HospitalPlans = { street: Plan; floor: Plan };

export function plan(name: string) {
  const boxes: Box[] = [], signs: Sign[] = [];
  return {
    box(...args: Box) { boxes.push(args); },
    sign(...args: Sign) { signs.push(args); },
    finish(): Plan { return { name, boxes, signs }; },
  };
}
