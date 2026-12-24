import {
  BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, MathUtils,
  Mesh, Vector3, type Material, type Object3D,
} from "three";
import petIds from "@/data/v2-pet-ghosts.json";

// Final new_tokenID values with orientation "Pet Ghost" in shuffle-source-map.json.
const pets = new Set(petIds);
export const hasPetGhost = (id?: number) => id !== undefined && pets.has(id);

function sheet() {
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const count = 64;
  const white = new Color("#fffcf6"), ink = new Color("#211c26");
  // Round crown, swept folds, rolled dark edge and recessed underside.
  const rings = [
    [0.135, 0], [0.131, 0.024], [0.119, 0.045], [0.099, 0.062],
    [0.075, 0.071], [0.04, 0.077], [0, 0.078], [-0.03, 0.076],
    [-0.062, 0.075], [-0.096, 0.079], [-0.12, 0.086], [-0.124, 0.086],
    [-0.121, 0.081], [-0.088, 0],
  ];
  rings.forEach(([height, radius], j) => {
    const fall = MathUtils.clamp(-height / 0.124, 0, 1);
    for (let i = 0; i < count; i++) {
      const a = 2 * Math.PI * i / count;
      const fold = Math.cos(8 * a + fall * 0.7);
      const r = radius * (1 + 0.095 * fold * fall);
      const hem = 0.011 * Math.sin(8 * a) + 0.005 * Math.sin(3 * a);
      vertices.push(r * Math.sin(a) + 0.027 * fall ** 2,
        height + hem * fall ** 3, r * Math.cos(a) - 0.025 * fall ** 2);
      const shade = j >= 11 ? 1 : fall * (0.14 - 0.14 * fold + (fold < -0.95 ? 0.45 : 0));
      colors.push(...white.clone().lerp(ink, shade).toArray());
      if (!j) continue;
      const k = j * count + i, next = j * count + (i + 1) % count;
      indices.push(k - count, k, next, k - count, next, next - count);
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// A reusable tubular cord. The two control points hang below the hand and hem.
function cord(material: Material) {
  const steps = 28, sides = 6;
  const geo = new BufferGeometry();
  const position = new Float32BufferAttribute(new Float32Array((steps + 1) * sides * 3), 3);
  position.setUsage(DynamicDrawUsage);
  const indices: number[] = [];
  for (let i = 0; i < steps * sides; i++) {
    const next = i % sides === sides - 1 ? i + 1 - sides : i + 1;
    indices.push(i, next, i + sides, next, next + sides, i + sides);
  }
  geo.setIndex(indices);
  geo.setAttribute("position", position);
  geo.setAttribute("color", new Float32BufferAttribute(new Float32Array(position.count * 3).fill(0.009), 3));
  const mesh = new Mesh(geo, material);
  mesh.name = "Pet leash";
  mesh.frustumCulled = false;
  function bend(start: Vector3, end: Vector3) {
    const drop = 0.17;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t, mix = t * t * (3 - 2 * t);
      const x = MathUtils.lerp(start.x, end.x, mix);
      const y = MathUtils.lerp(start.y, end.y, mix) - 3 * drop * t * u;
      const z = MathUtils.lerp(start.z, end.z, mix);
      const angle = Math.atan2(6*t*u*(end.y-start.y) - 3*drop*(1-2*t), 6*t*u*(end.x-start.x));
      for (let j = 0; j < sides; j++) {
        const a = 2 * Math.PI * j / sides, r = 0.0035 * Math.cos(a);
        position.setXYZ(i*sides+j, x-r*Math.sin(angle), y+r*Math.cos(angle), z+0.0035*Math.sin(a));
      }
    }
    position.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return { mesh, bend };
}

export function attachPet(owner: Object3D, body: Object3D, arm: Object3D, face: Object3D, material: Material) {
  const pet = new Mesh(sheet(), material);
  pet.name = "Pet Ghost";
  pet.add(face);
  const leash = cord(material);
  owner.add(pet, leash.mesh);
  const grip = new Vector3(), hem = new Vector3();
  let lag = 0;
  return (time: number, dt: number, stride: number, reduced: boolean, reset: boolean) => {
    const wave = reduced ? 0 : Math.sin(time * 2.6);
    lag = reduced || reset ? 0 : MathUtils.damp(lag, stride, 5, dt);
    pet.position.set(0.5 + wave * 0.012, 0.32 + wave * 0.027, -0.025 - lag * 0.21);
    pet.rotation.set(-lag * 0.14, -0.36 + wave * 0.09, -0.12 + wave * 0.07);
    arm.updateMatrix();
    body.updateMatrix();
    pet.updateMatrix();
    grip.set(0.009, -0.331, 0.014).applyMatrix4(arm.matrix).applyMatrix4(body.matrix);
    hem.set(-0.021, -0.1, 0).applyMatrix4(pet.matrix);
    leash.bend(grip, hem);
  };
}
