import { DoubleSide, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3,
  type Camera, type Group } from "three";
import type { createPlayerGhost, HandReach } from "../characters/player";
import type { WalkPose } from "../exploration/movement";

export function createStickyNote(floor: Group, name: string, text: string, home: Vector3, yaw: number) {
  const normal = new Vector3(Math.sin(yaw),0,Math.cos(yaw));
  const paper = new PlaneGeometry(.23,.23,1,8);
  const vertices = paper.attributes.position;
  function curl(amount: number) {
    for (let i=0;i<vertices.count;i++) {
      const edge=Math.max(0,-vertices.getY(i));
      vertices.setZ(i,2*edge**2+amount*Math.sin(edge/.115*Math.PI*.8));
    }
    vertices.needsUpdate=true;
    paper.computeBoundingSphere();
  }
  for (let i=0;i<vertices.count;i++) {
    vertices.setZ(i,2*Math.max(0,-vertices.getY(i))**2);
  }
  const mesh = new Mesh(paper,new MeshBasicMaterial({color:"#ffe473",side:DoubleSide}));
  mesh.name = name + " sticky note";
  mesh.position.copy(home);
  mesh.rotation.set(0,yaw,-.09);
  const rest = mesh.quaternion.clone();
  const target = new Vector3();
  floor.add(mesh);
  let elapsed = -1;
  let start: WalkPose;
  const reach: HandReach = {side:1,facing:yaw+Math.PI,point:new Vector3(),weight:0,lean:.1};
  function nearby(p: WalkPose) {
    return elapsed < 0 && (p.floor ?? 0)===floor.position.y &&
      (p.x-home.x)*normal.x + (p.z-home.z)*normal.z > 0 &&
      Math.hypot(p.x-home.x,p.z-home.z)<.9;
  }
  return {
    mesh, nearby, text,
    get active() { return elapsed>=0; },
    take(p: WalkPose) {
      if (!nearby(p)) return false;
      start={...p};
      elapsed = 0;
      return true;
    },
    approach(p: WalkPose, side: number, dt: number) {
      if (elapsed<0 || !mesh.visible) return;
      const t=elapsed+dt, ease=MathUtils.smootherstep;
      const align=ease(t,0,.36);
      p.x=MathUtils.lerp(start.x,home.x+normal.x*.42+normal.z*side*.18,align);
      p.z=MathUtils.lerp(start.z,home.z+normal.z*.42-normal.x*side*.18,align);
      reach.side=side;
      reach.weight=ease(t,.06,.38)*(1-ease(t,.45,.72));
      reach.curl=.78*ease(t,.34,.46);
      floor.localToWorld(reach.point.copy(home));
      reach.point.y-=.065;
      return reach;
    },
    reset() {
      elapsed = -1;
      mesh.visible = true;
      mesh.position.copy(home);
      mesh.quaternion.copy(rest);
      curl(0);
    },
    update(dt: number, reduced: boolean, camera: Camera, avatar: ReturnType<typeof createPlayerGhost> | null, carryingKey: boolean) {
      if (elapsed<0 || !mesh.visible) return false;
      elapsed = reduced ? 1 : elapsed+dt;
      const lift = MathUtils.smootherstep(elapsed,avatar ? .4 : 0,.7);
      // The lower edge peels first, then a small flutter settles at the grip.
      curl(reduced ? 0 : .028*Math.sin(Math.PI*lift)+
        .006*Math.sin(elapsed*24)*Math.sin(Math.PI*lift));
      if (avatar?.group.visible) {
        const hand = carryingKey ? avatar.otherHand : avatar.carryHand;
        const {arm,palm} = hand;
        hand.curl(.78*MathUtils.smootherstep(elapsed,.34,.46));
        arm.rotation.x -= lift*1.32;
        arm.localToWorld(target.copy(palm));
        target.y += .09;
      } else {
        camera.localToWorld(target.set(0,0,-.56));
      }
      floor.worldToLocal(target);
      mesh.position.lerpVectors(home,target,avatar ? MathUtils.smootherstep(elapsed,.4,.48) : lift);
      if (!avatar) mesh.position.addScaledVector(normal,.16*Math.sin(Math.PI*lift));
      mesh.quaternion.slerpQuaternions(rest,camera.quaternion,lift);
      if (!reduced) mesh.rotateZ(.055*Math.sin(elapsed*13)*Math.sin(Math.PI*lift));
      if (elapsed<.9) return false;
      mesh.visible = false;
      return true;
    },
    dispose() {
      mesh.removeFromParent();
      paper.dispose();
      mesh.material.dispose();
    },
  };
}
