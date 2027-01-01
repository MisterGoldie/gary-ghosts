"use client";

import {
  Box3, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, PointLight, PlaneGeometry, Quaternion, SphereGeometry, SpotLight, Vector3, type Camera,
  type Material, type Texture,
} from "three";
import { createBookLift } from "./ammons-book";
import { createKitchenFlies } from "./ammons-flies";
import type { Obstacle } from "./ammons-interior";
import { interiorPatterns, bookPage, tornPaperMask } from "./ammons-interior-textures";
import { garyStories, type GaryStory } from "./gary-stories";
import { disposeAmmonsScene, type InteriorMetadata } from "./ammons-house-model-client";
import type { createAmmonsInteriorModel } from "./ammons-interior-model";

type InteriorModel = ReturnType<typeof createAmmonsInteriorModel>;
type ShelfBook = InteriorModel["bookcase"]["books"][number];
type BoundsJSON = InteriorMetadata["recordBounds"];

function box(bounds: BoundsJSON) {
  return new Box3(new Vector3(...bounds.min), new Vector3(...bounds.max));
}

function requiredObject<T extends Group>(group: Group, name: string): T {
  const found = group.getObjectByName(name);
  if (!(found instanceof Group)) throw new Error(`The interior model is missing "${name}".`);
  return found as T;
}

function materialByName(group: Group, name: string): Material {
  let result: Material | undefined;
  group.traverse(object => {
    if (result || !(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material.name === name) { result = material; return; }
    }
  });
  if (!result) throw new Error(`The interior model is missing material "${name}".`);
  return result;
}

function createBookcase(group: Group, metadata: InteriorMetadata) {
  const stories = new Map(garyStories.map(story => [story.id, story]));
  const books = metadata.books.map(item => {
    const story = stories.get(item.id);
    if (!story || story.title !== item.title) throw new Error(`The interior model book "${item.title}" is invalid.`);
    const spine = requiredObject(group, item.title);
    const halves = spine.children.filter(child => child.name === "Hinged pages") as Group[];
    if (halves.length !== 2) throw new Error(`The interior model book "${item.title}" has invalid pages.`);
    return { story, spine, bounds: box(item.bounds), halves };
  });
  let active: { book: ShelfBook; rest: Vector3; start: number; revealed: boolean } | null = null;
  const destination = new Vector3();
  const pages: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];

  function reset() {
    if (!active) return;
    const { spine, halves } = active.book;
    spine.position.copy(active.rest);
    spine.quaternion.identity();
    spine.scale.setScalar(1);
    halves.forEach(half => {
      half.rotation.y = 0;
      half.position.z = 0;
    });
    for (const page of pages) {
      page.removeFromParent();
      page.material.dispose();
      page.geometry.dispose();
    }
    pages.length = 0;
    active = null;
  }

  return {
    books,
    reset,
    get busy() { return active !== null; },
    avatarOpacity(now: number) {
      if (!active) return 1;
      const t = (now - active.start) / 1000;
      return 1 - MathUtils.smootherstep(t, 0, 0.18) + MathUtils.smootherstep(t, 2.76, 2.96);
    },
    start(book: ShelfBook, now: number, family = "cursive") {
      reset();
      book.halves.forEach((half, index) => {
        const map = bookPage(index ? book.story.introduction : book.story.title, family, index === 0);
        if (!map) return;
        const page = new Mesh(new PlaneGeometry(), new MeshBasicMaterial({ map }));
        page.position.set(index ? -0.001 : 0.001, 0, 0.142);
        page.rotation.y = index ? -Math.PI / 2 : Math.PI / 2;
        page.scale.set(0.263, 0.295, 1);
        half.add(page);
        pages.push(page);
      });
      active = { book, rest: book.spine.position.clone(), start: now, revealed: false };
    },
    update(now: number, camera: Camera, read: (story: GaryStory) => void) {
      if (!active) return false;
      const { book, rest, start } = active;
      const { spine, halves } = book;
      const t = (now - start) / 1000;
      const ease = MathUtils.smootherstep;
      const pull = ease(t, 0, 0.5) * (1 - ease(t, 2.52, 2.96));
      const lift = ease(t, 0.42, 1.18) * (1 - ease(t, 2, 2.58));
      const open = ease(t, 0.91, 1.52) * (1 - ease(t, 1.86, 2.22));
      const depth = Math.min(0.56, Math.max(0.15, rest.z - camera.position.z - 0.15));
      const fit = Math.min(1, depth * 2.6 / camera.projectionMatrix.elements[0]);
      destination.set(0, 0, -depth).applyQuaternion(camera.quaternion).add(camera.position);
      spine.position.copy(rest);
      spine.position.z -= Math.min(0.32, (rest.z - camera.position.z) * 0.5) * pull;
      spine.position.lerp(destination, lift);
      spine.position.y += Math.sin(lift * Math.PI) * 0.055;
      spine.quaternion.identity().slerp(camera.quaternion, lift);
      spine.scale.setScalar(1 + (fit - 1) * pull);
      halves[0].rotation.y = -1.42 * open;
      halves[1].rotation.y = 1.42 * open;
      halves[0].position.z = halves[1].position.z = 0.014 * open;
      if (!active.revealed && t >= 1.72) {
        active.revealed = true;
        read(book.story);
      }
      if (t >= 2.96) reset();
      return !!active;
    },
  };
}

