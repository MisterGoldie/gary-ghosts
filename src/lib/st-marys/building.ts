import { Group, MathUtils, Vector3, type Camera } from "three";
import { advance, blocks, type Bounds, type WalkKey, type WalkPose } from "../exploration/movement";
import { elevation, elevatorZ, levelAt, levels, stairs, storey, type Level } from "./layout";
import { chapel, chapelWidth, floorPlan, type InteriorPlans } from "./plan";
import { placeDrawer, structure, type Drawer, type SideDoor } from "./structure";
import type { HandReach } from "../characters/player";
import { createChapelKey, staffLounge } from "./chapel-key";
import { createStickyNote } from "./sticky-note";
import { beginPull, drawerPrompt } from "./drawer-pull";

const unlockDuration = .85;
type RoomEntry = {
  room: SideDoor;
  start: WalkPose;
  stance: {x:number; z:number};
  time: number;
  approach: number;
  reach: HandReach & { twist?: number };
  unlocking: boolean;
  cameraOffset: number;
};

export function buildHospital(plans: InteriorPlans, openedRooms = new Set<number>()) {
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
  // Measure this device's actual frame delivery. Ignore tab resumes and
  // isolated loading stalls, and require sustained headroom before restoring.
  let reduced = false, frames = 0, seconds = 0, streak = 0;
  for (const floor of floors) for (const room of floor.rooms) {
    room.opening = openedRooms.has(room.number);
    if (room.opening) placeDoor(room,1);
  }
  const key = createChapelKey(group,floors[3].rooms.find(room=>room.number===staffLounge)!.drawer!,openedRooms.has(chapel));
  const notes = [
    createStickyNote(floors[0].group,"Admissions","23UNSS",new Vector3(-6.754,.82,.5),-Math.PI/2),
    createStickyNote(floors[1].group,"Laboratory","QQH7F4",new Vector3(8.12,.8,-3.664),Math.PI),
  ];
  return { group, floors, obstacles, key, openedRooms, entry: null as RoomEntry | null,
    pull: null as ReturnType<typeof beginPull> | null,
    get handling() { return !!this.pull || key.busy; },
    get handReach() { return this.pull?.reach ?? key.reach; },
    get activeNote() { return notes.find(note=>note.active); },
    nearbyNote(p: WalkPose) { return notes.find(note=>note.nearby(p)); },
    sampleFrame(delta: number) {
      if (delta <= 0 || delta > .25) {
        frames = seconds = streak = 0;
        return;
      }
      frames++;
      seconds += delta;
      if (seconds < 1) return;
      const fps = frames / seconds;
      frames = seconds = 0;
      streak = (reduced ? fps > 50 : fps < 28) ? streak + 1 : 0;
      if (streak < (reduced ? 10 : 2)) return;
      streak = 0;
      reduced = !reduced;
      for (const floor of floors) floor.reduceEquipmentDetail(reduced);
    },
    show(level: Level, height = elevation(level)) {
      // Keep the same pair of storeys across the half-landing. Restore the
      // opposite stair flight as we approach the next corridor.
      floors.forEach((floor,i) => { floor.group.visible = Math.abs(i*storey-height) <= storey+.75; });
    },
    dispose() {
      key.dispose();
      notes.forEach(note=>note.dispose());
      floors.forEach(floor => floor.dispose());
      group.clear();
    },
  };
}
export type Building = ReturnType<typeof buildHospital>;

export function roomAt(model: Building, p: WalkPose) {
  const rooms = model.floors[levelAt(p.floor ?? 0)-1].rooms;
  return rooms.find(room => {
    const start = room.z-3;
    return p.x*room.side>=2 && p.z>start && p.z<start+(room.number===chapel ? chapelWidth : 6);
  });
}

export function nearbyDoor(model: Building, p: WalkPose) {
  if (model.entry || p.onSteps) return;
  const rooms = model.floors[levelAt(p.floor ?? 0)-1].rooms;
  return rooms.find(room => {
    const toward = p.x*room.side;
    return !room.opening && room.progress<=.16 && toward>=1.2 && toward<2 && Math.abs(p.z-room.z)<.68;
  });
}

export function drawerAction(model: Building,p: WalkPose) {
  if (model.handling) return;
  const room=roomAt(model,p);
  if (room?.number===staffLounge) return model.key.prompt(p);
  if (room?.drawer) return drawerPrompt(room.drawer,p);
}

