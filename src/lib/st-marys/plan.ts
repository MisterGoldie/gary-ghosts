// Serializable instructions for the renderer. The actual building plans
// are generated only by the protected hospital endpoint.
export type Surface = "plaster" | "wood" | "enamel" | "steel" | "fabric" | "rubber" | "glass" | "masonry" | "tile";
// The hospital palette uses these finishes consistently across departments,
// nested door leaves, drawers and exterior details. Explicit tags take priority.
const finishes: Partial<Record<Surface, string[]>> = {
  plaster: ["#c8c1a8","#a69e89"],
  wood: ["#80583b","#774838","#46332b","#784b31","#714529","#98704b","#ae8860","#554437"],
  steel: ["#687473","#a7b6b3","#5c6563","#535c58","#263336","#87908a","#89989c","#abbab4","#c8a367","#bd9045","#d5a14f","#cfa55e","#bf955b"],
  rubber: ["#252e2d","#242722","#292f32","#171316","#161819","#101714"],
  glass: ["#935f36","#62898a","#43504b","#829da2","#96b5bb","#2e4147","#41535a","#203137","#344347","#182529"],
  fabric: ["#c0ccbc","#eee5ca","#eee4c8","#adc2ad"],
  masonry: ["#b8ae95","#b3ac92","#c3bda8","#c6bda3","#9b947f","#484745","#bcb7a0"],
};
export function hospitalSurface(color: string, kind?: string): Surface {
  if (color.toLowerCase()==="#3d3027") return "wood";
  if (kind==="foliage") return "fabric";
  if (kind==="window") return "glass";
  if (kind==="metal") return "steel";
  for (const [surface,colors] of Object.entries(finishes))
    if (colors.includes(color.toLowerCase())) return surface as Surface;
  // Remaining colored panels, frames and equipment housings are painted.
  return "enamel";
}
type Box = [x: number, y: number, z: number, width: number, height: number, depth: number,
  color: string, kind?: "solid" | "light" | "round" | "foliage" | "detail" | "window" | "metal" | "rounded" | "roundedSolid",
  tilt?: number, surface?: Surface, yaw?: number];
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
    box(...args: Box) {
      args[9] ??= hospitalSurface(args[6],args[7]);
      boxes.push(args);
    },
    sign(...args: Sign) { signs.push(args); },
    finish(): Plan { return { name, boxes, signs }; },
  };
}
