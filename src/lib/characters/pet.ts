import {
  BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, MathUtils,
  Mesh, Vector3, type Material, type Object3D,
} from "three";
import petIds from "@/data/v2-pet-ghosts.json";

// Final new_tokenID values with orientation "Pet Ghost" in shuffle-source-map.json.
const pets = new Set(petIds);
export const hasPetGhost = (id?: number) => id !== undefined && pets.has(id);

function sheet() {
  const vertices: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const count = 64;
  const ringSize = count + 1;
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
    for (let i = 0; i <= count; i++) {
      const a = Math.PI + 2 * Math.PI * i / count;
      const fold = Math.cos(8 * a + fall * 0.7);
      const r = radius * (1 + 0.095 * fold * fall);
      const hem = 0.011 * Math.sin(8 * a) + 0.005 * Math.sin(3 * a);
      vertices.push(r * Math.sin(a) + 0.027 * fall ** 2,
        height + hem * fall ** 3, r * Math.cos(a) - 0.025 * fall ** 2);
      uvs.push(i / count, MathUtils.clamp((height + 0.124) / 0.259, 0, 1));
      const valley = 1 - MathUtils.smoothstep(fold, -0.95, -0.45);
      const shade = j >= 11 ? 1 : fall * (0.12 + 0.16 * (1 - fold) + 0.28 * valley);
      colors.push(...white.clone().lerp(ink, shade).toArray());
      // The duplicate UV endpoint closes the last quad. Starting another
      // quad here would read past the final ring and invalidate the draw.
      if (!j || i === count) continue;
      const k = j * ringSize + i;
      indices.push(k - ringSize, k, k + 1, k - ringSize, k + 1, k - ringSize + 1);
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geo.setAttribute("petUv", new Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addPetSpots(material: Material) {
  const previousOnBeforeCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previousOnBeforeCompile.call(material, shader, renderer);
    const replaceChunk = (source: string, chunk: string, replacement: string, stage: string) => {
      const updated = source.replace(chunk, replacement);
      if (updated === source) throw new Error(`Pet Ghost spots require the ${stage} shader chunk.`);
      return updated;
    };
    shader.vertexShader = replaceChunk(shader.vertexShader, "#include <common>",
      "#include <common>\nattribute vec2 petUv;\nvarying vec2 vPetUv;", "vertex common");
    shader.vertexShader = replaceChunk(shader.vertexShader, "#include <begin_vertex>",
      "#include <begin_vertex>\nvPetUv = petUv;", "vertex begin");
    shader.fragmentShader = replaceChunk(shader.fragmentShader, "#include <common>", `#include <common>
        varying vec2 vPetUv;
        float petHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float petSpots(vec2 uv) {
          vec2 grid = uv * vec2(80.0, 112.0);
          vec2 cell = floor(grid);
          vec2 local = fract(grid);
          float spots = 0.0;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec2 neighbor = vec2(float(x), float(y));
              vec2 seed = cell + neighbor;
              float present = step(0.996, petHash(seed));
              vec2 jitter = vec2(
                petHash(seed + vec2(17.23, 41.71)),
                petHash(seed + vec2(73.19, 29.13))
              );
              vec2 delta = neighbor + jitter - local;
              float radius = mix(0.16, 0.36, petHash(seed + vec2(11.9, 91.7)));
              float spot = 1.0 - smoothstep(radius - 0.09, radius + 0.09, length(delta));
              spots = max(spots, spot * present);
            }
          }
          return spots;
        }
        // Tapered pencil strokes and occasional retraces, anchored to the cloth.
        float petSketch(vec2 uv) {
          vec2 grid = uv * vec2(10.0, 5.0);
          vec2 cell = floor(grid);
          float choice = petHash(cell + 7.0);
          float tilt = petHash(cell + 17.0) * 2.0 - 1.0;
          float size = petHash(cell + 43.0);
          vec2 p = fract(grid) - 0.5 - vec2(tilt, size - 0.5) * 0.12;
          float along = p.y / (0.13 + 0.19 * size);
          float taper = max(0.0, 1.0 - along * along);
          float d = p.x + tilt * p.y * 0.48 + 0.016 * sin(4.0 * along + choice * 8.0);
          float aa = clamp(0.5 * fwidth(d), 0.008, 0.14);
          float width = 0.026 * taper;
          float stroke = smoothstep(-aa, aa, d + width) - smoothstep(-aa, aa, d - width);
          float echo = d - 0.083 + p.y * 0.11;
          float pair = smoothstep(-aa, aa, echo + width * 0.65)
                     - smoothstep(-aa, aa, echo - width * 0.65);
          return step(0.6, choice) * max(stroke, pair * step(0.84, choice));
        }
      `, "fragment common");
    shader.fragmentShader = replaceChunk(shader.fragmentShader, "#include <color_fragment>", `#include <color_fragment>
        float face = (1.0 - smoothstep(0.11, 0.16, abs(vPetUv.x - 0.5)))
                   * smoothstep(0.39, 0.44, vPetUv.y);
        float marks = max(petSpots(vPetUv), petSketch(vPetUv) * 0.92);
        marks *= (1.0 - face) * (1.0 - smoothstep(0.84, 0.96, vPetUv.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.002, 0.0015, 0.001), marks);
      `, "fragment color");
  };
  material.needsUpdate = true;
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

export function attachPet(owner: Object3D, body: Object3D, arm: Object3D, face: Object3D,
  material: Material, pinch: Vector3, leashMaterial: Material) {
  addPetSpots(material);
  const pet = new Mesh(sheet(), material);
  pet.name = "Pet Ghost";
  pet.add(face);
  const leash = cord(leashMaterial);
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
    grip.copy(pinch).applyMatrix4(arm.matrix).applyMatrix4(body.matrix);
    hem.set(-0.021, -0.1, 0).applyMatrix4(pet.matrix);
    leash.bend(grip, hem);
  };
}
