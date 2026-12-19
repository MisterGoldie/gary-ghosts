import { Box3, MathUtils, Mesh, Raycaster, Vector2, Vector3, type Camera, type Object3D } from "three";

function createLift(animate: (lift: number, open: number, elapsed: number) => void) {
  let started: number | null = null;
  let revealed = false;

  function reset() {
    started = null;
    revealed = false;
    animate(0, 0, 0);
  }

  return {
    reset,
    start(now: number) {
      if (started === null) started = now;
    },
    update(now: number, showNote: () => void) {
      if (started === null) return false;
      const elapsed = (now - started) / 1000;
      const lift = MathUtils.smootherstep(elapsed, 0, 0.75) * (1 - MathUtils.smootherstep(elapsed, 1.6, 2.3));
      const open = MathUtils.smootherstep(elapsed, 0.36, 1.15) * (1 - MathUtils.smootherstep(elapsed, 1.6, 2.17));
      animate(lift, open, elapsed);
      if (!revealed && elapsed >= 1.5) {
        revealed = true;
        showNote();
      }
      if (elapsed >= 2.3) reset();
      return started !== null;
    },
  };
}

export function createBookLift(book: Object3D, cover: Object3D) {
  const rest = book.position.clone();
  const rotation = book.rotation.clone();
  return createLift((lift, open, elapsed) => {
    book.position.y = rest.y + lift * (0.42 + 0.015 * Math.sin(elapsed * 6));
    if (lift) book.rotation.set(-0.12 * lift, rotation.y + 0.36 * lift, 0.06 * lift, "YXZ");
    else book.rotation.copy(rotation);
    cover.rotation.x = open ? -2.35 * open : 0;
  });
}

export function createNoteLift(note: Object3D, flap: Object3D) {
  const rest = note.position.clone();
  const lift = createLift((progress, open, elapsed) => {
    note.position.set(rest.x + progress * 0.22, rest.y + progress * (0.62 + 0.012 * Math.sin(elapsed * 6)), rest.z);
    note.rotation.set(Math.PI / 2 - progress * 0.78, -0.28 - progress * 1.04, -0.05 * progress, "YXZ");
    flap.rotation.x = 3.04 * (1 - open);
  });
  lift.reset();
  return lift;
}

// Enclose all three rotated books, including their spines, without covering the table.
const bookBounds = new Box3(new Vector3(-1.42, 0.505, 0.57), new Vector3(-0.92, 0.71, 0.97));

export function hitsLivingRoomBook(camera: Camera, room: Object3D, x: number, y: number,
  bounds: { left: number; top: number; width: number; height: number }) {
  return hitsClue(camera, room, x, y, bounds, bookBounds);
}

export function hitsClue(camera: Camera, room: Object3D, x: number, y: number,
  bounds: { left: number; top: number; width: number; height: number }, target: Box3, parent?: Object3D,
  targetRoot?: Object3D) {
  if (bounds.width <= 0 || bounds.height <= 0) return false;
  const pointer = new Vector2((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2);
  if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return false;
  camera.updateMatrixWorld();
  const ray = new Raycaster();
  ray.setFromCamera(pointer, camera);
  parent?.updateWorldMatrix(true, false);
  const localRay = parent ? ray.ray.clone().applyMatrix4(parent.matrixWorld.clone().invert()) : ray.ray;
  const hit = localRay.intersectBox(target, new Vector3());
  if (!hit) return false;
  if (parent) hit.applyMatrix4(parent.matrixWorld);
  room.updateMatrixWorld(true);
  const distance = ray.ray.origin.distanceTo(hit);
  // Walls and furniture block the interaction; decorative light sprites do not.
  const blockers = targetRoot ? room.children.filter(child => child !== targetRoot) : room.children;
  return !ray.intersectObjects(blockers, true).some(intersection => {
    if (intersection.distance >= distance - 0.001 || !(intersection.object instanceof Mesh)) return false;
    const materials = Array.isArray(intersection.object.material) ? intersection.object.material : [intersection.object.material];
    return materials.some(material => material.visible && material.depthWrite);
  });
}

export function hitsPorchShoes(camera: Camera, room: Object3D, pair: Object3D, x: number, y: number,
  bounds: { left: number; top: number; width: number; height: number }, touch: boolean) {
  const box: Box3 = pair.userData.bounds;
  const hit = (px: number, py: number) => hitsClue(camera, room, px, py, bounds, box, undefined, pair);
  if (hit(x, y)) return true;
  if (!touch) return false;
  // Give fingers an extra 22 CSS pixels even when the shoes are far away.
  // Test the adjusted ray too, so walls still block the interaction.
  const center = box.getCenter(new Vector3()).project(camera);
  if (center.z < -1 || center.z > 1) return false;
  const dx = bounds.left + (1 + center.x) * bounds.width / 2 - x;
  const dy = bounds.top + (1 - center.y) * bounds.height / 2 - y;
  const fraction = 22 / Math.max(22, Math.hypot(dx, dy));
  return hit(x + dx * fraction, y + dy * fraction);
}

type Pointer = { pointerId: number; clientX: number; clientY: number; pointerType?: string };

export function createInteriorGesture<T>(hitTest: (x: number, y: number, touch: boolean) => T,
  turn: (dx: number, dy: number) => void, activate: (target: T) => void,
  touchTolerance: (target: T) => number = () => 8) {
  let drag: { id: number; startX: number; startY: number; x: number; y: number; moved: boolean; target: T; tolerance: number } | null = null;
  return {
    start(event: Pointer & { button: number; isPrimary: boolean }) {
      if (!event.isPrimary || drag) { drag = null; return false; }
      if (event.button !== 0) return false;
      const touch = event.pointerType === "touch";
      const target = hitTest(event.clientX, event.clientY, touch);
      drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY,
        x: event.clientX, y: event.clientY, moved: false, target, tolerance: touch ? touchTolerance(target) : 8 };
      return true;
    },
    move(event: Pointer) {
      if (drag?.id !== event.pointerId) return;
      // Allow normal finger jitter without rotating the book out from under a tap.
      if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= drag.tolerance) return;
      drag.moved = true;
      turn(event.clientX - drag.x, event.clientY - drag.y);
      drag.x = event.clientX;
      drag.y = event.clientY;
    },
    end(event: Pointer) {
      if (drag?.id !== event.pointerId) return;
      const target = drag.target;
      const tap = !drag.moved && target && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= drag.tolerance;
      drag = null;
      if (tap && hitTest(event.clientX, event.clientY, event.pointerType === "touch") === target) activate(target);
    },
    cancel() { drag = null; },
  };
}
