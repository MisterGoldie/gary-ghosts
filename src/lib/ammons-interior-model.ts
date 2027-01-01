import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { stairs, type Obstacle } from "./ammons-interior";
import { bookPage, interiorPatterns, tornPaperMask } from "./ammons-interior-textures";
import { weatherSurfaces } from "./exploration/weather";
import { createBookLift } from "./ammons-book";
import { createKitchenFlies } from "./ammons-flies";
import { garyStories, type GaryStory } from "./gary-stories";

const oak = "#563524", walnut = "#35211c", honey = "#a57642", ivory = "#e0cca2";
const iron = "#343638", brass = "#c79650", bottle = "#3d554f", red = "#903f2a";
const halfTurn = Math.PI, quarter = Math.PI / 2;
const cellar = stairs.floor;
type Finish = string | THREE.Material;
type Point = [number, number, number];

// A fictional floor plan. Keep the mesh and walking boundaries in the same units.
function makeKit() {
  const group = new THREE.Group();
  group.name = "Inside Carolina Street";
  const obstacles: Obstacle[] = [];
  const patterns = interiorPatterns();
  const print = (map: THREE.Texture | null) => new THREE.MeshBasicMaterial({
    map, color: "#100907", transparent: true, depthWrite: false, opacity: 0.92,
  });
  const surfaces = {
    leftFoot: print(patterns.leftFoot),
    rightFoot: print(patterns.rightFoot),
    plain: new THREE.MeshLambertMaterial(),
    flies: new THREE.MeshBasicMaterial(),
    iron: new THREE.MeshLambertMaterial({ color: iron }),
    paper: new THREE.MeshLambertMaterial({ map: patterns.wallpaper }),
    oak: new THREE.MeshLambertMaterial({ map: patterns.wood }),
    rug: new THREE.MeshLambertMaterial({ map: patterns.rug }),
    blocks: new THREE.MeshLambertMaterial({ map: patterns.brick }),
    tile: new THREE.MeshLambertMaterial({ map: patterns.tile }),
    painting: new THREE.MeshLambertMaterial({ color: walnut }),
    concrete: new THREE.MeshLambertMaterial({ map: patterns.concrete }),
    glass: new THREE.MeshBasicMaterial({ map: patterns.landscape }),
    blinds: new THREE.MeshLambertMaterial({ color: "#c9b77f" }),
    light: new THREE.MeshBasicMaterial({ color: "#fff0ba" }),
    shade: new THREE.MeshBasicMaterial({ color: "#ffb665" }),
    shadow: new THREE.MeshBasicMaterial({ color: "#120d11", map: patterns.spot, transparent: true, opacity: 0.92, depthWrite: false }),
    glow: new THREE.SpriteMaterial({ map: patterns.spot, color: "#ffab4c", opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  for (const [name, surface] of Object.entries(surfaces)) surface.name = `Ammons ${name}`;
  const shapes = {
    box: new THREE.BoxGeometry(),
    soft: new RoundedBoxGeometry(1, 1, 1, 2, 0.16),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
    handle: new THREE.TorusGeometry(0.039, 0.009, 8, 24),
    cup: new THREE.CylinderGeometry(0.5, 0.48, 1, 48),
    shade: new THREE.CylinderGeometry(0.29, 0.5, 1, 20),
    ball: new THREE.SphereGeometry(0.5, 16, 10),
    fly: new THREE.SphereGeometry(0.5, 7, 5),
    plane: new THREE.PlaneGeometry(),
  };
  const form = new THREE.Object3D();
  const batches = new Map<string, { parent: THREE.Group; shape: keyof typeof shapes; material: THREE.Material; matrices: THREE.Matrix4[]; colors: THREE.Color[] }>();
  let parent = group;
  // Keep moving or disappearing parts together, including their hardware and shadows.
  function assembly(name: string, position: Point, build: () => void) {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(...position);
    group.add(pivot);
    parent = pivot;
    build();
    parent = group;
    return pivot;
  }
  function part(shape: keyof typeof shapes, finish: Finish, position: Point, size: Point, rotation: Point = [0, 0, 0]) {
    const material = finish === iron ? surfaces.iron : typeof finish === "string" ? surfaces.plain : finish;
    const key = parent.id + ":" + shape + material.id;
    if (!batches.has(key)) batches.set(key, { parent, shape, material, matrices: [], colors: [] });
    const batch = batches.get(key)!;
    form.position.set(...position).sub(parent.position);
    form.scale.set(...size);
    form.rotation.set(...rotation, "YXZ");
    form.updateMatrix();
    batch.matrices.push(form.matrix.clone());
    if (typeof finish === "string" && finish !== iron) batch.colors.push(new THREE.Color(finish));
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, finish: Finish, yaw = 0, tilt = 0) {
    part("box", finish, [x, y, z], [w, h, d], [0, yaw, tilt]);
  }
  function round(x: number, y: number, z: number, diameter: number, height: number, finish: Finish, tilt = 0) {
    part("cylinder", finish, [x, y, z], [diameter, height, diameter], [0, 0, tilt]);
  }
  function panel(x: number, y: number, z: number, w: number, h: number, finish: Finish, yaw = 0) {
    part("plane", finish, [x, y, z], [w, h, 1], [0, yaw, 0]);
  }
  function mat(x: number, y: number, z: number, w: number, d: number, finish: Finish) {
    part("plane", finish, [x, y, z], [w, d, 1], [-quarter, 0, 0]);
  }
  function block(x: number, z: number, w: number, d: number, downstairs = false) {
    const obstacle = { left: x - w / 2, right: x + w / 2, back: z - d / 2, front: z + d / 2, downstairs };
    obstacles.push(obstacle);
    return obstacle;
  }
  function furniture(x: number, z: number, w: number, d: number, downstairs = false) {
    block(x, z, w, d, downstairs);
    mat(x, (downstairs ? cellar : 0) + 0.018, z, w * 1.65 + 0.38, d * 1.65 + 0.38, surfaces.shadow);
  }
  function halo(x: number, y: number, z: number, size: number) {
    const sprite = new THREE.Sprite(surfaces.glow);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(size);
    group.add(sprite);
  }
  function point(x: number, y: number, z: number, color: string, intensity: number, distance: number) {
    const light = new THREE.PointLight(color, intensity, distance, 1.7);
    light.position.set(x, y, z);
    group.add(light);
    return light;
  }
  // Cache in first person. The client refreshes these maps for animated avatars.
  function overhead(x: number, y: number, z: number, intensity: number) {
    const light = new THREE.SpotLight("#ffcb89", intensity, 5, 1.18, 0.82, 1.55);
    light.position.set(x, y, z);
    light.target.position.set(x, y - 2, z);
    light.castShadow = true;
    light.shadow.mapSize.set(512, 512);
    light.shadow.camera.near = 0.08;
    light.shadow.normalBias = 0.012;
    light.shadow.bias = -0.0006;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    group.add(light, light.target);
    return light;
  }

  return { part, box, round, panel, mat, block, furniture, halo, assembly, surfaces, group, obstacles, point, overhead, batches, shapes, patterns };
}
type Kit = ReturnType<typeof makeKit>;

export function createAmmonsInteriorModel() {
  const kit = makeKit();
  const { group, obstacles, surfaces, point, overhead, batches, shapes, patterns } = kit;
  const weatherTextures = new Set<THREE.Texture>();
  const weather = weatherSurfaces(weatherTextures, { ceilingHeight: 2.86, serialize: true });
  weather([surfaces.paper, surfaces.blocks, surfaces.concrete, surfaces.plain], 1, 0, "plaster");
  weather([surfaces.oak, surfaces.blinds], 0.85, 0, "wood");
  weather([surfaces.tile], 0.85, 0, "tile");
  weather([surfaces.rug], 0.58, 0);
  weather([surfaces.iron], 0.78, 0.86, "metal");
  const frontDoor = shell(kit);
  const { bookLift, books, recordPlayer } = livingRoom(kit);
  const coffee = coffeeCup(kit);
  const { updateKitchenDoors, refrigerator, groceryBounds } = kitchen(kit);
  const flies = createKitchenFlies(shapes.fly, surfaces.flies);
  group.add(flies.mesh);
  basement(kit);
  const chair = basementChair(kit);
  const bookcase = bindShelfBooks(kit, books);
  const ambient = new THREE.HemisphereLight("#b8d7fa", "#a8998d", 1);
  ambient.name = "Ammons ambient light";
  const characterShadow = new THREE.DirectionalLight("#fff0d6", 0.65);
  characterShadow.name = "Ammons dynamic character shadow";
  characterShadow.position.set(3.4, 8, 4.2);
  characterShadow.castShadow = true;
  characterShadow.shadow.mapSize.set(512, 512);
  characterShadow.shadow.camera.left = -6;
  characterShadow.shadow.camera.right = 6;
  characterShadow.shadow.camera.top = 6;
  characterShadow.shadow.camera.bottom = -6;
  characterShadow.shadow.camera.near = 0.1;
  characterShadow.shadow.camera.far = 22;
  characterShadow.shadow.camera.updateProjectionMatrix();
  characterShadow.shadow.normalBias = 0.04;
  characterShadow.shadow.bias = -0.0002;
  characterShadow.shadow.autoUpdate = true;
  group.add(ambient);
  group.add(characterShadow, characterShadow.target);
  const lamp = point(-2.74, 1.52, -0.41, "#ffad57", 5.4, 4.2);
  lamp.name = "Ammons lamp";
  const hearth = point(0.36, 1.57, -0.37, "#ffb15e", 1.9, 3);
  hearth.name = "Ammons hearth";
  const windowLight = point(3, 1.95, 1.3, "#99ceff", 3.5, 4.8);
  windowLight.name = "Ammons window light";
  const porch = point(-0.74, 2.26, 4.34, "#ffbc76", 3.2, 3.5);
  porch.name = "Ammons porch light";
  const pendant = point(-0.58, 1.95, -2.94, "#ffdc9b", 5.1, 3.9);
  pendant.name = "Ammons pendant light";
  point(2.82, 0.04, -2.99, "#e9a05e", 2.5, 3.5);
  const livingLight = overhead(-0.46, 2.69, 1.08, 6.5);
  const kitchenLight = overhead(-0.58, 2.12, -2.94, 3.2);
  kitchenLight.name = "Ammons kitchen light";
  const cellarLight = overhead(-0.58, -0.94, 0.28, 8);
  for (const { parent, shape, material, matrices, colors } of batches.values()) {
    const mesh = new THREE.InstancedMesh(shapes[shape], material, matrices.length);
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    colors.forEach((color, index) => mesh.setColorAt(index, color));
    // Only static geometry belongs in the room's baked shadow maps.
    mesh.castShadow = parent === group && shape !== "plane" && material !== surfaces.light && material !== surfaces.shade;
    mesh.receiveShadow = material !== surfaces.shadow;
    mesh.computeBoundingSphere();
    parent.add(mesh);
  }
  const updateChair = chairVisibility(chair, obstacles);
  const recordBounds = new THREE.Box3().setFromObject(recordPlayer);
  recordBounds.expandByVector(new THREE.Vector3(0.045, 0.085, 0.04));
  let poster: THREE.MeshLambertMaterial | undefined;
  let shown = true;
  let hold = 4 + Math.random() * 6;
  let fade = 0;
  return {
    group, obstacles, frontDoor, bookLift, bookcase, coffee, recordBounds, updateKitchenDoors, refrigerator, groceryBounds, updateChair, flies, chairObstacle: chair.obstacle,
    updateFootprints(seconds: number) {
      hold -= seconds;
      if (hold > 0) return false;
      fade = Math.min(1, fade + seconds / 1.3);
      const eased = fade * fade * (3 - 2 * fade);
      const opacity = 0.92 * (shown ? 1 - eased : eased);
      for (const foot of [surfaces.leftFoot, surfaces.rightFoot]) {
        foot.opacity = opacity;
        foot.visible = opacity > 0;
      }
      if (fade === 1) {
        shown = !shown;
        hold = shown ? 4 + Math.random() * 6 : 2 + Math.random() * 4;
        fade = 0;
      }
      return true;
    },
    setPoster(texture: THREE.Texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      poster = new THREE.MeshLambertMaterial({
        map: texture, alphaMap: tornPaperMask(), alphaTest: 0.48, color: "#e5cfa6",
        emissive: "#584839", emissiveMap: texture,
      });
      weather([poster], 0.86, 0);
      const sheet = new THREE.Mesh(shapes.plane, poster);
      sheet.name = "Torn basement poster";
      sheet.position.set(3.542, -1.27, 0.31);
      sheet.rotation.set(0, -quarter, -0.035, "YXZ");
      sheet.scale.set(1.32 * 597 / 800, 1.32, 1);
      group.add(sheet);
    },
    setPainting(texture: THREE.Texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      surfaces.painting.map = texture;
      surfaces.painting.color.set("#ffffff");
      surfaces.painting.needsUpdate = true;
    },
    setNight(night: boolean) {
      ambient.intensity = night ? 0.55 : 1.3;
      ambient.color.set(night ? "#b4d1f9" : "#fff0d6");
      characterShadow.intensity = night ? 0.5 : 0.65;
      characterShadow.color.set(night ? "#b8c5e0" : "#fff0d6");
      surfaces.glass.color.set(night ? "#759bd1" : "#fffbe3");
      surfaces.shade.color.set(night ? "#ffb665" : "#ffe2ac");
      surfaces.glow.opacity = night ? 0.48 : 0.23;
      windowLight.intensity = night ? 2.4 : 6.8;
      windowLight.color.set(night ? "#91addb" : "#c9e2ff");
      lamp.intensity = night ? 5.4 : 1.4;
      porch.intensity = night ? 3.2 : 1.1;
      hearth.intensity = night ? 1.9 : 0.5;
      pendant.intensity = night ? 4.6 : 1.5;
      kitchenLight.intensity = night ? 2.8 : 0.8;
    },
    dispose() {
      bookcase.reset();
      poster?.alphaMap?.dispose();
      poster?.dispose();
      group.traverse(object => { if (object instanceof THREE.InstancedMesh) object.dispose(); });
      livingLight.dispose();
      kitchenLight.dispose();
      cellarLight.dispose();
      characterShadow.dispose();
      Object.values(shapes).forEach(shape => shape.dispose());
      Object.values(surfaces).forEach(surface => surface.dispose());
      Object.values(patterns).forEach(texture => texture?.dispose());
      weatherTextures.forEach(texture => texture.dispose());
      group.clear();
    },
  };
}

function shell(kit: Kit) {
  const { box, mat, block, panel, surfaces } = kit;
  // Split the floor at the stairwell. The porch is narrower than the main house.
  function floor(x: number, z: number, width: number, depth: number, finish: Finish) {
    box(x, -0.105, z, width, 0.2, depth, "#554337");
    mat(x, 0, z, width, depth, finish);
  }
  floor(0, 0.975, 7.1, 4.05, surfaces.oak);
  floor(-0.82, -2.825, 5.46, 3.55, surfaces.tile);
  floor(0, 3.95, 6.1, 1.9, surfaces.oak);
  box(0, 2.92, -0.8, 7.2, 0.12, 7.7, "#bcae90");
  box(0, 2.92, 3.95, 6.2, 0.12, 2, "#bcae90");
  function wall(x: number, z: number, w: number, d: number, style: Finish = surfaces.paper) {
    block(x, z, w, d);
    const side = w < d;
    const panels = style === surfaces.paper ? Math.ceil(Math.max(w, d) / 2.1) : 1;
    for (let i = 0; i < panels; i++) {
      const t = (i + 0.5) / panels - 0.5;
      box(x + (side ? 0 : t * w), 1.43, z + (side ? t * d : 0), side ? w : w / panels, 2.86, side ? d / panels : d, style);
    }
    for (const [y, height, thickness, finish] of [
      [0.39, 0.78, 0.018, "#614134"], [0.08, 0.16, 0.06, walnut],
      [0.79, 0.09, 0.08, oak], [0.84, 0.02, 0.09, honey],
      [2.77, 0.18, 0.09, walnut], [2.67, 0.05, 0.06, honey],
    ] as const) box(x, y, z, w + (side ? thickness : 0), height, d + (side ? 0 : thickness), finish);
    const slats = Math.floor(Math.max(w, d) / 0.39);
    for (let i = 1; i < slats; i++) {
      const t = i / slats - 0.5;
      box(x + (side ? 0 : w * t), 0.45, z + (side ? d * t : 0), side ? w + 0.04 : 0.034, 0.6, side ? 0.034 : d + 0.04, oak);
    }
  }
  function opening(x: number, z: number, width: number) {
    box(x, 2.56, z, width, 0.6, 0.16, surfaces.paper);
    box(x, 2.28, z, width + 0.28, 0.16, 0.29, oak);
    box(x, 2.39, z, width + 0.36, 0.055, 0.32, honey);
    for (const sign of [-1, 1]) {
      const trim = x + sign * width / 2;
      box(trim, 1.14, z, 0.135, 2.28, 0.26, oak);
      box(trim, 0.15, z, 0.18, 0.3, 0.3, walnut);
      box(trim, 1.13, z, 0.03, 2.15, 0.28, honey);
    }
  }
  for (const sign of [-1, 1]) {
    wall(sign * 3.63, -0.8, 0.16, 7.6);
    wall(sign * 3.13, 3.95, 0.16, 1.9);
  }
  wall(0, -4.68, 7.42, 0.16, "#918f79");
  wall(0, 4.98, 6.4, 0.16);
  wall(-2.53, 3, 2.04, 0.16);
  wall(1.77, 3, 3.56, 0.16);
  opening(-0.76, 3, 1.5);
  wall(-3, -1.05, 1.1, 0.16);
  wall(0.475, -1.05, 3.03, 0.16);
  opening(-1.745, -1.05, 1.41);
  opening(2.77, -1.05, 1.56);
  wall(stairs.wallX, -2.865, 0.16, 3.63, "#887864");
  windowFrame(kit, 3.54, 1.66, 1.17, 1.43, 1.52, -quarter);
  windowFrame(kit, -3.54, 1.66, 1.17, 1.43, 1.52, quarter);
  windowFrame(kit, -0.63, 1.75, -4.59, 1.36, 1.2, 0);
  windowFrame(kit, -3.54, 1.69, -2.93, 1.28, 1.45, quarter);
  // The same off-centre door and banks of windows as the street model.
  for (const sign of [-1, 1]) windowFrame(kit, sign * 3.04, 1.62, 3.95, 1.48, 1.62, -sign * quarter);
  for (const x of [-2.56, -1.81, 0.33, 1.36, 2.39]) windowFrame(kit, x, 1.62, 4.89, x < 0 ? 0.65 : 0.94, 1.62, halfTurn, true);
  // The view beyond the threshold uses the same daylight and trees as the windows.
  panel(-0.76, 1.13, 4.84, 1.14, 2.26, surfaces.glass, halfTurn);
  for (const x of [-1.38, -0.14]) box(x, 1.14, 4.8, 0.1, 2.28, 0.16, walnut);
  box(-0.76, 2.32, 4.8, 1.4, 0.12, 0.17, oak);
  const frontDoor = kit.assembly("Porch door", [-0.19, 1.13, 4.8], () => {
    box(-0.76, 1.13, 4.8, 1.14, 2.26, 0.13, oak);
    panel(-0.76, 1.59, 4.72, 0.89, 1.05, surfaces.glass, halfTurn);
    box(-0.76, 0.54, 4.72, 0.89, 0.76, 0.045, walnut);
    box(-0.76, 1.59, 4.71, 0.04, 1.05, 0.04, honey);
    box(-0.76, 1.59, 4.71, 0.89, 0.04, 0.04, honey);
    kit.part("ball", brass, [-1.23, 1, 4.64], [0.11, 0.11, 0.11]);
  });
  kit.round(-0.76, 2.8, 4.34, 0.26, 0.12, iron);
  kit.part("ball", surfaces.light, [-0.76, 2.67, 4.34], [0.22, 0.23, 0.22]);
  kit.halo(-0.76, 2.55, 4.34, 1.23);
  mat(-0.76, 0.008, 4.31, 1.16, 0.65, surfaces.rug);
  kit.furniture(-2.18, 3.38, 1.27, 0.41);
  box(-2.18, 0.42, 3.38, 1.27, 0.1, 0.41, oak);
  for (const x of [-2.67, -1.69]) box(x, 0.2, 3.38, 0.08, 0.4, 0.39, walnut);
  for (const z of [-0.83, 2.77]) box(0, 2.79, z, 7.12, 0.15, 0.16, oak);
  return frontDoor;
}

function windowFrame({ box, panel, surfaces }: Kit, x: number, y: number, z: number, width: number, height: number, yaw: number, withBlinds = false) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  function trim(dx: number, dy: number, dz: number, w: number, h: number, d: number, color: Finish) {
    box(x + dx * cos + dz * sin, y + dy, z - dx * sin + dz * cos, w, h, d, color, yaw);
  }
  panel(x + sin * 0.06, y, z + cos * 0.06, width, height, surfaces.glass, yaw);
  if (withBlinds) {
    for (let slat = 0; slat < 18; slat++) {
      const slatY = -height / 2 + (slat + 0.5) * height / 18;
      trim(0, slatY, 0.11, width * 0.92, height / 22, 0.025, surfaces.blinds);
    }
  }
  for (const sign of [-1, 1]) {
    // Fit the uprights between the rails so their front faces never overlap.
    trim(sign * width / 2, 0, 0.06, 0.09, height - 0.095, 0.13, oak);
    trim(0, sign * height / 2, 0.06, width + 0.09, 0.095, 0.13, oak);
    trim(sign * width / 6, 0, 0.08, 0.024, height, 0.035, walnut);
    if (width > 1.4) {
      for (let i = 0; i < 6; i++) {
        // End the staggered wood panels on top of the sill.
        trim(sign * (width / 2 + 0.12 - i * 0.069), 0.04, i % 2 ? 0.16 : 0.19,
          0.068, height + 0.175, 0.06, i % 2 ? "#73503d" : "#b68e60");
      }
    }
  }
  trim(0, 0, 0.09, width, 0.045, 0.05, oak);
  const sillWidth = width + (withBlinds ? 0.09 : width > 1.4 ? 0.34 : 0.14);
  trim(0, -height / 2 - 0.08, 0.115, sillWidth, 0.065, 0.23, honey);
}

function coffeeCup({ assembly, part }: Kit) {
  const cup = assembly("Coffee cup", [-1.35, 0.585, 1.46], () => {
    part("cup", ivory, [-1.35, 0.585, 1.46], [0.135, 0.15, 0.135]);
    part("cup", walnut, [-1.35, 0.661, 1.46], [0.113, 0.004, 0.113]);
    part("handle", ivory, [-1.35, 0.586, 1.529], [1, 1.1, 1], [0, -quarter, 0]);
  });
  const rest = cup.position.clone();
  const target = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const pitchAxis = new THREE.Vector3(1, 0, 0);
  const handleRight = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), quarter);
  let started: number | null = null;
  let sipPlayed = false;
  function reset() {
    started = null;
    sipPlayed = false;
    cup.position.copy(rest);
    cup.quaternion.identity();
  }
  return {
    bounds: new THREE.Box3(new THREE.Vector3(-1.44, 0.51, 1.37), new THREE.Vector3(-1.26, 0.685, 1.595)),
    reset,
    start(now: number) {
      if (started !== null) return false;
      started = now;
      return true;
    },
    update(now: number, camera: THREE.Camera, reduced: boolean, onSip?: () => void) {
      if (started === null) return false;
      const t = (now - started) / 1000;
      if (t >= 2.4) {
        reset();
        return false;
      }
      const ease = THREE.MathUtils.smootherstep;
      const lift = ease(t, 0, 0.92) * (1 - ease(t, 1.52, 2.4));
      const sip = ease(t, 0.78, 1.16) * (1 - ease(t, 1.36, 1.71));
      if (!sipPlayed && sip >= 0.65 && t <= 1.36) {
        sipPlayed = true;
        onSip?.();
      }
      // Raise the mug clear of the table, then bring the rim to the lower edge of the view.
      target.set(0.023, -0.17 + sip * 0.01, -0.25 + sip * 0.066)
        .applyQuaternion(camera.quaternion).add(camera.position);
      cup.position.lerpVectors(rest, target, reduced ? 0 : lift);
      cup.position.y += reduced ? lift * 0.055 : 0.09 * Math.sin(Math.PI * lift);
      tilt.setFromAxisAngle(pitchAxis, sip * (reduced ? 0.22 : 0.56));
      if (!reduced) tilt.premultiply(camera.quaternion).multiply(handleRight);
      cup.quaternion.identity().slerp(tilt, lift);
      return true;
    },
  };
}

