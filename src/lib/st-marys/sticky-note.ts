import { DoubleSide, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3,
  type Camera, type Group } from "three";
import type { createPlayerGhost } from "../characters/player";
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
      elapsed = 0;
      return true;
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
      const lift = MathUtils.smootherstep(elapsed,0,.65);
      // The lower edge peels first, then a small flutter settles at the grip.
      curl(reduced ? 0 : .028*Math.sin(Math.PI*lift)+
        .006*Math.sin(elapsed*24)*Math.sin(Math.PI*lift));
      if (avatar?.group.visible) {
        const {arm,palm} = carryingKey ? avatar.otherHand : avatar.carryHand;
        arm.rotation.x -= lift*1.32;
        arm.localToWorld(target.copy(palm));
        target.y += .09;
      } else {
        camera.localToWorld(target.set(0,0,-.56));
      }
      floor.worldToLocal(target);
      mesh.position.lerpVectors(home,target,lift);
      mesh.position.addScaledVector(normal,.16*Math.sin(Math.PI*lift));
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
