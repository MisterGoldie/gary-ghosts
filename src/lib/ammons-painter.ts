import {
  CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Path,
  InstancedMesh, Matrix4, MeshPhongMaterial, Object3D, Shape, SphereGeometry,
  TubeGeometry, Vector2, Vector3, type BufferGeometry,
} from "three";
import painterIds from "@/data/v2-painters.json";

// Painter is an orientation in the final shuffle-source-map, absent from the traits.
const painters = new Set(painterIds);
const paintPink = "#ff00c9";
export function painterTool(id: number | undefined, side: number) {
  if (id === 288 && side > 0) return "Paintbrush"; // Cropped side portrait
  if (id !== undefined && painters.has(id)) return side > 0 ? "Paintbrush" : "Paint palette";
}

type Point = [number, number, number];
type Parts = {
  add(shape: BufferGeometry, color: string, position: Point, scale: Point, rotation?: Point): void;
  ball(color: string, position: Point, scale: Point, angle?: number): void;
};
const unit: Point = [1, 1, 1];

export function sculptPainterTool(tool: NonNullable<ReturnType<typeof painterTool>>,
  { add, ball }: Parts, hand: string) {
  function finger(...points: Point[]) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
    add(new TubeGeometry(curve, 10, 0.0065, 6), hand, [0, 0, 0], unit);
    ball(hand, points[points.length - 1], [0.0065, 0.0065, 0.0065]);
  }

  if (tool === "Paint palette") {
    const board = new Shape();
    board.moveTo(0.032, -0.025);
    board.bezierCurveTo(0.075, -0.024, 0.042, 0.022, -0.046, 0.038);
    board.bezierCurveTo(-0.121, 0.051, -0.16, -0.022, -0.165, -0.091);
    board.bezierCurveTo(-0.172, -0.189, -0.098, -0.199, -0.022, -0.141);
    board.bezierCurveTo(0.021, -0.11, 0.056, -0.058, 0.032, -0.025);
    const hole = new Path();
    hole.absellipse(-0.007, -0.042, 0.019, 0.031, 0, Math.PI * 2, false, -0.34);
    board.holes.push(hole);
    add(new ExtrudeGeometry(board, { depth: 0.01, bevelSize: 0.003, bevelThickness: 0.003,
      bevelSegments: 2, curveSegments: 12 }), "#463b34", [0, 0, 0.027], unit);
    finger([0, 0, 0], [0, -0.03, 0.018], [-0.005, -0.041, 0.046], [-0.018, -0.067, 0.049]);
    for (let i = 0; i < 4; i++) {
      const x = 0.018 - 0.015 * i;
      finger([x, 0, 0], [x - 0.009, -0.04, 0.009], [x - 0.022, -0.075, 0.018]);
    }
    function dab(color: string, x: number, y: number, angle: number) {
      ball(color, [x, y, 0.041], [0.033, 0.015, 0.008], angle);
      ball(color, [x - 0.007, y + 0.005, 0.041], [0.019, 0.016, 0.009], angle);
      ball("#ffe7cd", [x - 0.012, y + 0.011, 0.05], [0.005, 0.002, 0.001], 0.4);
    }
    dab("#f01412", -0.054, 0.001, -0.24);
    dab("#ffdf00", -0.114, -0.049, 1.47);
    dab("#ee00bf", -0.132, -0.127, -1.2);
    dab("#18752d", -0.056, -0.117, 0.48);
    ball("#ffdf00", [-0.081, -0.04, 0.042], [0.008, 0.005, 0.004]);
    ball("#ee00bf", [-0.105, -0.107, 0.042], [0.005, 0.007, 0.004]);
    return;
  }

  // Build along one tilted axis so the ferrule seats flush against the handle.
  const tilt = 0.15;
  function brush(shape: BufferGeometry, color: string, y: number) {
    add(shape, color, [0.018 + y * Math.sin(tilt), y * Math.cos(tilt), 0.036], unit, [0, 0, -tilt]);
  }
  brush(new CylinderGeometry(0.011, 0.004, 0.205, 12), "#ecc225", -0.021);
  brush(new CylinderGeometry(0.015, 0.012, 0.057, 12), "#dedbd2", 0.108);
  for (const y of [0.08, 0.136]) brush(new CylinderGeometry(0.016, 0.016, 0.005, 12), "#392b28", y);
  function tuft(color: string, ...profile: [number, number][]) {
    const shape = new LatheGeometry(profile.map(p => new Vector2(...p)), 16);
    const vertices = shape.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const bend = Math.max(0, vertices.getY(i) - 0.178);
      vertices.setX(i, vertices.getX(i) - 9 * bend * bend);
    }
    shape.computeVertexNormals();
    brush(shape, color, 0);
  }
  tuft("#67452e", [0.013, 0.136], [0.027, 0.159], [0.029, 0.18], [0, 0.195]);
  tuft(paintPink, [0.026, 0.16], [0.031, 0.17], [0.029, 0.189], [0.017, 0.211], [0, 0.237]);
}