function livingRoom({ part, box, panel, round, mat, furniture, halo, surfaces, shapes, group, assembly }: Kit) {
  // Carved mantel, firebox and a gilt frame.
  furniture(0.38, -0.67, 2.12, 0.65);
  box(0.38, 0.7, -0.7875, 1.83, 1.16, 0.365, surfaces.blocks);
  box(0.38, 0.54, -0.58, 1.13, 0.96, 0.06, "#151212");
  box(0.38, 0.06, -0.63, 2.14, 0.12, 0.68, "#5f574d");
  for (let i = 0; i < 3; i++) round(0.38, 0.19 + i * 0.09, -0.49, 0.12, 0.83, i % 2 ? oak : walnut, quarter + i * 0.09);
  for (const sign of [-1, 1]) {
    const x = 0.38 + sign * 0.78;
    box(x, 0.66, -0.54, 0.29, 0.77, 0.2, oak);
    for (let i = -1; i <= 1; i++) box(x + i * 0.067, 0.66, -0.43, 0.033, 0.77, 0.04, honey);
    box(x, 0.1975, -0.53, 0.36, 0.155, 0.25, walnut);
    box(x, 1.1475, -0.53, 0.36, 0.205, 0.25, walnut);
    round(x, 1.39, -0.59, 0.16, 0.05, brass);
    round(x, 1.51, -0.59, 0.045, 0.24, brass);
    round(x, 1.62, -0.59, 0.108, 0.045, brass);
    round(x, 1.74, -0.59, 0.065, 0.22, ivory);
    part("ball", surfaces.light, [x, 1.891, -0.59], [0.03, 0.08, 0.03]);
    halo(x, 1.89, -0.55, 0.56);
  }
  // Fit the beam between the caps so the end faces never compete with the walnut.
  box(0.38, 1.17, -0.55, 1.2, 0.16, 0.28, oak);
  box(0.38, 1.265, -0.6, 2, 0.03, 0.47, honey);
  box(0.38, 1.32, -0.655, 2.1, 0.08, 0.63, walnut);
  box(0.38, 2, -0.88, 1.01, 1.01, 0.08, walnut);
  box(0.38, 2, -0.83, 0.94, 0.94, 0.05, brass);
  panel(0.38, 2, -0.801, 0.85, 0.85, surfaces.painting);

  const recordPlayer = assembly("Record player", [0.38, 1.36, -0.63], () => {
    box(0.38, 1.405, -0.63, 0.76, 0.09, 0.46, walnut);
    box(0.38, 1.454, -0.63, 0.72, 0.008, 0.42, oak);
    round(0.38, 1.464, -0.63, 0.34, 0.012, iron);
    round(0.38, 1.474, -0.63, 0.29, 0.006, "#171819");
    round(0.38, 1.478, -0.63, 0.09, 0.004, red);
    round(0.38, 1.485, -0.63, 0.018, 0.014, brass);
    part("cylinder", brass, [0.68, 1.465, -0.77], [0.052, 0.014, 0.052], [quarter, 0, 0]);
    box(0.635, 1.469, -0.665, 0.014, 0.012, 0.2, brass, -0.42);
    box(0.548, 1.463, -0.582, 0.055, 0.018, 0.045, iron, -0.42);
    for (const x of [0.12, 0.64]) {
      part("cylinder", brass, [x, 1.405, -0.397], [0.046, 0.046, 0.022], [quarter, 0, 0]);
    }
    box(0.38, 1.405, -0.389, 0.12, 0.022, 0.018, iron);
  });

  mat(-0.32, 0.01, 1.12, 3.96, 2.54, surfaces.rug);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 46; i++) box(-0.32 + side * 2.026, 0.009, -0.12 + i * 0.055, 0.11, 0.006, 0.025, ivory);
  }
  // Velvet settee, rolled arms and cushions.
  furniture(-2.86, 1.17, 1.02, 2.18);
  part("soft", "#283b3e", [-2.86, 0.29, 1.17], [0.96, 0.39, 2.15]);
  part("soft", "#365359", [-3.17, 0.68, 1.17], [0.29, 0.92, 2.16], [0, 0, 0.1]);
  for (const side of [-1, 1]) {
    part("soft", "#446163", [-2.75, 0.52, 1.17 + side * 0.44], [0.77, 0.2, 0.865]);
    part("soft", "#39585b", [-2.83, 0.56, 1.17 + side * 0.985], [1.03, 0.6, 0.24]);
    part("soft", side > 0 ? red : "#c39858", [-2.92, 0.84, 1.17 + side * 0.63], [0.22, 0.53, 0.53], [0.38 * side, 0, 0.29]);
  }
  furniture(-2.94, -0.51, 0.63, 0.63);
  round(-2.94, 0.39, -0.51, 0.15, 0.78, walnut);
  round(-2.94, 0.76, -0.51, 0.71, 0.09, oak);
  round(-2.94, 0.85, -0.51, 0.28, 0.09, brass);
  part("ball", bottle, [-2.94, 1.06, -0.51], [0.3, 0.4, 0.3]);
  round(-2.94, 1.31, -0.51, 0.061, 0.29, brass);
  part("shade", surfaces.shade, [-2.94, 1.46, -0.51], [0.58, 0.38, 0.58]);
  round(-2.94, 1.27, -0.51, 0.595, 0.022, brass);
  round(-2.94, 1.65, -0.51, 0.345, 0.022, brass);
  halo(-2.71, 1.43, -0.23, 1.26);

  furniture(-1.18, 1.12, 0.82, 1.34);
  box(-1.18, 0.47, 1.12, 0.82, 0.08, 1.34, oak);
  for (const x of [-1.49, -0.87]) for (const z of [0.57, 1.67]) round(x, 0.22, z, 0.075, 0.44, walnut);
  for (let i = 0; i < 2; i++) {
    box(-1.17, 0.539 + i * 0.065, 0.77, 0.39, 0.06, 0.29, i === 1 ? bottle : red, 0.12 * i);
    box(-1.17, 0.539 + i * 0.065, 0.78, 0.38, 0.039, 0.29, ivory, 0.12 * i);
  }
  // Keep the top volume separate from the static furniture so it can levitate.
  const book = new THREE.Group();
  book.name = "Living room book";
  book.position.set(-1.17, 0.669, 0.77);
  book.rotation.y = 0.24;
  // Both halves share a pivot at the spine. Only the upper cover and its pages turn.
  function bookHalf(side: number) {
    const half = new THREE.InstancedMesh(shapes.box, surfaces.plain, side > 0 ? 12 : 13);
    half.position.z = -0.139;
    half.receiveShadow = true;
    function piece(index: number, size: Point, center: Point, color: string) {
      half.setMatrixAt(index, new THREE.Matrix4().makeScale(...size).setPosition(...center));
      half.setColorAt(index, new THREE.Color(color));
    }
    piece(0, [0.39, 0.01, 0.29], [0, side * 0.025, 0.139], red);
    piece(1, [0.38, 0.02, 0.275], [0, side * 0.01, 0.142], ivory);
    for (let line = 0; line < 10; line++) {
      const length = line === 0 ? 0.11 : 0.18 + 0.026 * Math.cos(line * 4 + side);
      piece(2 + line, [0.005, 0.0005, length], [-0.14 + line * 0.03, -side * 0.0005, 0.14], walnut);
    }
    if (side < 0) piece(12, [0.39, 0.04, 0.012], [0, 0, 0], red);
    book.add(half);
    return half;
  }
  bookHalf(-1);
  const cover = bookHalf(1);
  cover.name = "Hinged book cover";
  group.add(book);
  box(-1.14, 0.514, 1.32, 0.3, 0.005, 0.42, ivory, 0.35);

  // A bookcase with uneven bindings and a small clock on the front wall.
  const stories = garyStories.filter(story => story.id !== "ammons-house");
  const books: ShelfVolume[] = [];
  furniture(2.35, 2.69, 1.52, 0.43);
  box(2.35, 1.07, 2.86, 1.52, 2.14, 0.06, walnut);
  for (const x of [1.61, 3.09]) box(x, 1.07, 2.69, 0.09, 2.14, 0.43, oak);
  for (let shelf = 0; shelf < 6; shelf++) {
    const y = 0.13 + shelf * 0.4;
    box(2.35, y, 2.69, 1.55, 0.07, 0.44, oak);
    if (shelf === 5) break;
    for (let i = 0; i < 13 - shelf % 3 * 2; i++) {
      const x = 1.72 + i * 0.101;
      const story = stories[4 - shelf];
      if (story && i === [8, 2, 6, 9, 4][shelf]) {
        // A thick leather binding takes two slots and stands proud of the row.
        const cx = x + 0.0505, cy = y + 0.19;
        const spine = assembly(story.title, [cx, cy, 2.45], () => {
          box(cx, cy, 2.45, 0.184, 0.31, 0.014, "#80252b");
          for (const dy of [-0.128, -0.103, 0.103, 0.128]) {
            box(cx, cy + dy, 2.444, 0.185, 0.011, 0.012, "#ffd584");
          }
          box(cx, cy, 2.442, 0.09, 0.09, 0.016, "#ffe4a0", 0, Math.PI / 4);
          box(cx, cy, 2.432, 0.05, 0.05, 0.008, walnut, 0, Math.PI / 4);
        });
        const bounds = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(cx, cy, 2.59), new THREE.Vector3(0.22, 0.33, 0.34));
        books.push({ story, spine, bounds });
        i++;
        continue;
      }
      const h = 0.23 + (i * 3 + shelf * 2) % 7 * 0.02;
      box(x, y + 0.035 + h / 2, 2.68, 0.092, h, 0.29, [bottle, red, walnut, honey, "#3f505d"][(i + shelf) % 5]);
      box(x, y + h, 2.531, 0.092, 0.013, 0.015, brass);
    }
  }
  part("cylinder", oak, [0.74, 1.82, 2.84], [0.65, 0.108, 0.65], [quarter, 0, 0]);
  part("cylinder", ivory, [0.74, 1.82, 2.78], [0.55, 0.025, 0.55], [quarter, 0, 0]);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    box(0.74 - Math.sin(angle) * 0.23, 1.82 + Math.cos(angle) * 0.23, 2.765, 0.013, 0.04, 0.01, walnut, 0, angle);
  }
  // The clock faces -Z, so clockwise moves toward -X from twelve.
  function hand(angle: number, length: number, width: number, z: number) {
    box(0.74 - Math.sin(angle) * length / 2, 1.82 + Math.cos(angle) * length / 2,
      z, width, length, 0.009, walnut, 0, angle);
  }
  hand((3 + 3 / 60) * Math.PI / 6, 0.13, 0.025, 2.755);
  hand(3 * Math.PI / 30, 0.2, 0.015, 2.745);
  return { bookLift: createBookLift(book, cover), books, recordPlayer };
}