function wanderingDoor(pivot: Group, direction: number) {
  let time = -(9 + Math.random() * 60);
  let swing = 0, pause = 0, angle = 0;
  return (seconds: number, inKitchen: boolean) => {
    const previous = time;
    time += seconds;
    if (time < 0) return false;
    if (previous < 0) {
      swing = 3 + Math.random() * 2;
      pause = 2 + Math.random() * 4;
      angle = direction * MathUtils.degToRad(46 + Math.random() * 32);
    }
    const close = swing + pause;
    const end = close + swing;
    if (inKitchen && time > swing) time = previous > close ? Math.max(close, previous - seconds) : swing;
    const before = pivot.rotation.y;
    pivot.rotation.y = angle * (MathUtils.smootherstep(time, 0, swing) - MathUtils.smootherstep(time, close, end));
    if (time >= end) time = -(55 + Math.random() * 55);
    return before !== pivot.rotation.y;
  };
}

function createCoffee(cup: Group, bounds: Box3): InteriorModel["coffee"] {
  const rest = cup.position.clone();
  const target = new Vector3();
  const tilt = new Quaternion();
  const pitchAxis = new Vector3(1, 0, 0);
  const handleRight = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  let started: number | null = null;
  let sipPlayed = false;
  function reset() {
    started = null;
    sipPlayed = false;
    cup.position.copy(rest);
    cup.quaternion.identity();
  }
  return {
    bounds,
    reset,
    start(now: number) {
      if (started !== null) return false;
      started = now;
      return true;
    },
    update(now: number, camera: Camera, reduced: boolean, onSip?: () => void) {
      if (started === null) return false;
      const t = (now - started) / 1000;
      if (t >= 2.4) {
        reset();
        return false;
      }
      const ease = MathUtils.smootherstep;
      const lift = ease(t, 0, 0.92) * (1 - ease(t, 1.52, 2.4));
      const sip = ease(t, 0.78, 1.16) * (1 - ease(t, 1.36, 1.71));
      if (!sipPlayed && sip >= 0.65 && t <= 1.36) {
        sipPlayed = true;
        onSip?.();
      }
      target.set(0.023, -0.17 + sip * 0.01, -0.25 + sip * 0.066).applyQuaternion(camera.quaternion).add(camera.position);
      cup.position.lerpVectors(rest, target, reduced ? 0 : lift);
      cup.position.y += reduced ? lift * 0.055 : 0.09 * Math.sin(Math.PI * lift);
      tilt.setFromAxisAngle(pitchAxis, sip * (reduced ? 0.22 : 0.56));
      if (!reduced) tilt.premultiply(camera.quaternion).multiply(handleRight);
      cup.quaternion.identity().slerp(tilt, lift);
      return true;
    },
  };
}

