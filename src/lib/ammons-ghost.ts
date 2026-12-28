import * as THREE from "three";
import { currentRoom, stairs, type Room } from "./ammons-interior";
import { createRoamingGhost } from "./characters/roaming-ghost";

const { Vector3, MathUtils } = THREE;
const destinations: Room[] = ["living", "kitchen", "porch", "basement"];

export function createHouseGhost(texture: THREE.Texture, random = Math.random) {
  const between = (low: number, high: number) => MathUtils.lerp(low, high, random());

  // Each room has an open patch the ghost can cross in any direction.
  function pickSpot(room: Room) {
    switch (room) {
      case "living": return new Vector3(between(-0.22, 2.8), 0, between(0.18, 1.93));
      case "kitchen": return new Vector3(between(-2.95, -1.18), 0, between(-3.26, -1.97));
      case "porch": return new Vector3(between(-2.45, 2.48), 0, between(4.04, 4.29));
      case "basement": return new Vector3(between(0.19, 1.04), stairs.floor, between(-1.38, 2.31));
    }
  }

  // Guides run from the open living room through each narrow passage.
  // A trip between two wings can pass straight through without stopping.
  function passage(room: Room) {
    switch (room) {
      case "living": return [];
      case "kitchen": {
        const door = between(-1.88, -1.6);
        return [
          new Vector3(-0.29, 0, 0.05), new Vector3(door, 0, 0.05),
          new Vector3(door, 0, -1.74),
        ];
      }
      case "porch": {
        const door = between(-0.92, -0.6);
        return [
          new Vector3(0, 0, 1.85), new Vector3(door, 0, 2.49),
          new Vector3(door, 0, 3.96),
        ];
      }
      case "basement": {
        const lane = between(2.49, 2.91);
        return [
          new Vector3(lane, 0, 0.28), new Vector3(lane, 0, stairs.topZ),
          new Vector3(lane, stairs.floor, stairs.bottomZ), new Vector3(lane, stairs.floor, -4.04),
          new Vector3(between(0.35, 1.2), stairs.floor, -4.04),
        ];
      }
    }
  }

  return createRoamingGhost<Room>(texture, {
    destinations, pickSpot, passage, initial: "living", start: new Vector3(-0.11, 0, 0.31),
    locate: p => currentRoom({ x: p.x, z: p.z, downstairs: p.y === stairs.floor }),
    onSteps: p => p.y < 0 && p.y > stairs.floor,
    ground(position) {
      // Keep the hem above the treads while rounding the two landings.
      if (position.x > stairs.wallX && position.z < stairs.topZ) {
        position.y = stairs.floor * Math.min(1, (position.z - stairs.topZ) / (stairs.bottomZ - stairs.topZ));
      } else {
        position.y = position.y < stairs.floor / 2 ? stairs.floor : 0;
      }
    },
  }, random);
}