type ShelfVolume = { story: GaryStory; spine: THREE.Group; bounds: THREE.Box3 };

function bindShelfBooks({ assembly, box, shapes }: Kit, volumes: ShelfVolume[]) {
  const books = volumes.map(volume => {
    const { spine } = volume;
    // Each page block hinges on the binding's vertical axis.
    const halves = [-1, 1].map(side => {
      const half = assembly("Hinged pages", [0, 0, 0], () => {
        box(side * 0.086, 0, 0.14, 0.012, 0.31, 0.29, "#80252b");
        box(side * 0.04, 0, 0.142, 0.08, 0.296, 0.264, ivory);
      });
      spine.add(half);
      return half;
    });
    return { ...volume, halves };
  });
  let active: { book: typeof books[number]; rest: THREE.Vector3; start: number; revealed: boolean } | null = null;
  const destination = new THREE.Vector3();
  const pages: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  function reset() {
    if (!active) return;
    const { spine, halves } = active.book;
    spine.position.copy(active.rest);
    spine.quaternion.identity();
    spine.scale.setScalar(1);
    halves.forEach(half => {
      half.rotation.y = 0;
      half.position.z = 0;
    });
    for (const page of pages) {
      page.removeFromParent();
      page.material.map?.dispose();
      page.material.dispose();
    }
    pages.length = 0;
    active = null;
  }
  return {
    books, reset,
    get busy() { return active !== null; },
    avatarOpacity(now: number) {
      if (!active) return 1;
      const t = (now - active.start) / 1000;
      // Clear the flight path before the book lifts and return as it docks.
      return 1 - THREE.MathUtils.smootherstep(t, 0, 0.18)
        + THREE.MathUtils.smootherstep(t, 2.76, 2.96);
    },
    start(book: typeof books[number], now: number, family = "cursive") {
      reset();
      // Only the open volume needs writing. The plane geometry belongs to the room.
      book.halves.forEach((half, index) => {
        const map = bookPage(index ? book.story.introduction : book.story.title, family, index === 0);
        if (!map) return;
        const page = new THREE.Mesh(shapes.plane, new THREE.MeshBasicMaterial({ map }));
        page.position.set(index ? -0.001 : 0.001, 0, 0.142);
        page.rotation.y = index ? -quarter : quarter;
        page.scale.set(0.263, 0.295, 1);
        half.add(page);
        pages.push(page);
      });
      active = { book, rest: book.spine.position.clone(), start: now, revealed: false };
    },
    update(now: number, camera: THREE.Camera, read: (story: GaryStory) => void) {
      if (!active) return false;
      const { book, rest, start } = active;
      const { spine, halves } = book;
      const t = (now - start) / 1000;
      const ease = THREE.MathUtils.smootherstep;
      // Clear the shelf before turning the pages toward the viewer.
      const pull = ease(t, 0, 0.5) * (1 - ease(t, 2.52, 2.96));
      const lift = ease(t, 0.42, 1.18) * (1 - ease(t, 2, 2.58));
      const open = ease(t, 0.91, 1.52) * (1 - ease(t, 1.86, 2.22));
      const depth = Math.min(0.56, Math.max(0.15, rest.z - camera.position.z - 0.15));
      const fit = Math.min(1, depth * 2.6 / camera.projectionMatrix.elements[0]);
      destination.set(0, 0, -depth).applyQuaternion(camera.quaternion).add(camera.position);
      spine.position.copy(rest);
      spine.position.z -= Math.min(0.32, (rest.z - camera.position.z) * 0.5) * pull;
      spine.position.lerp(destination, lift);
      spine.position.y += Math.sin(lift * Math.PI) * 0.055;
      spine.quaternion.identity().slerp(camera.quaternion, lift);
      spine.scale.setScalar(1 + (fit - 1) * pull);
      halves[0].rotation.y = -1.42 * open;
      halves[1].rotation.y = 1.42 * open;
      // Lift the paper above the leather at the gutter as the binding unfolds.
      halves[0].position.z = halves[1].position.z = 0.014 * open;
      if (!active.revealed && t >= 1.72) {
        active.revealed = true;
        read(book.story);
      }
      if (t >= 2.96) reset();
      return !!active;
    },
  };
}

