import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3, type Material, type Mesh, MathUtils } from "three";
import { MarchingCubes } from "three/addons/objects/MarchingCubes.js";

// Centerlines traced on the 308px hand crops of the Basic, Painter and Pet Ghost
// frames. Each point gives image X, image Y, depth and the local finger radius.
type Stroke = [number, number, number, number][];
const left: Stroke[] = [
  [[192,114,0,14],[174,144,1,14],[159,167,0,24],[155,185,0,26]],
  [[130,169,0,17],[163,171,0,25],[187,177,-2,17]],
  [[146,159,0,15],[122,151,1,13],[94,150,4,12],[78,156,7,9],[68,165,6,5]],
  [[141,179,0,16],[122,199,4,12],[105,215,8,12],[98,231,7,11],[97,256,1,9],[89,277,-6,5]],
  [[151,186,0,14],[157,213,4,11],[150,251,7,10],[150,274,6,11],[158,300,0,10],[154,319,-7,5]],
  [[169,182,-1,15],[184,210,0,10],[187,231,6,10],[191,253,5,9],[208,280,-2,10],[217,296,-8,4]],
  [[181,173,-2,15],[211,183,1,10],[218,201,7,9],[235,216,4,9],[244,229,-3,4]],
];
const right: Stroke[] = [
  [[112,139,0,12],[124,158,0,14],[137,178,1,23],[147,191,0,24]],
  [[119,182,0,17],[147,182,0,23],[168,182,-3,16]],
  [[148,173,0,15],[174,154,3,11],[194,143,7,12],[216,131,4,10],[235,116,-4,5]],
  [[163,181,-3,13],[190,180,-1,11],[198,194,3,9],[230,198,7,10],[243,204,4,9],[260,224,-5,5]],
  [[159,191,0,14],[178,196,2,10],[191,217,7,10],[211,229,8,10],[217,260,0,10],[222,276,-6,4]],
  [[143,198,0,13],[156,223,4,10],[166,233,8,10],[169,249,6,9],[185,283,-5,5]],
  [[121,185,0,13],[117,212,4,10],[120,233,7,10],[130,243,6,8],[138,263,-1,9],[136,283,-7,4]],
];
const leash: Stroke[] = [
  ...right.slice(0,3),
  [[166,181,-3,12],[197,187,0,10],[222,198,4,9],[254,210,0,5]],
  [[163,194,0,12],[194,213,0,11],[209,232,2,10],[220,258,-5,5]],
  [[143,195,2,13],[164,207,6,11],[188,226,7,10],[183,254,4,9],[169,244,0,6]],
  [[122,184,0,14],[117,216,4,11],[118,231,7,10],[145,234,11,10],[170,244,7,7]],
];
const brush: Stroke[] = [
  [[112,139,0,12],[125,162,0,14],[140,180,2,20],[145,196,4,19]],
  [[145,175,4,15],[170,165,10,11],[185,148,16,10],[194,141,17,5]],
  // Hook the index finger over the front of the handle.
  [[136,178,8,10],[133,180,36,9],[141,180,55,7],[166,182,57,7],[181,184,52,6]],
  [[153,191,3,13],[177,207,8,11],[203,221,13,10],[213,230,18,9],[223,257,11,5]],
  [[143,196,2,13],[159,220,9,10],[173,237,14,10],[178,264,7,6]],
  [[130,188,3,12],[126,212,8,10],[125,231,15,10],[133,239,21,9],[145,231,28,6]],
];

// Palette-local millimetres, with the palm behind the board (z=24..40).
// The thumb comes up through the opening, then hooks down over the painted face.
const palette: Stroke[] = [
  [[24,31,0,13],[10,12,0,15],[-2,-5,1,23],[-11,-17,2,19]],
  [[-24,-5,2,13],[-13,-13,1,20],[7,-16,1,15]],
  [[6,-11,5,13],[4,-24,14,11],[-2,-33,27,9],[0,-33,40,9],
    [0,-33,47,8],[-8,-48,48,7],[-11,-51,49,8],[-17,-65,46,6],[-21,-76,44,3.5]],
  // Fan the fingers across the back, curling the pads against the wood.
  [[-24,-4,2,12],[-45,1,1,9],[-61,1,4,8],[-68,0,6,9],[-84,-5,13,7],[-94,-11,20.5,5]],
  [[-22,-12,0,12],[-42,-18,-2,9],[-62,-23,1,8],[-70,-24,3,9],[-89,-32,11,7],[-99,-40,20.5,5]],
  [[-20,-20,0,11],[-39,-31,-2,9],[-60,-43,2,8],[-74,-53,10,7],[-82,-65,20.5,5]],
  [[-10,-22,1,11],[-28,-39,1,8],[-39,-54,5,7],[-44,-65,13,6],[-48,-73,20.5,5]],
];
// Fit the grip to the existing hand sculpting grid, centered at (162,210,0).
const paletteGrid = palette.map(stroke => stroke.map(([x,y,z,r]) =>
  [162 + (x+35)*1.5, 210 - (y+20)*1.5, z*1.5, r*1.5] as Stroke[number]));

