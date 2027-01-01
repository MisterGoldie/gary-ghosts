import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture, DodecahedronGeometry, Group, InstancedMesh,
  InstancedBufferAttribute, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  RGBAFormat, SRGBColorSpace, UnsignedByteType, type Texture,
} from "three";
import { weatherSurfaces } from "../exploration/weather";
import { chapel, hospitalSurface, type DrawerPlan, type Plan, type RoomPlan, type Surface } from "./plan";
import { addChapelGlass } from "./chapel-glass";
import type { Bounds } from "../exploration/movement";

const surfaceResponse: Record<Surface | "generic", [roughness: number, metalness: number]> = {
  generic: [.9, 0],
  plaster: [.94, 0],
  wood: [.78, 0],
  enamel: [.4, .02],
  steel: [.52, .32],
  fabric: [.95, 0],
  rubber: [.86, 0],
  glass: [.16, 0],
  masonry: [.92, 0],
};

function contactShadowTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + .5 - size / 2) / (size / 2);
    const dy = (y + .5 - size / 2) / (size / 2);
    const edge = Math.max(0, 1 - dx * dx - dy * dy);
    data[(y * size + x) * 4 + 3] = Math.round(edge * edge * 255);
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

// Batch by shape and finish. Only solid walls and furniture block a walker.
export function structure(plan: Plan, night = false) {
  // Share one noise field, anchored to each wing or moving door leaf.
  const textures = new Set<Texture>();
  const weather = weatherSurfaces(textures, { ceilingHeight: plan.ceilingHeight, localSpace: true });
  const model = assemble(plan, night, weather);
  return { ...model, dispose() {
    model.dispose();
    textures.forEach(texture => texture.dispose());
  } };
}