function wanderingDoor(pivot: THREE.Group, direction: number) {
  let time = -(9 + Math.random() * 60);
  let swing = 0, pause = 0, angle = 0;
  return (seconds: number, inKitchen: boolean) => {
    const previous = time;
    time += seconds;
    if (time < 0) return false;
    if (previous < 0) {
      swing = 3 + Math.random() * 2;
      pause = 2 + Math.random() * 4;
      angle = direction * THREE.MathUtils.degToRad(46 + Math.random() * 32);
    }
    const close = swing + pause;
    const end = close + swing;
    // Hold at full extension until the visitor leaves. Reverse a closing swing on re-entry.
    if (inKitchen && time > swing) {
      time = previous > close ? Math.max(close, previous - seconds) : swing;
    }
    const before = pivot.rotation.y;
    pivot.rotation.y = angle * (THREE.MathUtils.smootherstep(time, 0, swing) - THREE.MathUtils.smootherstep(time, close, end));
    if (time >= end) time = -(55 + Math.random() * 55);
    return before !== pivot.rotation.y;
  };
}

function kitchen({ box, round, part, furniture, halo, assembly: hinge, surfaces }: Kit) {
  const doors: ReturnType<typeof wanderingDoor>[] = [];
  function shelving(x: number, y: number, front: number, width: number, height: number, depth: number, color: string) {
    const z = front - depth / 2;
    // Recess the liner inside the shell so its edges never share an exterior face.
    box(x, y, front - depth + 0.022, width - 0.088, height - 0.1, 0.036, "#31342c");
    for (const side of [-1, 1]) {
      box(x + side * (width / 2 - 0.022), y, z, 0.044, height, depth, color);
      box(x, y + side * (height / 2 - 0.025), z, width - 0.088, 0.05, depth, color);
    }
    box(x, y, z, width - 0.088, 0.034, depth - 0.08, color);
  }
  // Enamel cabinets and a sink beneath the window.
  furniture(-1.37, -4.13, 3.9, 0.78);
  box(-1.37, 0.92, -4.11, 3.98, 0.07, 0.79, "#c2b9a2");
  for (let i = 0; i < 6; i++) {
    const x = -2.99 + i * 0.65;
    for (const upper of i < 3 ? [false, true] : [false]) {
      const y = upper ? 2.09 : 0.49;
      const z = upper ? -4.08 : -3.753;
      const front = () => {
        box(x, y, z, 0.625, upper ? 0.97 : 0.75, 0.05, upper ? "#819082" : "#728275");
        box(x, y, z + 0.03, upper ? 0.53 : 0.51, upper ? 0.86 : 0.62, 0.02, upper ? "#657465" : "#596e64");
        box(x + 0.22, upper ? 1.75 : 0.74, z + 0.073, 0.066, 0.046, 0.075, brass);
      };
      if (upper ? i === 0 || i === 2 : i === 1) {
        shelving(x, y, z - 0.026, 0.65, upper ? 1 : 0.79, upper ? 0.43 : 0.71, bottle);
        if (!upper) box(x, 0.048, -4.13, 0.65, 0.096, 0.71, bottle);
        for (let j = 0; j < 3; j++) round(x - 0.075, y + 0.03 + j * 0.026, z - 0.22, 0.27, 0.024, ivory);
        doors.push(wanderingDoor(hinge(`Cabinet ${upper ? "upper" : "lower"} ${i + 1}`, [x - 0.3125, y, z], front), -1));
      } else {
        box(x, upper ? 2.09 : 0.45, upper ? -4.32 : -4.13, 0.65, upper ? 1 : 0.9, upper ? 0.44 : 0.72, bottle);
        front();
      }
    }
  }
  box(-0.63, 0.96, -4.07, 0.94, 0.023, 0.5, iron);
  box(-0.63, 0.98, -4.07, 0.85, 0.02, 0.42, "#1e2321");
  round(-0.63, 1.09, -4.37, 0.046, 0.28, brass);
  box(-0.63, 1.21, -4.23, 0.045, 0.044, 0.31, brass);
  for (const x of [-2.76, -2.28]) for (const z of [-4.26, -3.93]) round(x, 0.97, z, 0.29, 0.03, iron);
  round(-2.28, 1.08, -4.26, 0.3, 0.21, red);
  round(-2.28, 1.2, -4.26, 0.32, 0.04, iron);
  round(-2.28, 1.24, -4.26, 0.064, 0.045, walnut);
  furniture(1.2, -4.01, 1.04, 0.94);
  shelving(1.2, 0.73, -3.695, 1.04, 1.46, 0.82, "#898873");
  for (const y of [0.37, 1.08]) box(1.2, y, -4.08, 0.95, 0.025, 0.68, "#b5b39b");
  part("soft", "#898873", [1.2, 1.78, -4.07], [1.04, 0.64, 0.89]);
  part("soft", "#d5ceb0", [1.2, 1.78, -3.6], [1.036, 0.61, 0.18]);
  box(0.88, 1.78, -3.47, 0.05, 0.4, 0.085, iron);
  const refrigerator = hinge("Refrigerator door", [1.718, 0.76, -3.6], () => {
    part("soft", "#d5ceb0", [1.2, 0.76, -3.6], [1.036, 1.39, 0.18]);
    box(0.88, 0.76, -3.47, 0.05, 0.4, 0.085, iron);
    box(1.29, 1.17, -3.498, 0.21, 0.29, 0.012, "#ffffff", 0, 0.12);
    part("ball", red, [1.31, 1.3, -3.476], [0.06, 0.06, 0.036]);
  });
  doors.push(wanderingDoor(refrigerator, 1));
  // Local to the swinging door, including the red magnet and a small tap margin.
  const groceryBounds = new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(1.29, 1.17, -3.482).sub(refrigerator.position),
    new THREE.Vector3(0.26, 0.34, 0.05));

  furniture(0.26, -2.1, 1.65, 1.18);
  round(0.27, 0.77, -2.1, 1.17, 0.09, honey);
  round(0.27, 0.39, -2.1, 0.155, 0.74, oak);
  round(0.27, 0.08, -2.1, 0.63, 0.12, oak);
  for (const sign of [-1, 1]) {
    round(0.27 + sign * 0.35, 0.83, -2.1, 0.3, 0.024, ivory);
    const x = 0.27 + sign * 0.73;
    box(x, 0.45, -2.1, 0.4, 0.07, 0.47, oak);
    for (const z of [-2.29, -1.91]) {
      round(x - sign * 0.16, 0.22, z, 0.048, 0.44, oak);
      round(x + sign * 0.16, 0.5, z, 0.048, 1, oak);
    }
    box(x + sign * 0.16, 0.88, -2.1, 0.05, 0.18, 0.4, oak);
  }
  round(-0.58, 2.58, -2.94, 0.018, 0.6, iron);
  part("shade", bottle, [-0.58, 2.27, -2.94], [0.6, 0.24, 0.6]);
  part("ball", surfaces.light, [-0.58, 2.14, -2.94], [0.22, 0.19, 0.22]);
  halo(-0.58, 2.09, -2.94, 1.15);
  const updateKitchenDoors = (seconds: number, inKitchen: boolean) => {
    let changed = false;
    for (const update of doors) if (update(seconds, inKitchen)) changed = true;
    return changed;
  };
  return { updateKitchenDoors, refrigerator, groceryBounds };
}