// Blend tapered strokes into one closed surface, so the outline shader only
// inks the silhouette, not five separate joints where fingers meet the palm.
const shapes = new Map<Stroke[], BufferGeometry>();

// The fingers and palm are one continuous sculpt. Bend the distal vertices
// around a horizontal grip, leaving the wrist and forearm fixed.
export function prepareGrip(arm: Mesh) {
  const geometry = arm.geometry;
  const position = geometry.attributes.position;
  const curled = position.clone();
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
    const length=Math.hypot(x,y+.32);
    if (y>-.29 || length<.021) continue;
    const bend=MathUtils.smoothstep(length,.021,.116)*MathUtils.smoothstep(-y,.29,.325);
    const angle=3.65*bend;
    const radius=.026-z;
    curled.setXYZ(i,x*(1-.63*bend),
      MathUtils.lerp(y,-.335-radius*Math.sin(angle),Math.min(1,bend*3)),
      .026-radius*Math.cos(angle));
  }
  geometry.morphAttributes.position=[curled];
  arm.updateMorphTargets();
}
function sculpt(strokes: Stroke[], material: Material) {
  const cached = shapes.get(strokes);
  if (cached) return cached.clone();
  const size = 52, step = 5;
  const volume = new MarchingCubes(size, material, false, false, 16000);
  volume.isolation = 0;
  volume.field.fill(-100);
  for (const path of strokes) for (let i = 1; i < path.length; i++) {
    const [ax,ay,az,ar] = path[i-1], [bx,by,bz,br] = path[i];
    const dx = bx-ax, dy = by-ay, dz = bz-az;
    const length2 = dx*dx + dy*dy + dz*dz;
    const pad = Math.max(ar,br) + 10;
    const lo = (n: number) => Math.max(1, Math.floor((n-pad)/step));
    const hi = (n: number) => Math.min(size-2, Math.ceil((n+pad)/step));
    const x0 = lo(Math.min(ax,bx)-32), x1 = hi(Math.max(ax,bx)-32);
    const y0 = lo(340-Math.max(ay,by)), y1 = hi(340-Math.min(ay,by));
    const z0 = lo(130+Math.min(az,bz)), z1 = hi(130+Math.max(az,bz));
    for (let z=z0; z<=z1; z++) for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
      const u = 32+x*step-ax, v = 340-y*step-ay, w = z*step-130-az;
      const t = Math.min(1, Math.max(0, (u*dx+v*dy+w*dz)/length2));
      const d = ar+(br-ar)*t - Math.sqrt((u-dx*t)**2 + (v-dy*t)**2 + 1.45*(w-dz*t)**2);
      const k = x+size*(y+size*z), old = volume.field[k];
      const blend = Math.max(0, 1-Math.abs(old-d)/7);
      volume.field[k] = Math.max(old,d) + 1.75*blend*blend;
    }
  }
  volume.update();
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(volume.positionArray.slice(0,volume.count*3),3));
  shape.setAttribute("normal", new Float32BufferAttribute(volume.normalArray.slice(0,volume.count*3),3));
  volume.geometry.dispose();
  shapes.set(strokes, shape);
  return shape.clone();
}

export function handPose(side: number, pose: "open" | "leash" | "brush" | "palette", stretch: number, angle: number, palmY: number, material: Material) {
  const path = pose === "palette" ? paletteGrid : side < 0 ? left : pose === "leash" ? leash : pose === "brush" ? brush : right;
  const scale = 0.00084;
  const local = new Matrix4().makeTranslation(0,palmY,0)
    .multiply(new Matrix4().makeScale(1,stretch,1))
    .multiply(new Matrix4().makeRotationZ(-angle));
  if (pose === "palette") {
    local.multiply(new Matrix4().makeTranslation(-0.035,-0.020,0))
      .multiply(new Matrix4().makeScale(1/1500,1/1500,1/1500));
  } else {
    local.multiply(new Matrix4().makeScale(scale,scale/stretch,scale))
      .multiply(new Matrix4().makeTranslation(side < 0 ? 3 : 20,side < 0 ? -42 : -28,0));
  }
  return {
    geometry: sculpt(path,material).scale(130,130,130).applyMatrix4(local),
    grip: new Vector3(170-162,210-244,7).applyMatrix4(local),
  };
}