export function interactDrawer(model: Building,p: WalkPose,side?: number) {
  const drawer=roomAt(model,p)?.drawer;
  const action=drawerAction(model,p);
  if (!drawer || !action) return false;
  if (action==="Open drawer") {
    if (side) model.pull=beginPull(drawer,p,side);
    else {
      drawer.travel=.56;
      drawer.duration=.72;
    }
  } else if (action==="Take key") model.key.interact(p,side);
  return true;
}

export function hospitalAction(model: Building, p: WalkPose) {
  if (model.entry || model.handling || p.onSteps) return "";
  if (model.nearbyNote(p)) return "Pick up note";
  const door = nearbyDoor(model,p);
  if (door?.number === chapel && model.key.status === "drawer") return "Locked";
  if (door) return "Open";
  if (nearElevator(p)) return "Elevator";
  return drawerAction(model,p) ?? "";
}

export function beginRoomEntry(model: Building, p: WalkPose, preferredHand?: number) {
  const room = nearbyDoor(model,p);
  if (!room) return false;
  const unlocking = room.number === chapel && model.key.status !== "used";
  if (unlocking && model.key.status !== "carried") return false;
  const hand = preferredHand ?? -room.side;
  const stance = { x:room.side*1.52, z:room.z+.53+hand*room.side*.25 };
  const distance = Math.hypot(p.x-stance.x,p.z-stance.z);
  room.creep = room.hold = 0;
  model.entry = {
    room, unlocking, start:{...p}, stance, time:0,
    approach:Math.max(.42,distance/1.45) + (unlocking ? unlockDuration : 0),
    reach:{side:hand, facing:room.side*Math.PI/2, point:new Vector3(), weight:0},
    cameraOffset:0,
  };
  return true;
}

export function cancelRoomEntry(model: Building) {
  if (model.entry) model.entry.room.lever.rotation.x = 0;
  model.entry = null;
}

// Keep the approach, latch, moving hand target and collision panel on one clock.
function advanceEntry(entry: RoomEntry, p: WalkPose, dt: number, reduced: boolean) {
  const {room, start, stance, approach, reach} = entry;
  const {side, z} = room;
  const {smootherstep:ease, lerp} = MathUtils;
  entry.time += dt;
  const t = reduced ? 2 : entry.time-approach;
  const delay = entry.unlocking ? unlockDuration : 0;
  const arrival = t + delay;
  const align = ease(t,-approach,-delay);
  const push = ease(t,.45,.62);
  const release = ease(t,.55,.94);
  const turn = side*Math.PI/2-start.yaw;
  p.yaw = start.yaw + Math.atan2(Math.sin(turn),Math.cos(turn))*align;
  p.pitch = lerp(start.pitch,-.14,align);
  p.x = lerp(start.x,stance.x,align) + side*.09*push;
  p.z = lerp(start.z,stance.z,align);
  p.z = lerp(p.z,z,ease(t,.65,1.14));
  // Look over the active shoulder so the sheet doesn't hide the latch.
  entry.cameraOffset = reach.side*.62*align*(1-ease(t,.55,1.14));
  if (entry.unlocking && t < -.08) {
    reach.weight = ease(arrival,0,.3)*(1-ease(arrival,.55,.77));
    reach.twist = ease(arrival,.3,.55);
    room.hinge.localToWorld(reach.point.set(-side*.31,.84,1.47));
  } else {
    reach.twist = undefined;
    reach.weight = ease(t,-.08,.27)*(1-release);
  }
  room.lever.rotation.x = -.55*ease(t,.27,.45)*(1-ease(t,.55,.8));
  if (t>=.45) room.opening = true;
  return t;
}

function updateDrawer(drawer: Drawer, p: WalkPose, inside: boolean, dt: number, reduced: boolean, random: () => number, manual: boolean) {
  // The staff lounge drawer only moves after an explicit open action.
  if (manual && (!drawer.travel || drawer.progress === 1)) return;
  if (!drawer.travel) {
    if (!inside || reduced) return;
    drawer.wait ||= 4+random()*13;
    drawer.wait -= dt;
    if (drawer.wait>0) return;
    drawer.travel = .32+random()*.24;
    drawer.duration = 1.4+random()*2.2;
    drawer.hold = 2+random()*4;
  }
  if (!inside) drawer.hold = Math.max(0,drawer.hold-dt);
  const opening = manual || inside || drawer.hold>0;
  const next = reduced ? (manual || inside ? 1 : 0) :
    MathUtils.clamp(drawer.progress+(opening?1:-1)*dt/drawer.duration,0,1);
  if (next===drawer.progress && next===1) return;
  const travelAt = (t: number) => drawer.travel*MathUtils.smootherstep(t,0,1);
  const distance = travelAt(next);
  const change = distance-travelAt(drawer.progress);
  // Test the next leading edge before sliding it into the player's space.
  if (inside && change>0 && blocks(drawer.barrier,p.x-drawer.dx*change,p.z-drawer.dz*change)) return;
  drawer.progress = next;
  placeDrawer(drawer,distance);
  if (next===0) {
    drawer.travel = 0;
    drawer.wait = 18+random()*34;
  }
}