function stairHandrail({ part, round }: Kit) {
  const { topZ, bottomZ } = stairs;
  const x = 3.34, height = 0.89, diameter = 0.073;
  const run = topZ - bottomZ;
  const slope = Math.atan2(run, -cellar);
  const length = Math.hypot(cellar, run);
  part("cylinder", honey, [x, height + cellar / 2, (topZ + bottomZ) / 2],
    [diameter, length, diameter], [slope, 0, 0]);

  // Rounded returns meet the door casing at the top and the brick at the foot.
  for (const end of [0, 1]) {
    const y = height + cellar * end, z = topZ - run * end;
    const wall = end ? 3.55 : 3.4825;
    part("ball", honey, [x, y, z], [diameter, diameter, diameter]);
    round((x + wall) / 2, y, z, diameter, wall - x, honey, quarter);
    round(wall - 0.009, y, z, 0.115, 0.026, iron, quarter);
  }

  // Offset each saddle along the rail's downward normal so the mounting arm
  // stays entirely below the grip, even on this steep flight.
  for (const fraction of [0.16, 0.5, 0.84]) {
    const y = height + cellar * fraction, z = topZ - run * fraction;
    const dy = -Math.sin(slope), dz = Math.cos(slope);
    const armY = y + dy * 0.13, armZ = z + dz * 0.13;
    round(3.54, armY, armZ, 0.135, 0.03, iron, quarter);
    round(3.44, armY, armZ, 0.032, 0.2, iron, quarter);
    part("ball", iron, [x, armY, armZ], [0.034, 0.034, 0.034]);
    part("cylinder", iron, [x, y + dy * 0.088, z + dz * 0.088],
      [0.032, 0.084, 0.032], [slope - quarter, 0, 0]);
    part("box", iron, [x, y + dy * 0.041, z + dz * 0.041],
      [0.053, 0.105, 0.018], [slope, 0, 0]);
  }
}

