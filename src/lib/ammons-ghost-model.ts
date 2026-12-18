import * as THREE from "three";

// Model in the drawing's coordinates so the ink follows the cloth. +Z faces
// the viewer, and the model's local origin is under the longest tatter.
const width = 1000, height = 2972, hem = 2880, neck = 855;
const metresPerPixel = 0.000668;
const { sin, cos, PI } = Math;
const { lerp, smoothstep } = THREE.MathUtils;
type Vertex = [x: number, y: number, z: number, u?: number, v?: number];

function surface(cols: number, rows: number, sample: (u: number, v: number) => Vertex, pivot = hem) {
  const positions = [], uv = [], indices = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const [x, y, z, s = x, t = y] = sample(i / cols, j / rows);
      positions.push(x - 500, pivot - y, z);
      uv.push(s / width, 1 - t / height);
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
  return mesh;
}

// Horizontal sections of the cowl, from the crown to the folded chin.
// Each row is [height in artwork, left edge, opening left/right, right edge, depth].
const cowl = [
  [300, 329, 479, 479, 659, 235], [315, 319, 453, 510, 660, 244],
  [345, 297, 419, 546, 670, 255], [390, 271, 383, 577, 693, 273],
  [450, 247, 334, 623, 717, 289], [525, 218, 279, 679, 748, 300],
  [585, 196, 248, 720, 779, 304], [630, 180, 235, 748, 795, 300],
  [670, 176, 230, 751, 805, 293], [720, 182, 235, 714, 790, 280],
  [750, 193, 255, 675, 757, 271], [780, 220, 300, 628, 721, 263],
  [810, 277, 372, 582, 673, 255], [840, 325, 442, 549, 630, 240],
  [875, 380, 505, 505, 594, 213], [906, 415, 500, 500, 564, 186],
];

// Rotating cross-sections carry the peak up, over and down the right side.
const hook = [
  [329, 300, 659, 300, 235], [359, 262, 652, 271, 218],
  [402, 217, 657, 244, 186], [463, 171, 673, 231, 143],
  [533, 138, 688, 222, 109], [603, 124, 699, 221, 82],
  [650, 123, 709, 224, 63], [695, 141, 719, 231, 46],
  [735, 184, 733, 243, 31], [761, 238, 751, 260, 17],
  [778, 293, 778, 293, 0],
];

function section(profile: number[][], t: number) {
  const row = t * (profile.length - 1);
  const i = Math.min(Math.floor(row), profile.length - 2);
  return profile[i].map((value, k) => lerp(value, profile[i + 1][k], row - i));
}

function hood(front: boolean) {
  return surface(64, 60, (u, v) => {
    const [y, left, openLeft, openRight, right, depth] = section(cowl, v);
    const x = lerp(left, right, u);
    const round = Math.sqrt(4 * u * (1 - u));
    // Sample inked fabric for the back, keeping eyes only inside the opening.
    if (!front) return [x, y, -depth * round, lerp(300, 740, u), 1220 + v * 850];
    const distance = Math.min(x - openLeft, openRight - x);
    const opening = smoothstep(openRight - openLeft, 0, 240);
    const rim = lerp(round, Math.pow(round, 0.48), opening);
    const recess = smoothstep(distance, -6, 33) * opening;
    const eye = Math.min(Math.hypot(x - 382, y - 579), Math.hypot(x - 573, y - 574));
    const face = 122 + 38 * round + 22 * (1 - smoothstep(eye, 2, 51));
    const fold = 8 * sin(18 * u + v * 3) * opening * round;
    return [x, y, lerp(depth * rim + fold, face, recess)];
  }, neck);
}

function hoodTip(front: boolean) {
  return surface(64, 20, (u, v) => {
    const [left, ly, right, ry, depth] = section(hook, 1 - v);
    return [lerp(left, right, u), lerp(ly, ry, u), (front ? 1 : -1) * depth * Math.sqrt(4 * u * (1 - u))];
  }, neck);
}

function ruff() {
  return surface(120, 12, (u, v) => {
    const angle = (u * 2 - 1) * PI;
    const pleat = cos(11 * angle) + 0.33 * cos(17 * angle + 0.6);
    const ridge = sin(v * PI);
    const radius = lerp(227, 438, v * v) + 42 * ridge + v * 12 * pleat;
    const x = 491 + radius * sin(angle);
    const y = lerp(766, 929, v) + 108 * Math.max(0, cos(angle)) + v * (27 * pleat + 17 * cos(6 * angle));
    const z = (246 + 123 * v + 29 * ridge + v * 23 * pleat) * cos(angle);
    return [x, y, z];
  });
}

