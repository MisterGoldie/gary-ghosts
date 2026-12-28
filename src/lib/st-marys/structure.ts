import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, DodecahedronGeometry, Group, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace,
} from "three";
import type { Plan } from "./plan";
import type { Bounds } from "../exploration/movement";

// Batch by shape and finish. Only solid walls and furniture block a walker.
export function structure(plan: Plan, night = false) {
  const group = new Group();
  group.name = plan.name;
  const obstacles: Bounds[] = [];
  type Piece = { matrix: Matrix4; color: Color };
  const solids: Piece[] = [], lights: Piece[] = [], rounds: Piece[] = [], foliage: Piece[] = [];
  const cleanup: (() => void)[] = [];

  function box(x: number, y: number, z: number, w: number, h: number, d: number,
    color: string, kind: "solid" | "light" | "round" | "foliage" | "detail" = "detail") {
    const batch = kind === "light" ? lights : kind === "round" ? rounds : kind === "foliage" ? foliage : solids;
    batch.push({ matrix: new Matrix4().makeScale(w, h, d).setPosition(x, y, z), color: new Color(color) });
    if (kind === "solid") obstacles.push({ left: x-w/2, right: x+w/2, back: z-d/2, front: z+d/2 });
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
    ctx.font = "bold 65px Georgia, serif";
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, canvas.width/2, 63, canvas.width - 36);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    const plate = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map }));
    plate.position.set(x, y, z);
    plate.rotation.y = yaw;
    group.add(plate);
    cleanup.push(() => { map.dispose(); plate.material.dispose(); plate.geometry.dispose(); });
  }

  for (const [x,y,z,w,h,d,color,kind] of plan.boxes) {
    if (kind === "window") box(x,y,z,w,h,d,night ? "#efc487" : color,night ? "light" : "detail");
    else box(x,y,z,w,h,d,color,kind);
  }
  for (const args of plan.signs) sign(...args);

  for (const batch of [solids, lights, rounds, foliage]) {
    if (!batch.length) continue;
    const shape = batch === foliage ? new DodecahedronGeometry(.5)
      : batch === rounds ? new CylinderGeometry(0.5, 0.5, 1, 12) : new BoxGeometry();
    const material = batch === lights ? new MeshBasicMaterial() : new MeshStandardMaterial({ roughness: 0.9, flatShading: batch === foliage });
    const mesh = new InstancedMesh(shape, material, batch.length);
    batch.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = batch !== lights;
    group.add(mesh);
    cleanup.push(() => { mesh.dispose(); material.dispose(); shape.dispose(); });
  }
  const doors: Group[] = [];
  for (const { x, z, leaf } of plan.doors ?? []) {
    const door = structure(leaf, night);
    door.group.position.set(x, 0, z);
    group.add(door.group);
    doors.push(door.group);
    cleanup.push(door.dispose);
  }
  return { group, doors, obstacles, dispose() { cleanup.forEach(release => release()); group.clear(); } };
}

export type HospitalModel = ReturnType<typeof structure>;