function assemble(plan: Plan, night: boolean, weather: ReturnType<typeof weatherSurfaces>) {
  const group = new Group();
  group.name = plan.name;
  const obstacles: Bounds[] = [];
  type Piece = { matrix: Matrix4; color: Color; roughness: number; metalness: number };
  const solids: Piece[] = [], lights: Piece[] = [], rounds: Piece[] = [], foliage: Piece[] = [], metals: Piece[] = [];
  const contactShadows: Matrix4[] = [];
  const cleanup: (() => void)[] = [];

  function box(x: number, y: number, z: number, w: number, h: number, d: number,
    color: string, kind: Plan["boxes"][number][7] = "detail", tilt = 0, surface?: Surface) {
    const batch = kind === "light" ? lights : kind === "round" ? rounds : kind === "foliage" ? foliage : kind === "metal" ? metals : solids;
    const matrix = new Matrix4().makeScale(w,h,d);
    if (tilt) matrix.premultiply(new Matrix4().makeRotationX(tilt));
    const response = surfaceResponse[surface ?? hospitalSurface(color,kind)];
    batch.push({ matrix: matrix.setPosition(x,y,z), color: new Color(color),
      roughness: response[0], metalness: response[1] });
    if (kind === "solid") obstacles.push({ left: x-w/2, right: x+w/2, back: z-d/2, front: z+d/2 });
    const bottom = y - h / 2;
    if (plan.ceilingHeight && (kind === "solid" || kind === "metal") &&
        bottom >= -.035 && bottom <= .025 && h >= .08 && h <= 2.5 &&
        w <= 5.2 && d <= 5.2 && w * d <= 12) {
      contactShadows.push(new Matrix4().makeScale(Math.max(.3, w * 1.35), 1, Math.max(.3, d * 1.35))
        .setPosition(x, .014, z));
    }
  }

  function sign(text: string, x: number, y: number, z: number, width: number, height: number,
    yaw = 0, background = "#183635", ink = "#f3e4bd") {
    if (typeof document === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(1024, Math.round(120 * width / height));
    canvas.height = 120;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, 120);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, canvas.width-12, 108);
    // Georgia's old-style digits dip below the uppercase baseline.
    ctx.font = /\d/.test(text) ? 'bold 65px "Times New Roman", Times, serif' : "bold 65px Georgia, serif";
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const metrics = ctx.measureText(text);
    const baseline = (canvas.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    ctx.fillText(text, canvas.width/2, baseline, canvas.width - 36);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    const plate = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map }));
    plate.position.set(x, y, z);
    plate.rotation.y = yaw;
    group.add(plate);
    cleanup.push(() => { map.dispose(); plate.material.dispose(); plate.geometry.dispose(); });
  }

  for (const [x,y,z,w,h,d,color,kind,tilt,surface] of plan.boxes) {
    if (kind === "window") box(x,y,z,w,h,d,night ? "#efc487" : color,night ? "light" : "detail");
    else box(x,y,z,w,h,d,color,kind,tilt,surface);
  }
  for (const args of plan.signs) sign(...args);

  for (const batch of [solids, lights, rounds, foliage, metals]) {
    if (!batch.length) continue;
    const shape = batch === foliage ? new DodecahedronGeometry(.5)
      : batch === rounds ? new CylinderGeometry(0.5, 0.5, 1, 12) : new BoxGeometry();
    const material = batch === lights ? new MeshBasicMaterial() : new MeshStandardMaterial({ roughness: 0.9, flatShading: batch === foliage });
    if (material instanceof MeshStandardMaterial && batch !== foliage) {
      const metal = batch === metals || (batch === rounds && !!plan.ceilingHeight);
      weather([material], metal ? .8 : 1, metal ? .68 : 0);
    }
    if (material instanceof MeshStandardMaterial) {
      shape.setAttribute("instanceRoughness", new InstancedBufferAttribute(
        new Float32Array(batch.map(piece => piece.roughness)), 1));
      shape.setAttribute("instanceMetalness", new InstancedBufferAttribute(
        new Float32Array(batch.map(piece => piece.metalness)), 1));
      const compile = material.onBeforeCompile.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        shader.vertexShader = `attribute float instanceRoughness;
          attribute float instanceMetalness;
          varying float vInstanceRoughness;
          varying float vInstanceMetalness;
        ` + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
          vInstanceRoughness = instanceRoughness;
          vInstanceMetalness = instanceMetalness;`);
        shader.fragmentShader = `varying float vInstanceRoughness;
          varying float vInstanceMetalness;
        ` + shader.fragmentShader
          .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
            roughnessFactor = clamp(vInstanceRoughness, 0.04, 1.0);`)
          .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
            metalnessFactor = clamp(vInstanceMetalness, 0.0, 1.0);`);
      };
      material.customProgramCacheKey = () => "hospital-instance-surface-response";
    }
    const mesh = new InstancedMesh(shape, material, batch.length);
    batch.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = batch !== lights;
    group.add(mesh);
    cleanup.push(() => { mesh.dispose(); material.dispose(); shape.dispose(); });
  }
  if (contactShadows.length) {
    const texture = contactShadowTexture();
    const shape = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const material = new MeshBasicMaterial({
      color: "#171316", map: texture, transparent: true, opacity: .28,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, toneMapped: false,
    });
    const mesh = new InstancedMesh(shape, material, contactShadows.length);
    mesh.name = "Hospital furniture contact shadows";
    contactShadows.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    cleanup.push(() => { mesh.dispose(); material.dispose(); shape.dispose(); texture.dispose(); });
  }
  const doors: Group[] = [];
  for (const { x, z, leaf } of plan.doors ?? []) {
    const door = assemble(leaf, night, weather);
    door.group.position.set(x, 0, z);
    group.add(door.group);
    doors.push(door.group);
    cleanup.push(door.dispose);
  }
  function addDrawer({tray, ...info}: DrawerPlan): Drawer {
    const panel = assemble(tray,night,weather);
    panel.group.rotation.y = Math.atan2(info.dx,info.dz);
    group.add(panel.group);
    cleanup.push(panel.dispose);
    const barrier = { left:0, right:0, back:0, front:0 };
    obstacles.push(barrier);
    const drawer = { ...info, group:panel.group, barrier, progress:0, wait:0, hold:0, duration:0, travel:0 };
    placeDrawer(drawer,0);
    return drawer;
  }
  const rooms: SideDoor[] = (plan.rooms ?? []).map(({ number, name, side, z, leaf, handle, drawer }) => {
    if (number===chapel && typeof document !== "undefined") cleanup.push(addChapelGlass(group,z));
    const panel = assemble(leaf, night, weather);
    const hinge = panel.group;
    hinge.position.set(side*2,0,z-.83);
    const lever = assemble(handle, night, weather);
    lever.group.position.set(0,1,1.47);
    hinge.add(lever.group);
    cleanup.push(lever.dispose);
    group.add(hinge);
    cleanup.push(panel.dispose);
    const barrier = { left: side*2-.06, right: side*2+.06, back:z-.83, front:z+.83 };
    obstacles.push(barrier);
    return { number, name, side, z, hinge, lever:lever.group, barrier, progress:0, opening:false,
      wait:0, creep:0, hold:0, drawer:drawer && addDrawer(drawer) };
  });
  function addPoster(map: Texture, alphaMap: Texture | null) {
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    const material = new MeshStandardMaterial({
      map, alphaMap, alphaTest: .48, color: "#e5cfa6", roughness: 1,
      emissive: "#514432", emissiveMap: map,
    });
    weather([material], .86, 0);
    const poster = new Mesh(new PlaneGeometry(1.42*576/799,1.42),material);
    poster.name = "Torn waiting room poster";
    // Sample the same local weather coordinates as the wall behind the paper.
    poster.geometry.rotateZ(-.032).rotateY(Math.PI).translate(6.7,2.1,4.896);
    group.add(poster);
    cleanup.push(() => {
      poster.geometry.dispose();
      material.dispose();
      alphaMap?.dispose();
    });
  }
  return { group, doors, rooms, obstacles, addPoster, dispose() { cleanup.forEach(release => release()); group.clear(); } };
}

export type HospitalModel = ReturnType<typeof structure>;
export type Drawer = Omit<DrawerPlan,"tray"> & {
  group: Group; barrier: Bounds; progress: number;
  wait: number; hold: number; duration: number; travel: number;
};

export function placeDrawer(drawer: Drawer, distance: number) {
  const { x,z,dx,dz,width,group,barrier } = drawer;
  group.position.set(x+dx*distance,0,z+dz*distance);
  const reach = distance+.13;
  barrier.left = x+(dx ? Math.min(0,dx*reach) : -width/2);
  barrier.right = x+(dx ? Math.max(0,dx*reach) : width/2);
  barrier.back = z+(dz ? Math.min(0,dz*reach) : -width/2);
  barrier.front = z+(dz ? Math.max(0,dz*reach) : width/2);
}

export type SideDoor = Omit<RoomPlan,"leaf" | "handle" | "drawer"> & {
  hinge: Group;
  lever: Group;
  barrier: Bounds;
  progress: number;
  opening: boolean;
  wait: number;
  creep: number;
  hold: number;
  drawer?: Drawer;
};
