import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture, DodecahedronGeometry, Group, InstancedMesh,
  InstancedBufferAttribute, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  RGBAFormat, SRGBColorSpace, UnsignedByteType, type Texture,
} from "three";
import { weatherSurfaces } from "../exploration/weather";
import { buildingLayer, hospitalShadowShader } from "../exploration/ceiling-shadows";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { chapel, hospitalSurface, type DrawerPlan, type Plan, type RoomPlan, type Surface } from "./plan";
import { addChapelGlass } from "./chapel-glass";
import { corridorFixtures } from "./layout";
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
  tile: [.46, 0],
};
const surfaceReliefCode: Record<Surface, number> = {
  wood: 1,
  steel: 2,
  plaster: 3,
  masonry: 5,
  tile: 4,
  enamel: 0,
  fabric: 0,
  rubber: 0,
  glass: 0,
};

export function softRadialTexture(white = false) {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + .5 - size / 2) / (size / 2);
    const dy = (y + .5 - size / 2) / (size / 2);
    const edge = Math.max(0, 1 - dx * dx - dy * dy);
    if (white) data.fill(255, (y * size + x) * 4, (y * size + x) * 4 + 3);
    data[(y * size + x) * 4 + 3] = Math.round(edge * edge * 255);
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function weatherSign(ctx: CanvasRenderingContext2D, width: number, height: number, text: string) {
  let seed = 2166136261;
  for (const char of text) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.save();
  const grime = ctx.createLinearGradient(0, 0, 0, height);
  grime.addColorStop(0, "rgba(16, 18, 14, 0.7)");
  grime.addColorStop(.24, "rgba(33, 27, 18, 0.22)");
  grime.addColorStop(.65, "rgba(196, 182, 138, 0.12)");
  grime.addColorStop(1, "rgba(19, 20, 14, 0.62)");
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, width, height);

  // Broad, uneven stains remain visible at the actual in-world sign size.
  for (let i=0;i<Math.max(5,Math.round(width/65));i++) {
    const x=random()*width, y=random()*height, radius=14+random()*32;
    const stain=ctx.createRadialGradient(x,y,0,x,y,radius);
    stain.addColorStop(0, i%3===0 ? "rgba(177,145,91,.27)" : "rgba(13,20,13,.46)");
    stain.addColorStop(.55,"rgba(51,43,25,.16)");
    stain.addColorStop(1,"rgba(51,43,25,0)");
    ctx.fillStyle=stain;
    ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
  }
  const flecks = Math.min(240, Math.max(48, Math.round(width / 4)));
  for (let i = 0; i < flecks; i++) {
    const side = Math.floor(random() * 4);
    const x = side < 2 ? random() * width : side === 2 ? random() * height * .12 : width - random() * height * .12;
    const y = side < 2 ? (side === 0 ? random() * height * .14 : height - random() * height * .14) : random() * height;
    ctx.fillStyle = random() < .58 ? "rgba(30, 23, 15, 0.72)" : "rgba(196, 167, 119, 0.64)";
    const w=2+random()*10, h=2+random()*7;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(x+w*.7,y-1);
    ctx.lineTo(x+w,y+h*.4);
    ctx.lineTo(x+w*.45,y+h);
    ctx.lineTo(x-1,y+h*.6);
    ctx.closePath();
    ctx.fill();
  }

  const streaks = Math.max(4, Math.round(width / 65));
  for (let i = 0; i < streaks; i++) {
    const x = random() * width;
    const y = random() < .7 ? 0 : height * (.74 + random() * .1);
    const length=height*(.14+random()*.42);
    const runoff=ctx.createLinearGradient(0,y,0,y+length);
    runoff.addColorStop(0,"rgba(108,63,28,.65)");
    runoff.addColorStop(.35,"rgba(30,29,17,.4)");
    runoff.addColorStop(1,"rgba(30,29,17,0)");
    ctx.fillStyle = runoff;
    ctx.fillRect(x, y, 2 + random()*4, length);
  }
  ctx.restore();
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
  type Piece = { matrix: Matrix4; color: Color; roughness: number; metalness: number; relief: number };
  const solids: Piece[] = [], lights: Piece[] = [], rounds: Piece[] = [], foliage: Piece[] = [], metals: Piece[] = [];
  const rounded: Piece[] = [];
  const equipmentDetail: ((reduced: boolean) => void)[] = [];
  const tubes: {mesh: InstancedMesh; slot: number; fixture: number; tint: Color}[] = [];
  const unlit = new Color("#393c36"), tubeColor = new Color();
  function setHallwayPower(power: number[]) {
    for (const {mesh,slot,fixture,tint} of tubes) {
      mesh.setColorAt(slot,tubeColor.lerpColors(unlit,tint,power[fixture]**2));
      mesh.instanceColor!.needsUpdate=true;
    }
  }
  const contactShadows: Matrix4[] = [];
  const cleanup: (() => void)[] = [];

  function box(x: number, y: number, z: number, w: number, h: number, d: number,
    color: string, kind: Plan["boxes"][number][7] = "detail", tilt = 0, surface?: Surface, yaw = 0) {
    const batch = kind === "rounded" || kind === "roundedSolid" ? rounded :
      kind === "light" ? lights : kind === "round" ? rounds : kind === "foliage" ? foliage : kind === "metal" ? metals : solids;
    const matrix = new Matrix4().makeScale(w,h,d);
    if (tilt) matrix.premultiply(new Matrix4().makeRotationX(tilt));
    if (yaw) matrix.premultiply(new Matrix4().makeRotationY(yaw));
    const finish = surface ?? hospitalSurface(color,kind);
    const response = surfaceResponse[finish];
    const tint = new Color(color);
    // Give ceiling diffusers headroom above white before tone mapping.
    if (kind === "light" && plan.ceilingHeight && y >= 3.18 && h <= .06 && Math.max(w,d) > 1)
      tint.multiplyScalar(color === "#bdc7ac" ? 1.4 : 5);
    batch.push({ matrix: matrix.setPosition(x,y,z), color: tint,
      roughness: response[0], metalness: response[1], relief: surfaceReliefCode[finish] });
    if (kind === "solid" || kind === "roundedSolid") obstacles.push({ left: x-w/2, right: x+w/2, back: z-d/2, front: z+d/2 });
    const bottom = y - h / 2;
    if (plan.ceilingHeight && (kind === "solid" || kind === "roundedSolid" || kind === "metal") &&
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
    weatherSign(ctx, canvas.width, canvas.height, text);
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

  for (const [x,y,z,w,h,d,color,kind,tilt,surface,yaw] of plan.boxes) {
    if (kind === "window") box(x,y,z,w,h,d,night ? "#efc487" : color,night ? "light" : "detail",tilt,surface,yaw);
    else box(x,y,z,w,h,d,color,kind,tilt,surface,yaw);
  }
  for (const args of plan.signs) sign(...args);

  for (const batch of [solids, lights, rounds, foliage, metals, rounded]) {
    if (!batch.length) continue;
    const shape = batch === rounded ? new RoundedBoxGeometry(1,1,1,2,.09) : batch === foliage ? new DodecahedronGeometry(.5,1)
      : batch === rounds ? new CylinderGeometry(0.5, 0.5, 1, 12) : new BoxGeometry();
    const material = batch === lights ? new MeshBasicMaterial() : new MeshStandardMaterial({ roughness: 0.9 });
    if (material instanceof MeshStandardMaterial && batch !== foliage) {
      const metal = batch === metals || (batch === rounds && !!plan.ceilingHeight);
      weather([material], metal ? .8 : 1, metal ? .68 : 0, "instance");
    }
    if (material instanceof MeshStandardMaterial) {
      shape.setAttribute("instanceRoughness", new InstancedBufferAttribute(
        new Float32Array(batch.map(piece => piece.roughness)), 1));
      shape.setAttribute("instanceMetalness", new InstancedBufferAttribute(
        new Float32Array(batch.map(piece => piece.metalness)), 1));
      shape.setAttribute("instanceSurface", new InstancedBufferAttribute(
        new Float32Array(batch.map(piece => piece.relief)), 1));
      const compile = material.onBeforeCompile.bind(material);
      const indoor = !!plan.ceilingHeight && batch !== foliage;
      material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        shader.vertexShader = `attribute float instanceRoughness;
          attribute float instanceMetalness;
          attribute float instanceSurface;
          varying float vInstanceRoughness;
          varying float vInstanceMetalness;
          varying float vHospitalSurface;
        ` + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
          vInstanceRoughness = instanceRoughness;
          vInstanceMetalness = instanceMetalness;
          vHospitalSurface = instanceSurface;`);
        shader.fragmentShader = `varying float vInstanceRoughness;
          varying float vInstanceMetalness;
          varying float vHospitalSurface;
        ` + shader.fragmentShader
          .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
            roughnessFactor = clamp(vInstanceRoughness +
              ${indoor ? "weatherTile * (0.26 * dirt + 0.2 * tileGrout)" : "0.0"}, 0.04, 1.0);`)
          .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
            // Reduce sky fill on tile without dimming the overhead fixtures.
            ${indoor ? "reflectedLight.indirectDiffuse *= 1.0 - 0.55 * weatherTile;" : ""}`)
          .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
            metalnessFactor = clamp(vInstanceMetalness, 0.0, 1.0);`);
        if (indoor) shader.fragmentShader = hospitalShadowShader(shader.fragmentShader, true);
      };
      material.customProgramCacheKey = () => indoor ? "hospital-interior-tile-lighting"
        : batch === foliage ? "hospital-foliage" : "hospital-exterior-relief";
    }
    const mesh = new InstancedMesh(shape, material, batch.length);
    batch.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
      if (batch===lights && plan.ceilingHeight) {
        const m=matrix.elements;
        const fixture=corridorFixtures.findIndex(f=>f.y===m[13] && f.z===m[14] && Math.abs(m[12])===.16);
        if (fixture>=0) tubes.push({mesh,slot:i,fixture,tint:color});
      }
    });
    mesh.castShadow = mesh.receiveShadow = batch !== lights;
    if (plan.ceilingHeight && (batch === rounded || batch === rounds)) {
      // Same instance transforms, surface finishes and collision extents.
      const simple = batch === rounded ? new RoundedBoxGeometry(1,1,1,1,.09)
        : new CylinderGeometry(.5,.5,1,8);
      for (const key of ["instanceRoughness", "instanceMetalness", "instanceSurface"]) {
        simple.setAttribute(key, shape.getAttribute(key));
      }
      equipmentDetail.push(reduced => { mesh.geometry = reduced ? simple : shape; });
      cleanup.push(() => simple.dispose());
    }
    if (plan.ceilingHeight && mesh.castShadow) mesh.layers.enable(buildingLayer);
    group.add(mesh);
    cleanup.push(() => { mesh.dispose(); material.dispose(); shape.dispose(); });
  }
  if (contactShadows.length) {
    const texture = softRadialTexture();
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
  return { group, doors, rooms, obstacles, addPoster, setHallwayPower,
    reduceEquipmentDetail(reduced: boolean) { for (const set of equipmentDetail) set(reduced); },
    dispose() { cleanup.forEach(release => release()); group.clear(); } };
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
