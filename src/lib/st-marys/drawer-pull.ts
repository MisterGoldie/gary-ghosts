import { MathUtils, Vector3 } from "three";
import type { HandReach } from "../characters/player";
import { blocks, type WalkPose } from "../exploration/movement";
import { placeDrawer, type Drawer } from "./structure";

export function drawerPrompt(drawer: Drawer, p: WalkPose) {
  const {x,z,dx,dz}=drawer;
  const aisle=(p.x-x)*dx+(p.z-z)*dz;
  if (p.onSteps || aisle<0 || aisle>1.28 || Math.abs((p.x-x)*dz-(p.z-z)*dx)>.62) return;
  const remaining=(drawer.travel || .56)*(1-MathUtils.smootherstep(drawer.progress,0,1));
  if (blocks(drawer.barrier,p.x-dx*remaining,p.z-dz*remaining)) return "Step back";
  if (!drawer.travel) return "Open drawer";
}

export function beginPull(drawer: Drawer, pose: WalkPose, side: number) {
  const {x,z,dx,dz}=drawer;
  const start={...pose};
  const reach: HandReach={side, facing:Math.atan2(-dx,-dz),point:new Vector3(),weight:0,lean:.105};
  let time=0;
  drawer.duration=.72;
  drawer.travel=.56;
  function finish() {
    drawer.progress=1;
    placeDrawer(drawer,drawer.travel);
  }
  return {
    drawer,reach,finish,
    advance(p: WalkPose,dt: number,reduced: boolean) {
      const t=time+=dt;
      if (reduced || t>=1.63) { finish(); return true; }
      const {smootherstep:ease,lerp}=MathUtils;
      const align=ease(t,0,.62);
      drawer.progress=MathUtils.clamp((t-.68)/drawer.duration,0,1);
      const distance=drawer.travel*ease(drawer.progress,0,1);
      placeDrawer(drawer,distance);
      // Follow the panel's actual travel, with the chosen shoulder over its center.
      p.x=lerp(start.x,x+dz*side*.18+dx*.49,align)+dx*distance;
      p.z=lerp(start.z,z-dx*side*.18+dz*.49,align)+dz*distance;
      const turn=Math.atan2(-dx,dz)-start.yaw;
      p.yaw=start.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*align;
      reach.weight=ease(t,.12,.59)*(1-ease(t,1.45,1.63));
      reach.curl=ease(t,.57,.68)*(1-ease(t,1.4,1.53));
      drawer.group.localToWorld(reach.point.set(0,.75,.112));
      return false;
    },
  };
}
