import { Box3, InstancedMesh, MathUtils, Matrix4, Ray, Vector3, type Camera, type Object3D } from "three";
import type { WalkPose } from "./movement";

// Cache room solids once. A full raycast on every frame would test thousands
// of triangles in the furniture, decorations and imported porch shoes.
export function createFollowCamera(room: Object3D) {
  const fixed: Box3[] = [];
  const moving: { parent: Object3D; local: Box3; world: Box3 }[] = [];
  const matrix = new Matrix4();
  const size = new Vector3();
  room.traverse(mesh => {
    if (!(mesh instanceof InstancedMesh) || !mesh.parent || mesh.geometry.type === "PlaneGeometry") return;
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const box = mesh.geometry.boundingBox!.clone().applyMatrix4(matrix);
      box.getSize(size);
      if (Math.max(size.x, size.y, size.z) < 0.26) continue;
      if (mesh.parent === room) fixed.push(box.expandByScalar(0.09));
      else if (!mesh.parent.matrixAutoUpdate && mesh.parent.parent === room) {
        // Static storeys have a fixed offset. Avoid transforming every tile each frame.
        fixed.push(box.applyMatrix4(mesh.parent.matrix).expandByScalar(0.09));
      } else moving.push({ parent: mesh.parent, local: box, world: new Box3() });
    }
  });

  const ray = new Ray();
  // Both camera sweeps reach at most 2.18 units. Cache a larger region
  // through small steps and turns, including both sides of a landing.
  const nearby: Box3[] = [];
  const center = new Vector3(Infinity,Infinity,Infinity);
  const region = new Box3();
  function refreshNearby() {
    if (center.distanceToSquared(ray.origin) < .75**2) return;
    center.copy(ray.origin);
    region.set(center,center).expandByScalar(3);
    nearby.length = 0;
    for (const box of fixed) if (region.intersectsBox(box)) nearby.push(box);
  }
  const hit = new Vector3();
  const boom = new Vector3();
  let reach = 0;
  function limit(box: Box3) {
    if (box.containsPoint(ray.origin)) { reach = 0; return; }
    if (ray.intersectBox(box, hit)) reach = Math.min(reach, hit.distanceTo(ray.origin));
  }
  function clearance() {
    reach = boom.length();
    ray.direction.copy(boom).normalize();
    nearby.forEach(limit);
    for (const entry of moving) if (entry.parent.visible) limit(entry.world);
    return reach;
  }

  let distance = 0;
  let lift = 0;
  return {
    reset() { distance = 0; lift = 0; },
    place(camera: Camera, pose: WalkPose, dt: number, snap: boolean) {
      for (const { parent, local, world } of moving) {
        parent.updateWorldMatrix(true, false);
        world.copy(local).applyMatrix4(parent.matrixWorld).expandByScalar(0.09);
      }
      const floor = pose.floor ?? 0;
      const pitch = pose.pitch;
      const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw);
      const angle = MathUtils.clamp(0.23 - pitch, -0.36, 1.15);
      ray.origin.set(pose.x, floor + 1.01, pose.z);
      refreshNearby();
      boom.set(-sin * Math.cos(angle), Math.sin(angle), cos * Math.cos(angle)).multiplyScalar(2.18);
      // Near a wall, rise over the sheet instead of pushing through the wall.
      const roomBehind = clearance();
      const wanted = 1 - MathUtils.smoothstep(roomBehind, 0.45, 1.65);
      const instant = snap || !distance;
      lift = instant ? wanted : MathUtils.damp(lift, wanted, 11, dt);
      const horizontal = MathUtils.lerp(2.18, Math.max(0.1, roomBehind - 0.02), lift);
      boom.x *= horizontal / 2.18;
      boom.z *= horizontal / 2.18;
      boom.y = MathUtils.lerp(boom.y, 0.55 + angle * 0.43, lift);
      const allowed = clearance();
      // Retract immediately but extend gradually after passing a doorway.
      distance = instant ? allowed : Math.min(allowed, MathUtils.damp(distance, allowed, 9, dt));
      camera.position.copy(ray.origin).addScaledVector(ray.direction, distance);
      const tilt = MathUtils.lerp(-Math.asin(ray.direction.y), -angle - 0.5, lift);
      // Let the player look above and below the normal orbit limits.
      const extra = pitch > 0.59 ? pitch - 0.59 : Math.min(0, pitch + 0.92);
      camera.rotation.set(MathUtils.clamp(tilt + extra, -1.48, 1.25), -pose.yaw, 0, "YXZ");
      return MathUtils.smoothstep(distance, 0.29, 0.82);
    },
  };
}