export function createAmmonsInteriorRuntime(group: Group, metadata: InteriorMetadata): InteriorModel {
  const patterns = interiorPatterns();
  const patternMap = {
    "Ammons leftFoot": patterns.leftFoot,
    "Ammons rightFoot": patterns.rightFoot,
    "Ammons paper": patterns.wallpaper,
    "Ammons oak": patterns.wood,
    "Ammons rug": patterns.rug,
    "Ammons blocks": patterns.brick,
    "Ammons tile": patterns.tile,
    "Ammons glass": patterns.landscape,
    "Ammons shadow": patterns.spot,
  };
  for (const [name, map] of Object.entries(patternMap)) {
    const material = materialByName(group, name);
    if (map && (material instanceof MeshBasicMaterial || material instanceof MeshLambertMaterial || material instanceof MeshStandardMaterial)) {
      material.map = map;
      material.needsUpdate = true;
    }
  }

  const frontDoor = requiredObject(group, metadata.frontDoor);
  const refrigerator = requiredObject(group, metadata.refrigerator);
  const book = requiredObject(group, "Living room book");
  const cover = group.getObjectByName("Hinged book cover");
  if (!(cover instanceof Mesh)) throw new Error("The living room book cover is missing.");
  const bookLift = createBookLift(book, cover);
  const bookcase = createBookcase(group, metadata);
  const coffee = createCoffee(requiredObject(group, "Coffee cup"), box(metadata.coffeeBounds));
  const obstacles = metadata.obstacles.map(obstacle => ({ ...obstacle }));
  const chairObstacle = obstacles.find(obstacle => obstacle.left === metadata.chairObstacle.left
    && obstacle.right === metadata.chairObstacle.right && obstacle.back === metadata.chairObstacle.back
    && obstacle.front === metadata.chairObstacle.front && obstacle.downstairs === metadata.chairObstacle.downstairs);
  if (!chairObstacle) throw new Error("The basement chair obstacle is missing.");
  const chair = requiredObject(group, "Basement chair");
  const chairBounds = new Box3().setFromObject(chair).expandByScalar(0.1);
  let chairWait = 0;
  let chairSeen = false;
  const updateChair: InteriorModel["updateChair"] = (seconds, view, eye) => {
    const inView = view.intersectsBox(chairBounds);
    if (!chairSeen) {
      if (!inView || eye.y >= 0) return;
      chairSeen = true;
      chairWait = chair.visible ? 7 + Math.random() * 13 : 5 + Math.random() * 9;
    }
    chairWait -= seconds;
    if (chairWait > 0 || inView) return;
    if (chair.visible) {
      obstacles.splice(obstacles.indexOf(chairObstacle), 1);
    } else {
      if (eye.y < 0 && Math.hypot(eye.x - chair.position.x, eye.z - chair.position.z) < 0.95) return;
      obstacles.push(chairObstacle);
    }
    chair.visible = !chair.visible;
    chairSeen = false;
  };

  const doorControllers = [
    wanderingDoor(requiredObject(group, "Cabinet upper 1"), -1),
    wanderingDoor(requiredObject(group, "Cabinet lower 2"), -1),
    wanderingDoor(requiredObject(group, "Cabinet upper 3"), -1),
    wanderingDoor(refrigerator, 1),
  ];
  const originalFlies = group.getObjectByName("Kitchen flies");
  const flies = createKitchenFlies(
    originalFlies instanceof Mesh ? originalFlies.geometry : new SphereGeometry(0.5, 7, 5),
    originalFlies instanceof Mesh ? originalFlies.material as Material : new MeshBasicMaterial({ color: "#17110e" }),
  );
  if (originalFlies) originalFlies.removeFromParent();
  flies.mesh.name = "Kitchen flies";
  group.add(flies.mesh);

  const recordBounds = box(metadata.recordBounds);
  const groceryBounds = box(metadata.groceryBounds);
  const footprints = [
    materialByName(group, "Ammons leftFoot"),
    materialByName(group, "Ammons rightFoot"),
  ] as MeshBasicMaterial[];
  let shown = true;
  let hold = 4 + Math.random() * 6;
  let fade = 0;
  let posterMaterial: MeshLambertMaterial | undefined;
  const painting = materialByName(group, "Ammons painting") as MeshLambertMaterial;

  return {
    group, obstacles, frontDoor, bookLift, bookcase, coffee, recordBounds,
    updateKitchenDoors(seconds, inKitchen) {
      let changed = false;
      for (const update of doorControllers) if (update(seconds, inKitchen)) changed = true;
      return changed;
    },
    refrigerator, groceryBounds, updateChair, flies, chairObstacle,
    updateFootprints(seconds: number) {
      hold -= seconds;
      if (hold > 0) return false;
      fade = Math.min(1, fade + seconds / 1.3);
      const opacity = 0.92 * (shown ? 1 - fade * fade * (3 - 2 * fade) : fade * fade * (3 - 2 * fade));
      for (const foot of footprints) {
        foot.opacity = opacity;
        foot.visible = opacity > 0;
      }
      if (fade === 1) {
        shown = !shown;
        hold = shown ? 4 + Math.random() * 6 : 2 + Math.random() * 4;
        fade = 0;
      }
      return true;
    },
    setPoster(texture: Texture) {
      texture.colorSpace = "srgb";
      texture.anisotropy = 4;
      posterMaterial = new MeshLambertMaterial({
        map: texture, alphaMap: tornPaperMask() ?? undefined, alphaTest: 0.48, color: "#e5cfa6",
        emissive: "#584839", emissiveMap: texture,
      });
      const sheet = new Mesh(new PlaneGeometry(), posterMaterial);
      sheet.name = "Torn basement poster";
      sheet.position.set(3.542, -1.27, 0.31);
      sheet.rotation.set(0, -Math.PI / 2, -0.035, "YXZ");
      sheet.scale.set(1.32 * 597 / 800, 1.32, 1);
      group.add(sheet);
    },
    setPainting(texture: Texture) {
      texture.colorSpace = "srgb";
      texture.anisotropy = 4;
      painting.map = texture;
      painting.color.set("#ffffff");
      painting.needsUpdate = true;
    },
    setNight(night: boolean) {
      const updateLight = (name: string, intensity: number, color?: string) => {
        const light = group.getObjectByName(name);
        if (!(light instanceof HemisphereLight || light instanceof DirectionalLight || light instanceof PointLight || light instanceof SpotLight)) {
          throw new Error(`The interior model is missing light "${name}".`);
        }
        light.intensity = intensity;
        if (color) light.color.set(color);
      };
      updateLight("Ammons ambient light", night ? 0.55 : 1.3, night ? "#b4d1f9" : "#fff0d6");
      updateLight("Ammons dynamic character shadow", night ? 0.5 : 0.65, night ? "#b8c5e0" : "#fff0d6");
      updateLight("Ammons window light", night ? 2.4 : 6.8, night ? "#91addb" : "#c9e2ff");
      updateLight("Ammons lamp", night ? 5.4 : 1.4);
      updateLight("Ammons porch light", night ? 3.2 : 1.1);
      updateLight("Ammons hearth", night ? 1.9 : 0.5);
      updateLight("Ammons pendant light", night ? 4.6 : 1.5);
      updateLight("Ammons kitchen light", night ? 2.8 : 0.8);
      const glass = materialByName(group, "Ammons glass") as MeshLambertMaterial;
      const shade = materialByName(group, "Ammons shade") as MeshBasicMaterial;
      const glow = materialByName(group, "Ammons glow") as import("three").SpriteMaterial;
      glass.color.set(night ? "#759bd1" : "#fffbe3");
      shade.color.set(night ? "#ffb665" : "#ffe2ac");
      glow.opacity = night ? 0.48 : 0.23;
    },
    dispose() {
      bookcase.reset();
      posterMaterial?.dispose();
      patterns.leftFoot?.dispose();
      patterns.rightFoot?.dispose();
      patterns.wallpaper?.dispose();
      patterns.wood?.dispose();
      patterns.rug?.dispose();
      patterns.brick?.dispose();
      patterns.tile?.dispose();
      patterns.landscape?.dispose();
      patterns.spot?.dispose();
      disposeAmmonsScene(group);
      group.clear();
    },
  };
}