const tatters = [
  [0, 2417], [0.1, 2327], [0.14, 2338], [0.22, 2195], [0.29, 2460],
  [0.344, 2429], [0.39, 2540], [0.454, 2565], [0.525, 2873],
  [0.58, 2542], [0.632, 2575], [0.676, 2241], [0.766, 2289],
  [0.86, 2464], [0.912, 2516], [1, 2601],
];

function robe() {
  const cloth = surface(152, 24, (u, v) => {
    const a = (2 * u - 1) * PI;
    const side = (sin(a) + 1) / 2;
    const i = tatters.findIndex(([t]) => t >= side);
    const [start, y0] = tatters[Math.max(0, i - 1)];
    const [end, y1] = tatters[i];
    const cut = end === start ? y1 : lerp(y0, y1, (side - start) / (end - start));
    const back = cos(a) < 0;
    const edge = back ? 2450 + 122 * sin(9 * a) + 97 * cos(5 * a) : cut;
    const y = lerp(924, 2130, Math.min(1, v * 1.5)) + Math.max(0, v * 3 - 2) * (edge - 2130);
    const pleat = 18 * sin(9 * a + 0.72 * v) + 9 * cos(15 * a - v);
    const flare = smoothstep(y, 1380, 2700);
    const radius = 228 + 48 * flare + 17 * (1 - v) + pleat;
    const x = 520 + 16 * flare + radius * sin(a);
    const z = (radius * 0.84 + pleat * 0.38) * cos(a);
    const uvLeft = lerp(284, 250, flare);
    const uvRight = lerp(755, 835, flare);
    return [x, y, z, lerp(uvLeft, uvRight, side), back ? lerp(1140, 2180, v) : y];
  });

  // A travelling wave, pinned at the shoulders. Morph targets keep the motion
  // on the GPU without allocating or uploading fresh vertices every frame.
  const rest = cloth.getAttribute("position");
  cloth.morphTargetsRelative = true;
  cloth.morphAttributes.position = [0, PI / 2].map(phase => {
    const offsets = [];
    for (let i = 0; i < rest.count; i++) {
      const t = 1 - rest.getY(i) / 1956;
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
  const fabric = new THREE.MeshLambertMaterial({
    map: art, emissiveMap: art, emissive: "#ffffff", emissiveIntensity: 1.05,
    side: THREE.DoubleSide, color: "#b8b6c2", toneMapped: false, alphaTest: 0.12,
  });
  const lining = fabric.clone();
  lining.emissiveIntensity = 0.64;
  const cloth = new THREE.Mesh(robe(), fabric);
  cloth.name = "Tattered robe";
  const collar = new THREE.Mesh(ruff(), fabric);
  collar.name = "Pleated collar";
  body.add(cloth, collar);
  const face = new THREE.Mesh(hood(true), fabric);
  face.name = "Recessed hood";
  head.add(face, new THREE.Mesh(hood(false), lining), new THREE.Mesh(hoodTip(true), fabric), new THREE.Mesh(hoodTip(false), lining));

  const glow = new THREE.MeshBasicMaterial({
    map: radial, color: "#ff1610", transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const halo = new THREE.PlaneGeometry(201, 211);
  for (const [x, y] of [[382, 579], [573, 574]]) {
    const eye = new THREE.Mesh(halo, glow);
    eye.position.set(x - 500, neck - y, 189);
    head.add(eye);
  }
  const shadow = new THREE.MeshBasicMaterial({ map: radial, color: "#100c12", transparent: true, depthWrite: false });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.74), shadow);
  pool.rotation.x = -PI / 2;
  pool.position.y = 0.022;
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
      shadow.opacity = onStairs ? 0 : opacity * (0.64 - 0.08 * bob);
      for (const material of [fabric, lining]) {
        material.opacity = opacity;
        if (material.transparent !== (opacity < 1)) {
          material.transparent = opacity < 1;
          material.needsUpdate = true;
        }
      }
      group.visible = opacity > 0;
    },
    dispose() {
      geometries.forEach(geometry => geometry.dispose());
      for (const material of [fabric, lining, shadow, glow]) material.dispose();
      radial.dispose();
      group.clear();
    },
  };
}
