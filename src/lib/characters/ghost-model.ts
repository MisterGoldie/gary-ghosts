import * as THREE from "three";

// Positions use the original drawing's scale with +Z facing forward.
// Each band in ghost-items/hooded-ghost.webp unwraps a full turn with its seam at the back.
const hem = 2880, neck = 855, faceDepth = 240;
const metresPerPixel = 0.000668;
const { sin, cos, PI } = Math;
const { lerp, smoothstep } = THREE.MathUtils;
type Vertex = [x: number, y: number, z: number];

function surface(
  cols: number, rows: number, top: number, bottom: number,
  sample: (angle: number, v: number) => Vertex, pivot = hem,
) {
  const positions = [], uv = [], indices = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const u = i / cols, v = j / rows;
      const [x, y, z] = sample((2 * u - 1) * PI, v);
      positions.push(x - 500, pivot - y, z);
      // Leave a gutter around each island for linear filtering and mipmaps.
      uv.push(lerp(16, 1776, u) / 1792, 1 - lerp(top, bottom, v) / 3072);
      if (j < rows && i < cols) {
        const a = j * (cols + 1) + i, b = a + cols + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();

  // The two ends of the UV seam share a position and a lighting normal.
  const normals = mesh.getAttribute("normal");
  const normal = new THREE.Vector3(), other = new THREE.Vector3();
  for (let i = 0; i < normals.count; i += cols + 1) {
    normal.fromBufferAttribute(normals, i).add(other.fromBufferAttribute(normals, i + cols)).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
    normals.setXYZ(i + cols, normal.x, normal.y, normal.z);
  }
  return mesh;
}

// Horizontal sections of the cowl, from the crown to the folded chin.
// Each row is [height in artwork, left edge, opening left/right, right edge, depth].
const cowl = [
  [300, 329, 479, 479, 659, 275], [315, 319, 453, 510, 660, 286],
  [345, 297, 419, 546, 670, 298], [390, 271, 383, 577, 693, 319],
  [450, 247, 334, 623, 717, 338], [525, 218, 279, 679, 748, 351],
  [585, 196, 248, 720, 779, 356], [630, 180, 235, 748, 795, 351],
  [670, 176, 230, 751, 805, 343], [720, 182, 235, 714, 790, 328],
  [750, 193, 255, 675, 757, 317], [780, 220, 300, 628, 721, 308],
  [810, 277, 372, 582, 673, 298], [840, 325, 442, 549, 630, 281],
  [875, 380, 505, 505, 594, 249], [906, 415, 500, 500, 564, 218],
];

// The tapered tip falls to the right and curls behind the head. Each section
// gives the two ends of the crossbar in XY, depth radius, Z offset and tilt.
const hook = [
  [329, 300, 659, 300, 275, 0, 0], [359, 262, 652, 271, 253, -21, -8],
  [402, 217, 657, 244, 211, -57, -18], [463, 171, 673, 231, 159, -108, -34],
  [533, 138, 688, 222, 104, -176, -39], [598, 130, 700, 223, 48, -236, -35],
  [646, 154, 715, 246, 12, -296, -36], [686, 197, 739, 265, -3, -352, -33],
  [723, 243, 757, 296, -6, -404, -29], [749, 285, 771, 324, -4, -453, -23],
  [766, 308, 781, 338, 1, -497, -15], [776, 315, 785, 334, 6, -531, -11],
  [781, 301, 786, 316, 7, -562, -6], [782, 278, 782, 278, 0, -586, 0],
];

function section(profile: number[][], t: number) {
  const row = t * (profile.length - 1);
  const i = Math.min(Math.floor(row), profile.length - 2);
  return profile[i].map((value, k) => lerp(value, profile[i + 1][k], row - i));
}

function hoodPoint(a: number, v: number): Vertex {
  const [y, left, openLeft, openRight, right, radius] = section(cowl, v);
  const x = lerp(left, right, (sin(a) + 1) / 2);
  const round = cos(a);
  const folds = 8 * sin(9 * a + v * 3) * sin(PI * v);
  if (round <= 0) return [x, y, (radius + folds) * round];

  // Keep the entire opening on one plane. Only the cloth rolls forward
  // around its rim and curves away toward the sides of the hood.
  const outside = Math.max(0, openLeft - x, x - openRight);
  const span = x < openLeft ? openLeft - left : right - openRight;
  const side = outside / span;
  const rim = (faceDepth + 35 + folds) * Math.sqrt(Math.max(0, 1 - side * side));
  const z = lerp(faceDepth, rim, smoothstep(outside, 0, 18));
  return [x, y, lerp(radius * round, z, smoothstep(openRight - openLeft, 0, 36))];
}

function tipPoint(a: number, v: number): Vertex {
  const [left, ly, right, ry, depth, offset, tilt] = section(hook, 1 - v);
  const u = (sin(a) + 1) / 2;
  return [lerp(left, right, u), lerp(ly, ry, u) + tilt * cos(a), offset + depth * cos(a)];
}

function collarPoint(a: number, v: number): Vertex {
  const pleat = cos(11 * a) + 0.33 * cos(17 * a + 0.6);
  const ridge = sin(v * PI);
  const radius = lerp(162, 431, v * v) + 86 * ridge + v * 15 * pleat;
  const y = lerp(705, 945, v) + 106 * Math.max(0, cos(a)) + v * (26 * pleat + 16 * cos(6 * a));
  const depth = lerp(180, 399, v) + 51 * ridge + v * 22 * pleat;
  return [491 + radius * sin(a), y, depth * cos(a)];
}

const tatters = [
  [0, 2417], [0.1, 2327], [0.14, 2338], [0.22, 2195], [0.29, 2460],
  [0.344, 2429], [0.39, 2540], [0.454, 2565], [0.525, 2873],
  [0.58, 2542], [0.632, 2575], [0.676, 2241], [0.766, 2289],
  [0.86, 2464], [0.912, 2516], [1, 2601],
];

function robePoint(a: number, v: number): Vertex {
  const side = (sin(a) + 1) / 2;
  const i = tatters.findIndex(([t]) => t >= side);
  const [start, y0] = tatters[Math.max(0, i - 1)];
  const [end, y1] = tatters[i];
  const cut = end === start ? y1 : lerp(y0, y1, (side - start) / (end - start));
  const rear = 2450 + 122 * sin(9 * a) + 97 * cos(5 * a);
  const edge = lerp(rear, cut, smoothstep(cos(a), -0.38, 0.33));
  const y = lerp(838, 2130, Math.min(1, v * 1.5)) + Math.max(0, v * 3 - 2) * (edge - 2130);
  const pleat = 18 * sin(9 * a + 0.72 * v) + 9 * cos(15 * a - v);
  const flare = smoothstep(y, 1380, 2700);
  const shoulder = smoothstep(y, 838, 1000);
  const radius = (228 + 48 * flare + 17 * (1 - v) + pleat) * lerp(0.48, 1, shoulder);
  const x = 520 + 16 * flare + radius * sin(a);
  const z = (radius * 1.19 + pleat * 0.38) * cos(a);
  return [x, y, z];
}

function robe() {
  const cloth = surface(152, 30, 1392, 3056, robePoint);

  // A travelling wave, pinned at the shoulders. Morph targets keep the motion
  // on the GPU without allocating or uploading fresh vertices every frame.
  const rest = cloth.getAttribute("position");
  cloth.morphTargetsRelative = true;
  cloth.morphAttributes.position = [0, PI / 2].map(phase => {
    const offsets = [];
    for (let i = 0; i < rest.count; i++) {
      const t = 1 - rest.getY(i) / (hem - 838);
      const wave = phase + t * 4 + rest.getX(i) * 0.004;
      offsets.push(85 * t * t * sin(wave), 24 * t * t * cos(wave), 93 * t * t * cos(wave));
    }
    return new THREE.Float32BufferAttribute(offsets, 3);
  });
  return cloth;
}

function falloffTexture() {
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const radius = Math.hypot(i % 64 - 31.5, Math.floor(i / 64) - 31.5) / 32;
    pixels.set([255, 255, 255, 255 * Math.max(0, 1 - radius) ** 2], i * 4);
  }
  const texture = new THREE.DataTexture(pixels, 64, 64);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function ghostHood<T extends THREE.MeshLambertMaterial | THREE.MeshPhongMaterial>(fabric: T, neckPivot = false) {
  const collar = new THREE.Mesh(surface(120, 16, 1072, 1360, collarPoint, neckPivot ? neck : hem), fabric);
  collar.name = "Pleated collar";

  const face = new THREE.Mesh(surface(128, 60, 400, 1040, hoodPoint, neck), fabric);
  face.name = "Recessed hood";
  const tip = new THREE.Mesh(surface(128, 20, 16, 368, tipPoint, neck), fabric);
  tip.name = "Curled hood tip";
  return { face, tip, collar };

}

export function createGhostModel(art: THREE.Texture) {
  const group = new THREE.Group();
  group.name = "Carolina Street ghost";
  const body = new THREE.Group();
  body.scale.setScalar(metresPerPixel);
  const head = new THREE.Group();
  head.position.y = hem - neck;
  body.add(head);
  group.add(body);
  const radial = falloffTexture();
  const fabric = new THREE.MeshPhongMaterial({
    map: art, side: THREE.DoubleSide, shininess: 10, specular: "#191713",
  });
  // Match the sheet's illustrated shadow floor without a second artwork sample.
  fabric.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      outgoingLight = outgoingLight * 0.88 + diffuseColor.rgb * 0.18;
      #include <opaque_fragment>
    `);
  };
  const cloth = new THREE.Mesh(robe(), fabric);
  cloth.name = "Tattered robe";
  const { face, tip, collar } = ghostHood(fabric);
  for (const mesh of [cloth, face, tip, collar]) mesh.castShadow = mesh.receiveShadow = true;
  body.add(cloth, collar);
  head.add(face, tip);
  const glow = new THREE.MeshBasicMaterial({
    map: radial, color: "#ff1610", transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const halo = new THREE.PlaneGeometry(190, 181);
  for (const [x, y] of [[382, 579], [573, 574]]) {
    const eye = new THREE.Mesh(halo, glow);
    eye.position.set(x - 500, neck - y, faceDepth + 1);
    head.add(eye);
  }
  const shadow = new THREE.MeshBasicMaterial({ map: radial, color: "#100c12", transparent: true, depthWrite: false });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.74), shadow);
  pool.name = "Ghost contact shadow";
  pool.rotation.x = -PI / 2;
  pool.position.y = 0.022;
  pool.receiveShadow = false;
  group.add(pool);
  const geometries = new Set<THREE.BufferGeometry>();
  group.traverse(child => { if (child instanceof THREE.Mesh) geometries.add(child.geometry); });

  return {
    group,
    animate(time: number, glance: number, opacity: number, onStairs: boolean) {
      const bob = sin(time * 1.92);
      body.position.y = 0.145 + 0.039 * bob;
      body.rotation.z = 0.017 * sin(time * 1.25);
      head.rotation.set(0.035 * sin(time * 1.63) + 0.04, glance, 0.047 * sin(time * 1.06));
      collar.rotation.z = 0.025 * sin(time * 1.61);
      cloth.morphTargetInfluences![0] = cos(time * 2.24);
      cloth.morphTargetInfluences![1] = sin(time * 2.24);
      glow.opacity = opacity * (0.46 + 0.13 * sin(time * 2.15));
      shadow.opacity = onStairs ? 0 : opacity * (0.28 - 0.04 * bob);
      fabric.opacity = opacity;
      if (fabric.transparent !== (opacity < 1)) {
        fabric.transparent = opacity < 1;
        fabric.needsUpdate = true;
      }
      group.visible = opacity > 0;
    },
    dispose() {
      geometries.forEach(geometry => geometry.dispose());
      for (const material of [fabric, shadow, glow]) material.dispose();
      radial.dispose();
      group.clear();
    },
  };
}
