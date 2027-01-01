import {
  BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh,
  MeshBasicMaterial, MeshPhongMaterial, TubeGeometry, Vector3, type Texture,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createEyeMotion } from "./eyes";
import { createMouthGesture } from "./mouths";

// Midtones sampled from the original layers. Also used behind transparent
// flecks and at the silhouette where mipmaps include pixels outside the art.
const sheetColors = {
  "24K": "#ae8b57", Artistic: "#ad4d49", Bloody: "#dac4a1", "Cocoa Brown": "#98644d",
  "Cool Blue": "#365ca4", "Coral Pink": "#f68379", "Dirty Cream": "#ead0a8",
  "Glitch White": "#fefdfd", Green: "#345e39", Lavender: "#beb6e9", Metallic: "#9b9697",
  "Navy Blue": "#1c3f5a", "Orange Patch": "#f97e0c", Red: "#d13931", "Tie Dye": "#c8b49e",
  Yellow: "#fbfa03",
};
type Finish = keyof typeof sheetColors;

function finishFor(name: string | undefined, id?: number): Finish | undefined {
  if (name && Object.hasOwn(sheetColors, name)) return name as Finish;
  // Junior's charcoal cloak isn't one of the Basic Hands sheets.
  if (id === 675) return undefined;
  if (id === 484) return "Cool Blue";
  if (id === 288) return "Lavender";
  return "Dirty Cream";
}

type Vertex = [x: number, y: number, z: number, pixelX: number, pixelY: number, shade: number,
  foldPhase: number, aboveEdge: number, strokeLength: number];

