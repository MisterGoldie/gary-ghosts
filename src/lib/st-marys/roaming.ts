import { Vector3, type Texture } from "three";
import { createRoamingGhost } from "../characters/roaming-ghost";
import { addTraitFill } from "../characters/trait-fill";
import { hospitalRoom, type HospitalRoom } from "./layout";

export function createHospitalGhost(texture: Texture, random = Math.random) {
  const ghost = createRoamingGhost<HospitalRoom>(texture, {
    destinations: ["hall", "ward", "records"],
    initial: "hall", start: new Vector3(0, 0, -4),
    locate: hospitalRoom,
    pickSpot(room) {
      if (room === "hall") return new Vector3(random()*1.6-.8, 0, random()*18-9);
      return new Vector3((room === "ward" ? -1 : 1)*(3.2+random()*1.35), 0, random()*5-2.5);
    },
    passage(room) {
      if (room === "hall") return [];
      const side = room === "ward" ? -1 : 1;
      return [new Vector3(side*.7, 0, 0), new Vector3(side*3, 0, 0)];
    },
  }, random);
  addTraitFill(ghost.group);
  return ghost;
}
