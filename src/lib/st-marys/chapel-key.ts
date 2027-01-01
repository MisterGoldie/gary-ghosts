import {
  BoxGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, TorusGeometry, Vector3, Quaternion,
  type Camera,
} from "three";
import type { createPlayerGhost, HandReach } from "../characters/player";
import { blocks, type WalkPose } from "../exploration/movement";
import { levelAt } from "./layout";
import type { Drawer } from "./structure";

export const staffLounge = 409;

// The origin is the bow of the key, where it rests between the fingers.
function brassKey() {
  const key = new Group();
  key.name = "Chapel key 509";
  const brass = new MeshStandardMaterial({
    color: "#ffcb59", metalness: .42, roughness: .36, emissive: "#63310a",
  });
  const ring = new Mesh(new TorusGeometry(.045,.009,8,32),brass);
  key.add(ring);
  function bar(x: number, y: number, w: number, h: number) {
    const mesh = new Mesh(new BoxGeometry(w,h,.018),brass);
    mesh.position.set(x,y,0);
    key.add(mesh);
  }
  bar(0,-.154,.019,.23);
  bar(0,-.065,.04,.018);
  bar(0,-.212,.032,.012);
  bar(.022,-.236,.046,.014);
  bar(.016,-.259,.037,.016);
  return { mesh:key, brass };
}

export function createChapelKey(root: Group, drawer: Drawer, chapelOpen = false) {
  const { mesh, brass } = brassKey();
  drawer.group.add(mesh);
  mesh.position.set(-.19,.689,-.158);
  mesh.rotation.set(-Math.PI/2,0,Math.PI/2);
  let status: "drawer" | "carried" | "used" = chapelOpen ? "used" : "drawer";
  mesh.visible = !chapelOpen;
  let elapsed = 0;
  let action: {start: WalkPose; time: number; side: number} | undefined;
  const pickupReach: HandReach = {side:1, facing:Math.PI, point:new Vector3(), weight:0};
  const from = new Vector3();
  const grip = new Vector3();
  const previousGrip = new Vector3();
  let gripReady = false, swing = 0, swingSpeed = 0;
  const startRotation = mesh.quaternion.clone();
  const lockRotation = new Quaternion();
  const vertical = new Vector3(0,1,0);
  const turnToLock = new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-Math.PI/2);

  function prompt(p: WalkPose) {
    if (action || status !== "drawer" || levelAt(p.floor ?? 0)!==4 || p.onSteps) return;
    const aisle = (p.z-drawer.z)*drawer.dz;
    if (aisle < 0 || aisle > 1.28 || Math.abs(p.x-drawer.x) > .62) return;
    if (drawer.progress === 1) return "Take key";
    // Check the full sweep so the player can step out of the way if needed.
    const remaining = (drawer.travel || .56) * (1-MathUtils.smootherstep(drawer.progress,0,1));
    if (blocks(drawer.barrier,p.x,p.z-drawer.dz*remaining)) return "Step back";
    if (!drawer.travel) return "Open drawer";
  }

  function interact(p: WalkPose, side?: number) {
    const request = prompt(p);
    if (request === "Open drawer") {
      drawer.travel = .56;
      drawer.duration = .72;
    } else if (request === "Take key") {
      if (side) action={start:{...p},time:0,side};
      root.attach(mesh);
      from.copy(mesh.position);
      startRotation.copy(mesh.quaternion);
      status = "carried";
    }
  }

  return {
    mesh, prompt, interact,
    get busy() { return !!action; },
    get reach() { return action ? pickupReach : undefined; },
    finishAction() { action=undefined; },
    advance(p: WalkPose, dt: number, reduced: boolean) {
      if (!action) return;
      const {start,side}=action;
      const {smootherstep:ease,lerp}=MathUtils;
      const t=action.time+=dt;
      if (reduced || t>=.86) { action=undefined; return; }
      const align=ease(t,0,.42);
      p.x=lerp(start.x,from.x+side*.18,align);
      p.z=lerp(start.z,drawer.z+.93,align);
      pickupReach.side=side;
      pickupReach.lean=.3;
      pickupReach.weight=ease(t,.12,.43)*(1-ease(t,.55,.86));
      pickupReach.curl=ease(t,.4,.5);
      pickupReach.point.copy(from);
      pickupReach.point.y+=.28*ease(t,.5,.68);
    },
    get status() { return status; },
    get collecting() { return status === "carried" && elapsed < 1.35; },
    unlock() {
      if (status !== "carried") return;
      status = "used";
      mesh.visible = false;
    },
    update(dt: number, reduced: boolean, avatar: ReturnType<typeof createPlayerGhost> | null,
      camera: Camera, reach?: {point: Vector3; weight: number; twist?: number}) {
      if (status !== "carried") return;
      const inserting = reach?.twist !== undefined ? reach.weight : 0;
      elapsed += dt;
      const { smootherstep: ease } = MathUtils;
      const pickup = reduced ? 1 : ease(elapsed,.2,.66);
      const inspect = reduced ? 0 : ease(elapsed,0,.52)*(1-ease(elapsed,.84,1.35));
      mesh.visible = avatar ? avatar.group.visible : elapsed < 1.35 || inserting > 0;
      if (!mesh.visible) return;
      if (avatar) {
        const { arm, palm } = avatar.carryHand;
        // The player's pose is rebuilt every frame before this adjustment.
        if (!reach) arm.rotation.x -= (.32 + .98*inspect)*(1-(action ? pickupReach.weight : 0));
        avatar.carryHand.curl(action ? pickupReach.curl ?? 0 : 1);
        arm.localToWorld(grip.copy(palm));
        // Hand movement drives a damped swing. The key settles when held still.
        const step=Math.min(dt,.05);
        if (!gripReady || grip.distanceToSquared(previousGrip)>.5 || reduced || inserting>0) {
          swing=swingSpeed=0;
          gripReady=true;
        } else if (step>0) {
          const heading=avatar.group.rotation.y;
          const travel=(grip.x-previousGrip.x)*Math.sin(heading)+(grip.z-previousGrip.z)*Math.cos(heading);
          swingSpeed+=(-24*swing-8*swingSpeed)*step-travel*4;
          swing=MathUtils.clamp(swing+swingSpeed*step,-.22,.22);
        }
        previousGrip.copy(grip);
        mesh.rotation.set(swing,avatar.group.rotation.y,0,"YXZ");
      } else {
        camera.localToWorld(grip.set(.08,.04-(reduced ? 0 : .5*ease(elapsed,.94,1.35)),-.64));
        mesh.quaternion.copy(camera.quaternion);
      }
      if (action && avatar && !reduced) {
        mesh.position.lerpVectors(from,grip,ease(elapsed,.43,.5));
        mesh.quaternion.slerp(startRotation,1-ease(elapsed,.5,.72));
        return;
      }
      mesh.position.lerpVectors(from,grip,pickup);
      // Rise above the front of the drawer before crossing toward the hand.
      mesh.position.y += .32 * ease(elapsed,0,.25) * (1-pickup) + .13 * Math.sin(Math.PI*pickup);
      if (pickup < 1) mesh.quaternion.slerp(startRotation,1-pickup);
      if (inserting > 0 && reach) {
        mesh.position.lerp(reach.point,inserting);
        lockRotation.setFromAxisAngle(vertical,(reach.twist ?? 0)*Math.PI/2);
        mesh.quaternion.slerp(lockRotation.premultiply(turnToLock),inserting);
      }
    },
    dispose() {
      mesh.removeFromParent();
      for (const part of mesh.children) (part as Mesh).geometry.dispose();
      brass.dispose();
    },
  };
}