/** Returns true only on the frame a manual push starts. */
export function updateRoomDoors(model: Building, p: WalkPose, dt: number, reduced: boolean, random = Math.random) {
  const entry = model.entry;
  const waitingForPush = entry && !entry.room.opening;
  const t = entry ? advanceEntry(entry,p,dt,reduced) : 0;
  if (entry?.unlocking && t >= -.3) model.key.unlock();
  const pushed = !!waitingForPush && entry.room.opening;
  if (pushed && entry) model.openedRooms.add(entry.room.number);
  const level = levelAt(p.floor ?? 0);
  const inside = roomAt(model,p);
  const pulling=model.pull?.drawer;
  if (model.pull?.advance(p,dt,reduced)) model.pull=null;
  if (model.key.busy) model.key.advance(p,dt,reduced);
  for (const [i,floor] of model.floors.entries()) for (const room of floor.rooms) {
    const { z } = room;
    const distance = Math.abs(p.z-z);
    const here = level===i+1;
    if (room.drawer && room.drawer!==pulling)
      updateDrawer(room.drawer,p,inside===room,dt,reduced,random,room.number===staffLounge);
    // Count down in the corridor only. The chapel and service doors stay quiet.
    if (here && !reduced && entry?.room!==room && !room.opening && room.progress===0 && Math.abs(p.x)<2 && distance<8 &&
        (room.number===202 || room.number===409 || room.number===501)) {
      room.wait ||= 6+random()*16;
      room.wait -= dt;
      if (room.wait<=0) {
        room.creep = 2.1+random()*2.4;
        room.hold = room.creep+7+random()*9;
        room.wait = 45+random()*60;
      }
    }
    room.hold = here && !reduced ? Math.max(0,room.hold-dt) : 0;
    // A haunting can crack a door a few degrees, never clear the passage.
    const target = room.opening ? 1 : room.hold ? .16 : 0;
    if (entry?.room===room && room.opening) {
      placeDoor(room,MathUtils.clamp((t-.45)/.69,0,1));
    } else {
      if (room.progress===target) continue;
      const speed = room.hold ? .16/room.creep : 1/.68;
      placeDoor(room,reduced ? target : room.progress+MathUtils.clamp(target-room.progress,-dt*speed,dt*speed));
    }
  }
  if (entry) {
    const {room,reach} = entry;
    // Once the fingers let go, let the door swing away from the hand.
    if (reach.twist === undefined && t<=.55) room.lever.localToWorld(reach.point.set(-room.side*.15,.023,-.11));
    if (t>=1.14) cancelRoomEntry(model);
  }
  return pushed;
}

function placeDoor(room: SideDoor, progress: number) {
  room.progress = progress;
  const {side, hinge, barrier, z} = room;
  const angle = MathUtils.smootherstep(progress,0,1)*Math.PI/2;
  hinge.rotation.y = side*angle;
  // Keep the swinging panel solid as it folds against the inside jamb.
  const tip = side*(2+1.66*Math.sin(angle));
  barrier.left = Math.min(side*2,tip)-.06;
  barrier.right = Math.max(side*2,tip)+.06;
  barrier.front = z-.83+1.66*Math.cos(angle)+.06;
}

export function advanceHospital(p: WalkPose, floors: Bounds[][], keys: Set<WalkKey>, dt: number, avatar = false) {
  advance(p,floors[levelAt(p.floor ?? 0)-1],keys,dt,(pose,walls,x,z) => {
    for (const wall of walls) {
      if (blocks(wall,x,z)) return false;
      if (!avatar || !blocks(wall,x,z,.41)) continue;
      // Allow sliding or backing out after a view switch or a moving drawer.
      const dx = Math.max(wall.left-x,0,x-wall.right);
      const dz = Math.max(wall.back-z,0,z-wall.front);
      const oldX = Math.max(wall.left-pose.x,0,pose.x-wall.right);
      const oldZ = Math.max(wall.back-pose.z,0,pose.z-wall.front);
      if (dx*dx+dz*dz < Math.min(.41**2,oldX*oldX+oldZ*oldZ)-1e-10) return false;
    }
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
  return p.x>=.85 && p.x<1.8 && Math.abs(p.z-elevatorZ)<1.1;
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
