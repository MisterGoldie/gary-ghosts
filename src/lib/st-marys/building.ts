import { Group, MathUtils, Vector3, type Camera } from "three";
import { advance, blocks, type Bounds, type WalkKey, type WalkPose } from "../exploration/movement";
import { elevation, elevatorZ, levelAt, levels, stairs, storey, type Level } from "./layout";
import { floorPlan, type InteriorPlans } from "./plan";
import { structure, type SideDoor } from "./structure";

export function buildHospital(plans: InteriorPlans) {
  const group = new Group();
  const floors = levels.map(level => {
    const floor = structure(floorPlan(plans,level));
    floor.group.position.y = elevation(level);
    floor.group.updateMatrix();
    floor.group.matrixAutoUpdate = false;
    group.add(floor.group);
    return floor;
  });
  const obstacles = floors.map(floor => floor.obstacles);
  return { group, floors, obstacles,
    show(level: Level) {
      // Neighbouring landings are visible through the stairwells.
      floors.forEach((floor,i) => { floor.group.visible = Math.abs(i+1-level)<=1; });
    },
    dispose() {
      floors.forEach(floor => floor.dispose());
      group.clear();
    },
  };
}
export type Building = ReturnType<typeof buildHospital>;

export function roomAt(model: Building, p: WalkPose) {
  const rooms = model.floors[levelAt(p.floor ?? 0)-1].rooms;
  return rooms.find(room => Math.abs(p.z-room.z)<3 && p.x*room.side>=2);
}

export function nearbyDoor(model: Building, p: WalkPose) {
  const rooms = model.floors[levelAt(p.floor ?? 0)-1].rooms;
  return rooms.find(room => {
    const toward = p.x*room.side;
    return !room.opening && toward<2 && Math.abs(p.z-room.z)<2.2 &&
      (toward>.35 || (toward>=-.75 && Math.sin(p.yaw)*room.side>.45));
  });
}

export function openRoom(room: SideDoor) {
  room.opening = true;
}

export function updateRoomDoors(model: Building, p: WalkPose, dt: number, reduced: boolean) {
  const level = levelAt(p.floor ?? 0);
  for (const [i,floor] of model.floors.entries()) for (const room of floor.rooms) {
    const { z, side, hinge, barrier } = room;
    const distance = Math.abs(p.z-z);
    // Allow a continuous walk through the door, including on touch devices.
    if (level===i+1 && distance<.61 && p.x*side>1.22 && p.x*side<2) openRoom(room);
    if (level!==i+1 || distance>3.7) room.opening = false;
    const target = room.opening ? 1 : 0;
    if (room.progress===target) continue;
    room.progress = reduced ? target : MathUtils.clamp(room.progress+(room.opening?1:-1)*dt/.68,0,1);
    const angle = MathUtils.smootherstep(room.progress,0,1)*Math.PI/2;
    hinge.rotation.y = side*angle;
    // Keep the swinging panel solid as it folds against the inside jamb.
    const tip = side*(2+1.66*Math.sin(angle));
    barrier.left = Math.min(side*2,tip)-.06;
    barrier.right = Math.max(side*2,tip)+.06;
    barrier.front = z-.83+1.66*Math.cos(angle)+.06;
  }
}

export function advanceHospital(p: WalkPose, floors: Bounds[][], keys: Set<WalkKey>, dt: number) {
  advance(p,floors[levelAt(p.floor ?? 0)-1],keys,dt,(pose,walls,x,z) => {
    if (walls.some(wall => blocks(wall,x,z))) return false;
    // Negative x climbs out of the hall. Positive x descends. Both paths
    // meet on the same half-height landing, even when walking backwards.
    const run = MathUtils.clamp((Math.abs(z)-stairs.start)/stairs.run,0,1);
    const offset = (x<0 ? 1 : -1)*run*storey/2;
    const base = Math.round(((pose.floor ?? 0)-offset)/storey);
    const height = base*storey+offset;
    if (height < 0 || height > elevation(5) || Math.abs(height-(pose.floor ?? 0))>.12) return false;
    pose.floor = height;
    pose.onSteps = run>0 && run<1;
    return true;
  });
}

export function nearElevator(p: WalkPose) {
  return Math.abs(p.x)<1.8 && Math.abs(p.z-elevatorZ)<2.8;
}

export function createRide(model: Building, camera: Camera, from: Level, to: Level) {
  const start = camera.position.clone();
  const forward = camera.getWorldDirection(new Vector3());
  const initial = Math.atan2(forward.x,-forward.z);
  const turn = Math.atan2(Math.sin(Math.PI/2-initial),Math.cos(Math.PI/2-initial));
  const travel = .46 + Math.abs(from-to)*.22;
  const arrival = 3.1+travel;
  const duration = arrival+2.45;
  const exit = { x: .12, z:elevatorZ, floor:elevation(to), yaw:-Math.PI/2, pitch:-.06 };
  function slide(level: Level, fraction: number) {
    model.floors[level-1].doors.forEach((door,i) => {
      door.position.z = elevatorZ + (i===0?-1:1)*(.5+fraction);
    });
  }
  function pose(t: number) {
    const { smootherstep: ease, lerp } = MathUtils;
    const align = ease(t,0,.92), enter = ease(t,.9,2.32);
    const leave = ease(t,arrival+.68,arrival+2.1);
    const level = t < 3.1+travel/2 ? from : to;
    // Change storeys behind closed doors with the lens inside the matching cab.
    slide(from,ease(t,.36,1.15)-ease(t,2.32,3.1));
    slide(to,ease(t,arrival,arrival+.78)-ease(t,arrival+1.78,duration));
    camera.position.set(lerp(start.x,.12,align)+3.54*(enter-leave),
      lerp(start.y,elevation(level)+1.51,align),lerp(start.z,elevatorZ,align));
    const yaw = initial+turn*align-Math.PI*ease(t,2.13,3.42);
    camera.rotation.set(lerp(Math.asin(forward.y),-.06,align),-yaw,0,"YXZ");
    return level;
  }
  return { duration, pose, exit };
}
