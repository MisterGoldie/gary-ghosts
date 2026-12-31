import { DoubleSide, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3,
  type Camera, type Group } from "three";
import type { createPlayerGhost } from "../characters/player";
import type { WalkPose } from "../exploration/movement";

export function createAdmissionsNote(lobby: Group) {
  // The counter's staff-facing edge is x=-6.74, opposite the green sign.
  const home = new Vector3(-6.754,.82,.5);
  const paper = new PlaneGeometry(.23,.23,1,8);
  const vertices = paper.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    vertices.setZ(i,2*Math.max(0,-vertices.getY(i))**2);
  }
  const mesh = new Mesh(paper,new MeshBasicMaterial({color:"#ffe473",side:DoubleSide}));
  mesh.name = "Admissions sticky note";
  mesh.position.copy(home);
  mesh.rotation.set(0,-Math.PI/2,-.09);
  const rest = mesh.quaternion.clone();
  const target = new Vector3();
  lobby.add(mesh);
  let elapsed = -1;
  function nearby(p: WalkPose) {
    return elapsed < 0 && (p.floor ?? 0)===0 && p.x < home.x &&
      Math.hypot(p.x-home.x,p.z-home.z)<1.25;
  }
  return {
    mesh, nearby,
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
    },
    update(dt: number, reduced: boolean, camera: Camera, avatar: ReturnType<typeof createPlayerGhost> | null, carryingKey: boolean) {
      if (elapsed<0 || !mesh.visible) return false;
      elapsed = reduced ? 1 : elapsed+dt;
      const lift = MathUtils.smootherstep(elapsed,0,.65);
      if (avatar?.group.visible) {
        const {arm,palm} = carryingKey ? avatar.otherHand : avatar.carryHand;
        arm.rotation.x -= lift*1.32;
        arm.localToWorld(target.copy(palm));
        target.y += .09;
      } else {
        camera.localToWorld(target.set(0,0,-.56));
      }
      mesh.position.lerpVectors(home,target,lift);
      mesh.position.x -= .16*Math.sin(Math.PI*lift);
      mesh.quaternion.slerpQuaternions(rest,camera.quaternion,lift);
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