// Texture coordinates are specified on the 2000px generator frame. The WebPs
// omit empty margins. Front and back meet at the same texels on each side.
function fabric(rows: number, sides: number, vertex: (row: number, angle: number) => Vertex) {
  const positions: number[] = [], uv: number[] = [], colors: number[] = [], indices: number[] = [];
  const folds: number[] = [];
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < sides; i++) {
      const [x, y, z, px, py, shade, phase, edge, length] = vertex(row, i * 2 * Math.PI / sides);
      // Periodic coordinates keep each stroke continuous over the rear seam.
      folds.push(Math.sin(phase), Math.cos(phase), edge, length);
      positions.push(x, y, z);
      uv.push((px - 500) / 960, 1 - (py - 250) / 1344);
      colors.push(shade, shade, shade);
      if (!row) continue;
      const v = row * sides + i, next = row * sides + (i + 1) % sides;
      indices.push(v - sides, next - sides, v, v, next - sides, next);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geo.setAttribute("foldInk", new Float32BufferAttribute(folds, 4));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const crownStart = Math.asin(0.03 / 0.306);
const crownRadius = 0.184 / Math.cos(crownStart);
export function crownRadiusAt(y: number) {
  return crownRadius * Math.sqrt(Math.max(0, 1 - ((y - 0.84) / 0.306) ** 2));
}

// The drawing's center moves from pixel 965 at the temples to 981 at the tip.
export function crownOffsetAt(y: number) {
  return 0.018 * MathUtils.clamp((y - 0.87) / 0.276, 0, 1) ** 2;
}

const cloakSides = 96;

function cloak(junior: boolean) {
  // Height, radius, source row, source left/right and brightness. Turn the
  // bottom edge inward to expose a dark lining under the ragged hem.
  const profile = [
    [0.423, 0.205, 1240, 699, 1310, 0.12],
    [0.336, 0.248, 1330, 719, 1294, 0.19],
    [0.315, 0.263, 1350, 721, 1300, 0.045],
    [0.320, 0.269, 1344, 718, 1304, 0.055],
    [0.329, 0.272, 1330, 720, 1311, 0.76],
    [0.365, 0.263, 1280, 723, 1340, 1],
    [0.415, 0.252, 1210, 728, 1328, 1],
    [0.505, 0.235, 1090, 733, 1286, 1],
    [0.575, 0.218, 985, 728, 1236, 1],
    [0.666, 0.207, 874, 749, 1198, 1],
    [0.742, 0.194, 773, 764, 1182, 1],
    [0.810, 0.19, 677, 778, 1160, 1],
    [0.87, 0.184, 596, 800, 1130, 1],
  ];
  // Sample an elliptical dome at equal angles so the crown stays smooth
  // even close to the pole. Keep the generator's original image landmarks.
  const artRows = [
    [0.87, 596, 800, 1130], [0.931, 514, 825, 1116], [0.986, 441, 846, 1095],
    [1.033, 390, 868, 1070], [1.076, 343, 901, 1048], [1.111, 318, 923, 1037],
    [1.14, 305, 951, 1011], [1.146, 300, 981, 981],
  ];
  for (let i = 1; i <= 28; i++) {
    const angle = MathUtils.lerp(crownStart, Math.PI / 2, i / 28);
    const y = i === 28 ? 1.146 : 0.84 + 0.306 * Math.sin(angle);
    const radius = i === 28 ? 0 : crownRadiusAt(y);
    const j = artRows.findIndex(row => row[0] >= y);
    const a = artRows[j - 1], b = artRows[j];
    const t = (y - a[0]) / (b[0] - a[0]);
    profile.push([y, radius, ...[1, 2, 3].map(k => MathUtils.lerp(a[k], b[k], t)), 1]);
  }
  if (junior) profile.splice(11);
  const geometry = fabric(profile.length, cloakSides, (row, a) => {
    const [height, radius, py, left, right, shade] = profile[row];
    const x = Math.sin(a), z = Math.cos(a);
    const drape = 1 - MathUtils.smoothstep(height, 0.32, 0.84);
    const edge = row <= 4 ? 1 : 1 - MathUtils.smoothstep(height, 0.32, 0.55);
    const phase = 9 * a + height * 2.1;
    const crease = Math.cos(phase) + 0.54 * Math.sin(5 * a);
    // Two uneven gathers frame the face and release into the shoulders.
    // Fade before the headband and keep the separate hood profile intact.
    const gather = junior ? 0 : MathUtils.smoothstep(height, 0.505, 0.78)
      * (1 - MathUtils.smoothstep(height, 0.82, 0.965));
    const leftFold = a + 1.04 + 0.14 * Math.sin(13 * height);
    const rightFold = a - 1.16 + 0.11 * Math.sin(17 * height);
    const fold = gather * (
      0.011 * Math.exp(24 * (Math.cos(leftFold - 0.29) - 1))
      - 0.016 * Math.exp(65 * (Math.cos(leftFold) - 1))
      + 0.007 * Math.exp(19 * (Math.cos(rightFold + 0.34) - 1))
      - 0.012 * Math.exp(46 * (Math.cos(rightFold) - 1))
      + 0.006 * Math.sin(5 * a + 6 * height) * (1 - z) * 0.5
    );
    const r = radius * (1 + drape * (0.056 * crease - 0.014 * Math.cos(18 * a + height * 4.2))) + fold;
    const tear = 0.017 * Math.sin(12 * a) + 0.011 * Math.cos(23 * a) - 0.035 * Math.max(0, Math.sin(7 * a)) ** 8;
    const hem = 0.071 * x + tear - 0.027 * Math.max(0, -z);
    // Keep dark outer ink from wrapping around the cloak's front/back seams.
    const artX = (x + 1) / 2;
    const px = MathUtils.lerp(left, right, MathUtils.lerp(0.06, 0.94, artX));
    return [
      x * r * (1 + 0.1 * drape) + crownOffsetAt(height),
      junior ? height - 0.205 * edge + edge * (tear * 1.7 + 0.023 * Math.cos(16*a)) : height + edge * hem,
      z * r * 0.87 - drape * 0.034,
      px, py - edge * (92 * x + 18 * Math.sin(3 * x)),
      shade * (1 + drape * 0.11 * crease),
      phase, row < 4 ? -0.01 : height - 0.329,
      0.208 + 0.083 * Math.sin(4 * a + 1.2) + 0.05 * Math.cos(3 * a),
    ];
  });
  const positions = geometry.getAttribute("position");
  // All coincident vertices at the pole share one upward normal.
  for (let i = positions.count - cloakSides; i < positions.count; i++) {
    geometry.attributes.normal.setXYZ(i, 0, 1, 0);
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [0, Math.PI / 2].map(phase => {
    const offsets: number[] = [];
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const weight = 1 - MathUtils.smoothstep(y, 0.38, 0.91);
      const falloff = weight * weight;
      const wave = phase + x * 9 + z * 5;
      offsets.push(
        0.012 * falloff * Math.sin(wave),
        0.005 * falloff * Math.cos(wave),
        0.018 * falloff * Math.cos(wave),
      );
    }
    return new Float32BufferAttribute(offsets, 3);
  });
  return geometry;
}

// Sparse loose ends from #626. Each stroke starts at a torn tip on the
// bottom rim (row 2), with sideways offsets and drops in millimetres.
function hemThreads(cloth: BufferGeometry) {
  function thread(tip: number, ...points: [number, number][]) {
    const index = 2 * cloakSides + tip;
    const root = new Vector3().fromBufferAttribute(cloth.attributes.position, index);
    // Some tips on Junior's longer robe already brush the floor.
    if (root.y < 0.045) return;
    const scale = Math.min((root.y - 0.025) / 0.09, 1);
    const curve = new CatmullRomCurve3([root, ...points.map(([x, drop], i) =>
      new Vector3(x, -drop, 4 * Math.sin(i + tip)).multiplyScalar(scale * 0.001).add(root))]);
    const strand = new TubeGeometry(curve, 16, 0.0018, 5, false);
    const { position, normal, uv } = strand.attributes;
    for (let i = 0; i < position.count; i++) {
      const taper = 0.0014 * uv.getX(i) ** 4;
      position.setXYZ(i, position.getX(i) - taper * normal.getX(i),
        position.getY(i) - taper * normal.getY(i), position.getZ(i) - taper * normal.getZ(i));
    }
    // Copy the exact movement of this hem vertex. Only the free end drifts.
    strand.morphTargetsRelative = true;
    strand.morphAttributes.position = cloth.morphAttributes.position!.map((offset, phase) => {
      const delta = new Float32BufferAttribute(new Float32Array(position.count * 3), 3);
      for (let i = 0; i < position.count; i++) {
        const drift = 0.005 * scale * uv.getX(i) ** 2;
        delta.setXYZ(i, offset.getX(index) + drift * Math.sin(tip + phase * Math.PI / 2),
          offset.getY(index), offset.getZ(index) + drift * Math.cos(tip + phase * Math.PI / 2));
      }
      return delta;
    });
    return strand;
  }
  const geometry = mergeGeometries([
    thread(72, [4, 9], [-1, 24], [4, 50], [1, 72], [4, 82]),
    thread(72, [-2, 12], [8, 29], [14, 45]),
    thread(86, [1, 9], [-2, 18]),
    thread(94, [2, 12], [12, 17], [15, 24]),
    thread(14, [4, 20], [3, 37], [11, 45]),
    thread(14, [4, 21], [12, 29]),
    thread(23, [-2, 13], [7, 25], [4, 39], [7, 51]),
    thread(23, [6, 14], [-4, 35], [-3, 48]),
    thread(39, [-2, 14], [5, 27], [3, 34]),
    thread(53, [1, 9], [-6, 18], [-9, 32]),
  ].filter((strand): strand is TubeGeometry => !!strand));
  return geometry;
}

function sleeve(side: number, tieDye = false) {
  // Follow the diagonal cut of each sleeve, from the turned cuff to the shoulder.
  const profile = [
    [-0.158, 0.048, 0.13], [-0.204, 0.077, 0.08], [-0.208, 0.085, 0.045],
    [-0.201, 0.088, 0.66], [-0.189, 0.085, 1], [-0.115, 0.074, 1],
    [-0.048, 0.069, 1], [0.014, 0.065, 1], [0.067, 0.054, 1], [0.12, 0.015, 1],
  ];
  return fabric(profile.length, 40, (row, a) => {
    const [height, radius, shade] = profile[row];
    const u = Math.sin(a);
    const t = MathUtils.clamp((height + 0.208) / 0.328, 0, 1);
    const phase = 5 * a + 2 * t - Math.PI / 2;
    const r = radius * (1 + 0.06 * Math.cos(phase));
    const center = side < 0 ? MathUtils.lerp(650, 818, t) : MathUtils.lerp(1297, 1112, t);
    const artOffset = tieDye && side < 0 ? -u : u;
    return [
      u * r, height + 0.004 * Math.sin(3 * a), Math.cos(a) * r,
      center + u * (54 - 26 * t), 966 - 308 * t + artOffset * 36, shade,
      phase, row < 3 ? -0.01 : height + 0.201, 0.095 + 0.042 * Math.sin(2 * a + side),
    ];
  });
}

// Insane Colors has two long rainbow strands and a separate painted drop
// centered at (144, 554) in the 448 × 592 mouth layer.
const rainbowDrool = `
  vec2 sizePx = vec2(448.0, 592.0);
  vec2 pixel = mouthUV * sizePx;
  float moving = step(0.0, droolTime);
  float clockSec = max(0.0, droolTime);
  float phase = fract(clockSec / 3.7);
  float left = 1.0 - smoothstep(12.0, 23.0, abs(pixel.x - 107.0));
  float right = 1.0 - smoothstep(12.0, 23.0, abs(pixel.x - 356.0));
  float center = 1.0 - smoothstep(10.0, 17.0, abs(pixel.x - 144.0));
  float grow = smoothstep(0.12, 0.67, phase);
  float release = smoothstep(0.67, 0.76, phase);
  float stretch = left * (9.0 + 16.0 * sin(clockSec * 2.1))
                + right * (11.0 + 19.0 * sin(clockSec * 1.6 + 1.2))
                + center * 24.0 * (grow - release);
  vec2 source = pixel;
  source.y -= moving * stretch * smoothstep(446.0, 492.0, pixel.y);
  vec4 mouth = faceLayer(mouthArt, vec2(source.x / sizePx.x, 1.0 - source.y / sizePx.y));
  // Lift the loose drop out of the original so it appears only once.
  mouth.a *= 1.0 - moving * (1.0 - smoothstep(12.0, 18.0, abs(source.x - 144.0)))
                       * smoothstep(513.0, 527.0, source.y);
  float fall = smoothstep(0.67, 0.95, phase);
  float tip = 482.0 + 29.0 * grow + 185.0 * fall * fall;
  float scaleY = 0.45 + 0.55 * grow + 0.15 * fall;
  vec2 delta = vec2(pixel.x - 144.0 - 3.0 * fall, (pixel.y - tip) / scaleY);
  vec2 drop = (vec2(144.0, 554.0) + delta) / sizePx;
  vec4 bead = faceLayer(mouthArt, vec2(drop.x, 1.0 - drop.y));
  float visible = moving * smoothstep(0.18, 0.47, phase) * (1.0 - smoothstep(0.86, 0.95, phase));
  bead.a *= visible * (1.0 - smoothstep(10.0, 16.0, abs(delta.x)))
                    * (1.0 - smoothstep(23.0, 29.0, abs(delta.y)));
  mouth.rgb = mix(mouth.rgb, bead.rgb, bead.a / max(0.001, bead.a + mouth.a * (1.0 - bead.a)));
  mouth.a += bead.a * (1.0 - mouth.a);
`;

// Knuckles and tips in the Creeper layer, from the inside out on each hand.
const fingers = [
  [143,269,158,295], [113,278,130,306], [90,275,103,308], [65,258,66,287],
  [325,278,313,308], [357,282,344,312], [381,272,370,311], [400,253,400,280],
];
const creeperMouth = `
  vec2 fingerPx = mouthUV * vec2(448.0,592.0);
  vec2 pull = vec2(0.0);
  if (fingerPx.y > 220.0 && fingerPx.y < 330.0 && abs(fingerPx.x-226.0) > 43.0) {
    ${fingers.map(([x,y,tx,ty],i) => `{
      vec2 joint = vec2(${x}.0,${y}.0);
      vec2 bone = vec2(${tx-x}.0,${ty-y}.0);
      vec2 offset = fingerPx - joint;
      float along = clamp(dot(offset,bone)/dot(bone,bone),0.0,1.0);
      float radius = length(offset - bone*along);
      float influence = 1.0-smoothstep(6.0,16.0,radius);
      // The middle joint lifts first, then the tip hooks toward the lip.
      float bend = fingerCurl[${i}] * influence;
      pull += bend * vec2(${i < 4 ? "-1.0" : "1.0"} * (2.2-6.0*along), 3.0+8.0*along);
    }`).join("\n")}
  }
  vec2 source = (fingerPx + pull) / vec2(448.0,592.0);
  vec4 mouth = faceLayer(mouthArt,vec2(source.x,1.0-source.y));
`;

// All colors use the same cut. Keep CPU templates only, never shared GPU
// buffers, materials or morph weights that an outgoing avatar can dispose.
const patterns = new Map<boolean,{cloth:BufferGeometry; threads:BufferGeometry}>();
function sheetGeometry(junior: boolean) {
  let pattern = patterns.get(junior);
  if (!pattern) {
    const cloth = cloak(junior);
    pattern = {cloth,threads:hemThreads(cloth)};
    patterns.set(junior,pattern);
  }
  return {cloth:pattern.cloth.clone(),threads:pattern.threads.clone()};
}

export function createSheet(name?: string, id?: number, eyes?: string, mouth?: string) {
  const eyeArt = { value: null as Texture | null };
  const eyeMotion = createEyeMotion(eyes);
  const gesture = createMouthGesture(mouth, eyes);
  const drools = mouth === "Insane Colors";
  const curls = mouth === "Creeper";
  const fingerCurl = { value: new Float32Array(8) };
  let gripTime = 0;
  const droolTime = { value: -1 };
  const mouthArt = { value: null as Texture | null };
  const finish = finishFor(name, id);
  const gold = finish === "24K";
  const sheen = gold || finish === "Metallic";
  const glitchWrapFade = finish === "Glitch White"
    ? `
      // Carry only the colored print around the back. Leave the source
      // drawing's front-facing gray shadows and outlines on the front.
      float chroma = max(paint.r,max(paint.g,paint.b)) - min(paint.r,min(paint.g,paint.b));
      float colorInk = smoothstep(0.018,0.09,chroma);
      float originalAlpha = paint.a;
      if (clothPosition.y > 0.3) paint.a *= smoothstep(0.0, 0.11, clothPosition.z);
      paint.a = mix(paint.a,originalAlpha,colorInk);
    `
    : "";
  const material = new MeshPhongMaterial({
    color: new Color(finish ? sheetColors[finish] : "#383540"),
    side: DoubleSide, vertexColors: true, shininess: sheen ? 72 : 10,
    specular: gold ? "#edb453" : sheen ? "#b9c6dc" : "#191713",
  });
  material.customProgramCacheKey = () => `sheet-${finish}-${eyes}-${mouth}`;
  material.onBeforeCompile = shader => {
    // Project only onto the front of the curved sheet. The sleeve geometry
    // shares this material but its local height never reaches the face.
    shader.uniforms.eyeArt = eyeArt;
    shader.uniforms.sketchSeed = { value: (id ?? 0) * 0.137 };
    Object.assign(shader.uniforms, eyeMotion.uniforms);
    shader.uniforms.mouthArt = mouthArt;
    if (gesture) shader.uniforms.mouthGesture = gesture.uniform;
    if (drools) shader.uniforms.droolTime = droolTime;
    if (curls) shader.uniforms.fingerCurl = fingerCurl;
    shader.vertexShader = "attribute vec4 foldInk; varying vec4 ink; varying vec3 clothPosition;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nclothPosition = position; ink = foldInk;");
    shader.fragmentShader = `
      varying vec4 ink;
      varying vec3 clothPosition;
      uniform sampler2D eyeArt;
      uniform float sketchSeed;
      uniform float eyeBlink[7];
      uniform float eyeRotation;
      uniform float eyeGlance;
      uniform sampler2D mouthArt;
      ${gesture?.shader ?? ""}
      ${drools ? "uniform float droolTime;" : ""}
      ${curls ? "uniform float fingerCurl[8];" : ""}

      // Sample with continuous derivatives, even across the face boundary.
      // Faded mip levels can otherwise smear a crop's edge down the cloth.
      vec4 faceLayer(sampler2D art, vec2 uv) {
        vec4 layer = texture2D(art, uv);
        vec2 margin = min(uv, 1.0 - uv);
        vec2 coverage = smoothstep(vec2(0.0), max(fwidth(uv), vec2(0.0001)), margin);
        layer.a *= coverage.x * coverage.y;
        return layer;
      }

      // A pixel-wide transition keeps tapered strokes readable at orbit distance.
      float pen(float d, float width) {
        float aa = max(0.0001, 0.55 * fwidth(d));
        return smoothstep(-aa, aa, d + width) - smoothstep(-aa, aa, d - width);
      }
      float sheetHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float sheetSpots(vec2 uv) {
        vec2 grid = uv * vec2(80.0, 112.0);
        vec2 cell = floor(grid);
        vec2 local = fract(grid);
        float spots = 0.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 neighbor = vec2(float(x), float(y));
            vec2 seed = cell + neighbor;
            float present = step(0.996, sheetHash(seed));
            vec2 jitter = vec2(
              sheetHash(seed + vec2(17.23, 41.71)),
              sheetHash(seed + vec2(73.19, 29.13))
            );
            vec2 delta = neighbor + jitter - local;
            float radius = mix(0.07, 0.2, sheetHash(seed + vec2(11.9, 91.7)));
            float spot = 1.0 - smoothstep(radius - 0.035, radius + 0.035, length(delta));
            spots = max(spots, spot * present);
          }
        }
        return spots;
      }
      // Scatter short pen marks around the resting cloth so the pattern
      // follows the folds without sliding as the ghost moves or turns.
      float sketchMarks() {
        bool sleeve = clothPosition.y < 0.2;
        float columns = sleeve ? 6.0 : 13.0;
        float angle = atan(clothPosition.x, clothPosition.z + 0.000001);
        vec2 grid = vec2((angle / 6.2831853 + 0.5) * columns,
                         clothPosition.y * (sleeve ? 12.0 : 9.0));
        vec2 cell = floor(grid);
        cell.x = mod(cell.x, columns);
        cell += vec2(sketchSeed, sleeve ? 19.0 : 0.0);
        float choice = sheetHash(cell);
        float tilt = sheetHash(cell + 17.0) * 2.0 - 1.0;
        float lengthScale = sheetHash(cell + 43.0);
        vec2 p = fract(grid) - 0.5 - vec2(tilt, lengthScale - 0.5) * 0.12;
        float along = p.y / (0.12 + 0.19 * lengthScale);
        float taper = max(0.0, 1.0 - along * along);
        float d = p.x + tilt * p.y * 0.58 + 0.016 * sin(4.0 * along + choice * 8.0);
        float mark = pen(d, 0.021 * taper);
        float pair = pen(d - 0.069 + p.y * 0.11, 0.015 * taper)
                   * (1.0 - smoothstep(0.4, 0.8, abs(along + 0.2)));
        mark = max(mark, pair * step(0.81, choice));
        float fabric = smoothstep(0.01, 0.045, ink.z);
        // Keep the front of the hood and the animated mouth clear.
        float face = smoothstep(0.01, 0.09, clothPosition.z)
                   * smoothstep(0.48, 0.62, clothPosition.y)
                   * (1.0 - smoothstep(0.13, 0.18, abs(clothPosition.x)));
        float top = 1.0 - smoothstep(1.03, 1.12, clothPosition.y);
        return mark * step(0.57, choice) * fabric * top * (1.0 - face)
             * (1.0 - smoothstep(0.30, 0.38, abs(p.x)));
      }
      float foldLines() {
        float h = ink.z;
        float t = clamp(h / ink.w, 0.0, 1.0);
        float valley = 1.0 - smoothstep(-0.78, -0.35, ink.y);
        float seed = dot(clothPosition.xz, vec2(23.0, 39.0)) + ink.w * 47.0;
        float drag = sin(h * 61.0 + seed);
        float skip = sin(h * 187.0 - seed * 1.7);
        float weight = 0.92 + 0.34 * sin(h * 47.0 - seed) + 0.16 * skip;
        float d = ink.x + 0.075 * drag + 0.031 * skip;
        float smallRightHemFold = smoothstep(0.025, 0.06, clothPosition.x)
                                * (1.0 - smoothstep(0.075, 0.11, clothPosition.x))
                                * smoothstep(0.33, 0.37, clothPosition.y)
                                * (1.0 - smoothstep(0.42, 0.46, clothPosition.y))
                                * smoothstep(0.02, 0.12, clothPosition.z);
        float stroke = pen(d, weight * (0.17 + 0.08 * smallRightHemFold) * (1.0 - t * t));
        float echo = pen(d - 0.36 - 0.12 * t + 0.052 * skip, 0.064 * weight)
                   * (1.0 - smoothstep(0.12, 0.62, t)) * smoothstep(-0.7, 0.1, drag);
        float hatch = pen(sin(185.0 * h + 3.5 * d), 0.25)
                    * smoothstep(0.02, 0.22, d) * (1.0 - smoothstep(0.32, 0.56, d))
                    * (1.0 - smoothstep(0.025, 0.078, h));
        float hem = pen(h - 0.001 + 0.0015 * skip, 0.005 * weight);
        // Short inward strokes where the sleeves gather against the body.
        float side = abs(clothPosition.x);
        float shoulder = pen(side - 0.166 + 0.24 * (h - 0.39) + 0.002 * drag, 0.0022 * weight)
                       * smoothstep(0.27, 0.34, h) * (1.0 - smoothstep(0.405, 0.46, h));
        float folds = valley * max(stroke, max(echo, hatch));
        return max(0.35 * shoulder, max(hem, folds)) * smoothstep(-0.01, 0.0, h);
      }
    ` + shader.fragmentShader;
    // Preserve ink and paint in dim rooms. Source transparency belongs to
    // the flat layer, not the 3D silhouette or the camera's close-up fade.
    // Resolve yarn only when it spans several pixels. The integer number of
    // threads around a ring keeps the weave continuous across the rear seam.
    if (!sheen) shader.fragmentShader = shader.fragmentShader
      .replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        vec3 clothNormal = normal;
        float sleeve = 1.0 - step(0.2, clothPosition.y);
        float circumference = mix(156.0, 50.0, sleeve);
        float azimuth = atan(clothPosition.x, clothPosition.z + 0.000001);
        vec2 yarn = vec2(azimuth * circumference, clothPosition.y * 880.0);
        vec3 clothPixel = fwidth(clothPosition);
        float footprint = max(clothPixel.y * 140.0, length(clothPixel.xz) * circumference /
          (6.2831853 * max(length(clothPosition.xz), 0.02)));
        float detail = 1.0 - smoothstep(0.21, 0.47, footprint);
        float warp = cos(yarn.x + 0.18*sin(yarn.y));
        float weft = cos(yarn.y + 0.18*sin(yarn.x));
        float grain = (warp + weft + 0.5*warp*weft) * detail;
        float crease = (1.0 - smoothstep(-0.97, -0.25, ink.y))
          * (1.0 - smoothstep(0.0, ink.w, max(ink.z,0.0)));
        float relief = 0.000085 * grain - 0.0028 * crease;
        // Surface gradient of the height field in view space. Preserve the
        // smooth silhouette normal for the hand-drawn ink pass.
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 bx = cross(dy,normal), by = cross(normal,dx);
        float det = dot(dx,bx);
        vec3 slope = bx*dFdx(relief) + by*dFdy(relief);
        normal = normalize(normal - sign(det)*slope/max(abs(det),1e-10));
        diffuseColor.rgb *= 1.0 + grain*0.022 - crease*0.115;
      `)
      .replace("#include <opaque_fragment>", `
        normal = clothNormal;
        float nap = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        outgoingLight += diffuseColor.rgb * 0.12 * nap * nap;
        #include <opaque_fragment>
      `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      #ifdef USE_MAP
        vec2 paintUv = vMapUv;
        ${finish === "Orange Patch" ? `
          float orangeBlueFront = smoothstep(0.23, 0.245, paintUv.y)
                                * (1.0 - smoothstep(0.30, 0.315, paintUv.y))
                                * smoothstep(0.395, 0.405, paintUv.x)
                                * (1.0 - smoothstep(0.475, 0.485, paintUv.x))
                                * smoothstep(0.10, 0.16, clothPosition.z);
          paintUv.x = mix(paintUv.x, 0.30 + (paintUv.x - 0.44) * 1.25, orangeBlueFront);
          float orangeBlueSource = smoothstep(0.23, 0.245, paintUv.y)
                                 * (1.0 - smoothstep(0.30, 0.315, paintUv.y))
                                 * smoothstep(0.23, 0.245, paintUv.x)
                                 * (1.0 - smoothstep(0.36, 0.375, paintUv.x))
                                 * (1.0 - smoothstep(0.10, 0.16, clothPosition.z));
          paintUv.x = mix(paintUv.x, 0.46, orangeBlueSource);
        ` : ""}
        vec4 paint = texture2D(map, paintUv);
        ${glitchWrapFade}
        diffuseColor.rgb = mix(diffuseColor.rgb, paint.rgb, paint.a);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.002, 0.0015, 0.001), sheetSpots(vMapUv) * paint.a);
      #endif
      // Shift both crops and their clipping bounds together on the taller hood.
      float faceY = clothPosition.y - 0.035;
      vec2 eyeUV = vec2(0.49 + clothPosition.x / 0.32, (faceY - 0.73) / 0.27);
      ${gesture && !mouth ? `
        vec2 combinedUV = expressMouth(vec2(eyeUV.x,1.0-eyeUV.y));
        eyeUV = vec2(combinedUV.x,1.0-combinedUV.y);
      ` : ""}
      ${eyeMotion.shader}
      // Both layers share the generator frame. The mouth crop extends
      // farther down the sheet to include the drips on Insane Colors.
      vec2 frame = vec2(780.0, 380.0) + vec2(eyeUV.x, 1.0 - eyeUV.y) * vec2(384.0, 416.0);
      vec2 mouthUV = (frame - vec2(752.0, 528.0)) / vec2(448.0, 592.0);
      ${gesture && mouth ? "mouthUV = expressMouth(mouthUV);" : ""}
      ${drools ? rainbowDrool : curls ? creeperMouth : "vec4 mouth = faceLayer(mouthArt, vec2(mouthUV.x, 1.0 - mouthUV.y));"}
      if (clothPosition.z > 0.0 && faceY > ${drools ? "0.42" : "0.51"} && faceY < 1.0) {
        diffuseColor.rgb = mix(diffuseColor.rgb, eyes.rgb, eyes.a);
        diffuseColor.rgb = mix(diffuseColor.rgb, mouth.rgb, mouth.a);
      }
    `).replace("#include <opaque_fragment>", `
      outgoingLight = outgoingLight * 0.88 + diffuseColor.rgb * 0.18;
      float rim = abs(dot(normal, normalize(vViewPosition)));
      outgoingLight *= mix(0.88, 1.0, smoothstep(0.035, 0.23, rim));
      if (!gl_FrontFacing) outgoingLight *= 0.9;
      outgoingLight = mix(outgoingLight, vec3(0.001, 0.0007, 0.0015), max(foldLines(), sketchMarks()));
      float inkFacing = abs(dot(normalize(normal), normalize(vViewPosition)));
      float inkOutline = 1.0 - smoothstep(0.08, 0.24, inkFacing);
      // The sleeves already have drawn edges; outlining them again darkens the overlaps.
      inkOutline *= step(0.2, clothPosition.y);
      outgoingLight = mix(outgoingLight, vec3(0.001, 0.0008, 0.001), inkOutline);
      #include <opaque_fragment>
    `);
  };
  const pattern = sheetGeometry(id===675);
  const mesh = new Mesh(pattern.cloth, material);
  mesh.name = finish ?? "Charcoal";
  const threads = new Mesh(pattern.threads, new MeshBasicMaterial({ color: "#080607" }));
  threads.name = "Loose hem threads";
  threads.morphTargetInfluences = mesh.morphTargetInfluences;
  mesh.add(threads);
  return {
    mesh,
    threads,
    material,
    eyeArt,
    updateFace(dt: number, reduced: boolean) {
      eyeMotion.update(dt, reduced);
      gesture?.update(dt, reduced);
      if (curls) {
        gripTime = reduced ? 0 : gripTime + Math.min(dt, 0.1);
        for (let i = 0; i < fingers.length; i++) {
          const right = i >= 4;
          const delay = (right ? 1.55 : 0.38) + (i % 4) * 0.105;
          const t = gripTime % (right ? 4.1 : 3.3) - delay;
          const grip = MathUtils.smoothstep(t, 0, 0.32) * (1 - MathUtils.smoothstep(t, 0.46, 1.06));
          fingerCurl.value[i] = grip * (i % 4 === 3 ? 0.56 : 1);
        }
      }
      if (drools) droolTime.value = reduced ? -1 : Math.max(0, droolTime.value) + Math.min(dt, 0.1);
    },
    mouthArt,
    mouthUrl: mouth ? "/ghost-mouths/" + mouth.toLowerCase().replaceAll(" ", "-") + ".webp" : undefined,
    eyeUrl: eyes ? "/ghost-eyes/" + eyes.toLowerCase().replaceAll(" ", "-") + ".webp" : undefined,
    sleeve: (side: number) => new Mesh(sleeve(side, finish === "Tie Dye"), material),
    url: finish ? "/ghost-sheets/" + finish.toLowerCase().replaceAll(" ", "-") + ".webp" : undefined,
  };
}