export function attachBrushPaint(root: Object3D, brush: Object3D) {
  const material = new MeshPhongMaterial({
    color: paintPink, emissive: "#950067", specular: "#ffd4f4", shininess: 55,
  });
  const drops = Array.from({length: 8}, () => ({
    position: new Vector3(), velocity: new Vector3(), age: 0, life: 0, radius: 0,
  }));
  const mesh = new InstancedMesh(new SphereGeometry(1, 10, 8), material, drops.length + 1);
  mesh.name = "Wet brush paint";
  mesh.frustumCulled = false;
  mesh.count = 0;
  root.add(mesh);
  const inverse = new Matrix4(), shape = new Object3D();
  const bead = new Vector3(), tip = new Vector3(), last = new Vector3(), velocity = new Vector3();
  const up = new Vector3(0,1,0), direction = new Vector3();
  const dripSize = 0.010;
  const nextDrip = () => 3 + Math.random()*3;
  const nextFlick = () => 8 + Math.random()*6;
  let clock = 0, next = 0, drip = nextDrip(), flick = nextFlick();
  function draw(position: Vector3, axis: Vector3, radius: number, stretch: number) {
    shape.position.copy(position);
    shape.scale.set(radius, radius*stretch, radius);
    shape.quaternion.setFromUnitVectors(up, axis);
    shape.updateMatrix();
    mesh.setMatrixAt(mesh.count++, shape.matrix.premultiply(inverse));
  }
  function release(origin: Vector3, jump: boolean) {
    const drop = drops[next++ % drops.length];
    drop.age = 0;
    drop.life = jump ? 0.58 : 0.43;
    drop.radius = jump ? 0.005 + Math.random()*0.004 : dripSize;
    drop.position.copy(origin);
    drop.velocity.copy(velocity).multiplyScalar(0.65);
    drop.velocity.x += (Math.random()-0.5)*(jump ? 1.3 : 0.13);
    drop.velocity.z += (Math.random()-0.5)*(jump ? 1.3 : 0.13);
    drop.velocity.y += jump ? 0.65 + Math.random()*0.66 : -0.09;
  }
  return {
    material,
    dispose: () => mesh.dispose(),
    update(dt: number, hidden: boolean, reset: boolean) {
      mesh.count = 0;
      if (reset || hidden) {
        for (const drop of drops) drop.life = 0;
        clock = 0;
        if (hidden) return;
      }
      // Only attached paint follows the bristles. Detached drops keep their
      // world-space velocity even when the character turns or swings its arm.
      brush.updateWorldMatrix(true,false);
      inverse.copy(root.matrixWorld).invert();
      tip.set(0.022,0.237,0.036).applyMatrix4(brush.matrixWorld);
      velocity.subVectors(tip,last).divideScalar(Math.max(dt,0.001)).clampLength(0,2.5);
      if (!clock) velocity.setScalar(0);
      last.copy(tip);
      clock += dt;
      drip -= dt;
      flick -= dt * (1 + 0.15*velocity.length());
      const growth = Math.max(0,1-drip/0.56);
      bead.set(0.071,0.166,0.045).applyMatrix4(brush.matrixWorld);
      bead.y -= 0.016*growth*growth;
      if (drip <= 0) {
        release(bead,false);
        drip = nextDrip();
        flick = Math.max(flick, 1.5);
      } else if (growth > 0) draw(bead,up,dripSize*growth,1+growth);
      if (flick <= 0 && growth === 0) {
        const count = 1 + Math.floor(Math.random()*2);
        for (let i=0;i<count;i++) release(tip,true);
        flick = nextFlick();
        drip = Math.max(drip, 1.5);
      }
      for (const drop of drops) {
        if (drop.age >= drop.life) continue;
        drop.position.addScaledVector(drop.velocity,dt);
        drop.velocity.y -= 5.8*dt;
        drop.age += dt;
        const scale = Math.min(1,(drop.life-drop.age)/0.14);
        if (scale <= 0) continue;
        draw(drop.position,direction.copy(drop.velocity).normalize(),drop.radius*scale,
          1+Math.min(1,drop.velocity.length()*0.4));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