function basement(kit: Kit) {
  const { box, round, panel, part, block, furniture, halo, surfaces } = kit;
  const { wallX, topZ, bottomZ, steps } = stairs;
  // The basement floor is the landing after the last riser.
  const treads = steps - 1;
  const run = (topZ - bottomZ) / treads;
  const rise = -cellar / steps;
  for (let i = 0; i < steps; i++) {
    const riserZ = topZ - i * run;
    const y = -(i + 1) * rise;
    // Tuck each riser under the finish above so their top faces never overlap.
    const riserHeight = rise - 0.01;
    box(2.77, y + riserHeight / 2, riserZ, 1.55, riserHeight, 0.025, walnut);
    if (i === treads) break;
    const z = riserZ - run / 2;
    box(2.77, y - 0.037, z, 1.56, 0.074, run + 0.035, oak);
    box(2.77, y, riserZ - run, 1.56, 0.012, 0.023, honey);
    const side = i % 2 ? 1 : -1;
    part("plane", side > 0 ? surfaces.rightFoot : surfaces.leftFoot,
      [2.77 + side * 0.095 + 0.045 * Math.sin(i), y + 0.002, z + 0.003],
      [0.098, run - 0.035, 1], [-quarter, -side * 0.12, 0]);
  }
  stairHandrail(kit);
  // The upstairs slab stops at the stairwell. Close its exposed depth on all
  // three sides, including the header over the basement entrance.
  const backZ = -4.6;
  const midZ = (topZ + backZ) / 2;
  for (const x of [wallX, 3.63]) {
    box(x, -0.104, midZ, 0.186, 0.214, topZ - backZ, surfaces.oak);
  }
  box(2.77, -0.104, backZ - 0.08, 1.56, 0.214, 0.186, surfaces.oak);
  box(2.79, 0.02, -4.55, 0.33, 0.42, 0.09, iron);
  box(2.79, 0.02, -4.48, 0.21, 0.31, 0.09, surfaces.shade);
  halo(2.79, 0.02, -4.37, 1);
  function masonry(x: number, z: number, w: number, d: number) {
    block(x, z, w, d, true);
    // Overlap the underside of the slab (-0.205) without reaching its finish.
    const top = -0.204;
    box(x, (cellar + top) / 2, z, w, top - cellar, d, surfaces.blocks);
  }
  box(0, cellar - 0.1, -0.8, 7.2, 0.2, 7.7, surfaces.concrete);
  for (const sign of [-1, 1]) masonry(sign * 3.63, -0.8, 0.16, 7.6);
  masonry(0, -4.68, 7.42, 0.16);
  masonry(0, 3.08, 7.42, 0.16);
  masonry(wallX, -2.18, 0.16, 2.42);
  masonry(2.77, topZ, 1.56, 0.16);
  for (let i = 0; i < 14; i++) {
    const z = -4.46 + i * 0.55;
    const cut = z < topZ;
    box(cut ? -0.86 : 0, -0.29, z, cut ? 5.37 : 7.1, 0.17, 0.1, oak);
  }
  for (const x of [-1.94, 1.56]) {
    block(x, -0.9, 0.19, 0.19, true);
    box(x, -1.5, -0.9, 0.19, 2.45, 0.19, oak);
    box(x, -0.43, -0.9, 0.49, 0.12, 0.24, walnut);
    box(x, -2.61, -0.9, 0.29, 0.22, 0.29, "#625d58");
  }
  for (const x of [-2.78, -2.51, 1.28]) {
    part("cylinder", iron, [x, -0.49, -0.8], [0.11, 7.6, 0.11], [quarter, 0, 0]);
    for (const z of [-3.2, -0.9, 1.3]) part("cylinder", "#75513c", [x, -0.49, z], [0.14, 0.096, 0.14], [quarter, 0, 0]);
  }
  for (const x of [-1.68, 1.68]) {
    box(x, -0.72, 2.945, 1.33, 0.54, 0.11, iron);
    panel(x, -0.72, 2.88, 1.19, 0.4, surfaces.glass, halfTurn);
    for (const offset of [-0.36, 0, 0.36]) box(x + offset, -0.72, 2.86, 0.035, 0.44, 0.05, iron);
  }
  // Bare bulb over an empty spindle chair.
  round(-0.58, -0.51, 0.28, 0.016, 0.6, walnut);
  round(-0.58, -0.776, 0.28, 0.086, 0.12, brass);
  part("ball", surfaces.light, [-0.58, -0.88, 0.28], [0.13, 0.16, 0.13]);
  halo(-0.58, -0.88, 0.28, 1.15);
  furniture(-2.83, 1.88, 1.03, 1.03, true);
  round(-2.83, cellar + 0.89, 1.88, 1, 1.78, "#667272");
  for (const y of [0.09, 1.18, 1.78]) round(-2.83, cellar + y, 1.88, 1.025, 0.074, iron);
  round(-2.83, -0.58, 1.88, 0.17, 0.72, iron);
  for (const [x, z, count] of [[2.85, 2.22, 2], [2.04, 2.26, 1], [-3, -2.48, 3], [-3, -1.59, 2]]) {
    furniture(x, z, 0.76, 0.8, true);
    for (let i = 0; i < count; i++) {
      const y = cellar + 0.31 + i * 0.63;
      box(x, y, z, 0.76, 0.62, 0.8, "#88633f");
      for (const offset of [-0.26, 0.26]) box(x, y + offset, z, 0.78, 0.074, 0.82, oak);
      box(x, y, z - 0.404, 0.76, 0.068, 0.035, honey, 0, 0.61);
    }
  }
}

function basementChair({ assembly, block, mat, surfaces, box, round }: Kit) {
  const obstacle = block(-0.56, 0.54, 0.58, 0.54, true);
  const chair = assembly("Basement chair", [-0.56, cellar, 0.54], () => {
    mat(-0.56, cellar + 0.018, 0.54, 1.34, 1.27, surfaces.shadow);
    box(-0.56, cellar + 0.49, 0.54, 0.57, 0.08, 0.54, honey);
    for (const x of [-0.79, -0.33]) {
      round(x, cellar + 0.24, 0.34, 0.052, 0.48, oak);
      round(x, cellar + 0.58, 0.76, 0.056, 1.16, oak);
    }
    for (let i = 0; i < 5; i++) round(-0.72 + i * 0.08, cellar + 0.79, 0.76, 0.031, 0.56, oak);
    box(-0.56, cellar + 1.07, 0.76, 0.57, 0.15, 0.072, oak);
  });
  return { chair, obstacle };
}

function chairVisibility({ chair, obstacle }: ReturnType<typeof basementChair>, obstacles: Obstacle[]) {
  // Include the contact shadow and keep a margin beyond the edges of the screen.
  const bounds = new THREE.Box3().setFromObject(chair).expandByScalar(0.1);
  let wait = 0;
  let seen = false;
  return (seconds: number, view: THREE.Frustum, eye: THREE.Vector3) => {
    const inView = view.intersectsBox(bounds);
    if (!seen) {
      if (!inView || eye.y >= 0) return;
      seen = true;
      wait = chair.visible ? 7 + Math.random() * 13 : 5 + Math.random() * 9;
    }
    wait -= seconds;
    if (wait > 0 || inView) return;
    if (chair.visible) {
      obstacles.splice(obstacles.indexOf(obstacle), 1);
    } else {
      if (eye.y < 0 && Math.hypot(eye.x - chair.position.x, eye.z - chair.position.z) < 0.95) return;
      obstacles.push(obstacle);
    }
    chair.visible = !chair.visible;
    seen = false;
  };
}
