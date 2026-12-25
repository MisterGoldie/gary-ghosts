import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute,
  Group, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, SphereGeometry,
  TorusGeometry, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createEquipment, createPants } from "./ammons-equipment";
import { applyInkOutline } from "./ammons-ink";
import { sculptBoxingGlove } from "./ammons-boxing";
import { createHeadwear } from "./ammons-headwear";
import { addRandomItems, handColor } from "./ammons-items";
import { attachPet, hasPetGhost } from "./ammons-pet";
import { painterTool, sculptPainterTool } from "./ammons-painter";
import { createSheet } from "./ammons-sheet";
import rarity from "@/data/v2-rarity.json";
import { floorHeight, stairs, type Walker } from "./ammons-interior";

type Point = [number, number, number];
const pi = Math.PI, ink = "#211929", red = "#d02b32";
const { ghosts, traits } = rarity;
const colors: Record<string, string> = {
  Yellow: "#ffde26", Green: "#3fb650", Red: red, Blue: "#394be8", Brown: "#854022", Pink: "#ff60ae", Purple: "#913cd1", Multicolor: "#66e2a3",
  "Light Brown": "#c27d39", White: "#fff8ee", Distressed: "#595365", Black: ink,
  Orange: "#ff840e", Camo: "#707344", "Light Ups": "#cdc7b8", "All Hallows Eve": "#622e7b",
  "Bright Yellow": "#fff035", "Grey N Red": "#777583", "White N Grey": "#ebe9e6",
  Pinkish: "#c55b7e", "Outside Clothes": "#d7a878", Army: "#647032", Bred: "#282536",
};

// One draw call per articulated part, including the stitches, fingers and boot laces.
function sculpt(material: MeshLambertMaterial, build: (part: ReturnType<typeof tools>) => void) {
  const parts: BufferGeometry[] = [];
  const form = new Object3D();
  function tools() {
    function add(shape: BufferGeometry, color: string, position: Point, scale: Point, rotation: Point = [0, 0, 0]) {
      form.position.set(...position);
      form.rotation.set(...rotation);
      form.scale.set(...scale);
      form.updateMatrix();
      const geo = shape.index ? shape.toNonIndexed() : shape;
      geo.applyMatrix4(form.matrix);
      geo.deleteAttribute("uv");
      const rgb = new Color(color);
      const values = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < values.length; i += 3) rgb.toArray(values, i);
      geo.setAttribute("color", new Float32BufferAttribute(values, 3));
      parts.push(geo);
    }
    return {
      add,
      ball: (c: string, p: Point, s: Point, angle = 0) => add(new SphereGeometry(1, 14, 10), c, p, s, [0, 0, angle]),
      box: (c: string, p: Point, s: Point, angle = 0) => add(new BoxGeometry(), c, p, s, [0, 0, angle]),
      ring: (c: string, p: Point, r: number, thickness: number, angle = 0) =>
        add(new TorusGeometry(r, thickness, 6, 32), c, p, [1, 1, 1], [pi / 2, 0, angle]),
    };
  }
  build(tools());
  return parts.length ? new Mesh(mergeGeometries(parts), material) : new Group();
}

// Facing and stride belong to the walker, independent of the selected model.
export function createPlayerMotion() {
  return { last: new Vector3(), facing: 0, heading: 0, phase: 0, stride: 0, initialized: false };
}

export function createPlayerGhost(id?: number, motion = createPlayerMotion()) {
  const token = ghosts.find(item => item.id === id);
  const look: Record<string, string> = {};
  for (const key of token?.traits ?? []) look[traits[key].category] = traits[key].value;
  // Special editions omit facial traits. Match their finished artwork.
  const eyes = id === 484 ? "Wavy" : id === 288 ? "Boo" : token ? look.Eyes : "Basic";
  const sheet = createSheet(look["Sheet Color"], id, eyes, id === 288 ? "Smiley" : look.Mouth);
  const hand = handColor(look, id);
  const shoe = look["Shoe Color"] ?? (id === 675 ? "Army" : "Bred");
  const boot = colors[shoe] ?? red;
  const pants = createPants(look["Pants Color"], colors[look["Pants Color"]] ?? (id === 484 ? colors.Green : "#454587"));
  const headwear = createHeadwear(look);
  const gear = createEquipment(shoe, boot, look["Back Item"] ?? (id === 288 ? "Backpack" : undefined));
  const group = new Group();
  group.name = id ? "Gary Ghost #" + id : "Gary Ghost";
  const material = new MeshLambertMaterial({ vertexColors: true });
  // A little fill keeps the sheet readable in the unlit corners of the cellar.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",
      "outgoingLight += diffuseColor.rgb * 0.27;\n#include <opaque_fragment>");
    applyInkOutline(shader);
  };
  const body = sculpt(material, ({ ball }) => {
    if (id === 675) {
      for (const s of [-1, 1]) {
        ball(ink, [s * 0.067, 0.9, 0.15], [0.038, 0.046, 0.012]);
        ball(red, [s * 0.067, 0.9, 0.16], [0.019, 0.024, 0.006]);
      }
    }
  });
  body.add(sheet.mesh, headwear.group, gear.group);
  // Match the long sheet and exposed shins in the 2000px generator frame.
  // Keep the foot pivots and soles in world units, independent of the cloak.
  const stretch = 1.22;
  body.scale.set(1.035, stretch, 1.025);
  body.position.y = 0.018;
  gear.group.scale.y = 1 / stretch;
  gear.group.position.y = 0.68 * (1 - 1 / stretch);
  group.add(body);
  const limbs = [-1, 1].map(s => {
    const tool = painterTool(id, s);
    const palmY = -0.314;
    const arm = sculpt(material, ({ add, ball, ring }) => {
      ball(hand, [0, -0.243, 0], [0.022, 0.085, 0.022]);
      if (look.Wristwatch && s === -1) {
        ring(ink, [0, -0.272, 0], 0.024, 0.01);
      }
      // Only the Boxing orientation uses Arm Color in the final 750.
      if (look["Arm Color"]) return sculptBoxingGlove(s, palmY, add);
      ball(hand, [0, palmY, 0], [0.041, 0.036, 0.025]);
      if (tool) return; // The curled fingers are modeled around the tool.
      for (let i = -2; i <= 2; i++) {
        ball(hand, [i * 0.024, -0.365 + i * i * 0.006, 0], [0.008, 0.045, 0.01], i * 0.25);
      }
    });
    if (look["Arm Color"]) arm.name = "Boxing glove";
    if (look["Hand Color"] === "Multicolor" && arm instanceof Mesh) {
      const { position, color } = arm.geometry.attributes;
      const inks = ["#e78424", "#e78424", "#dc3854", "#3289bc", "#9a438b", "#efb632"].map(c => new Color(c));
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        if (look.Wristwatch && s === -1 && Math.abs(y + 0.272) < 0.011) continue;
        const key = Math.round(900 * (x + y * 0.7 + z * 0.24));
        const c = inks[Math.abs(key) % inks.length];
        color.setXYZ(i, c.r, c.g, c.b);
      }
    }
    arm.add(sheet.sleeve(s));
    arm.scale.y = 1 / stretch;
    arm.position.set(s * 0.174, 0.741, 0);
    arm.rotation.z = s * 0.66;
    if (tool) {
      const prop = sculpt(material, parts => sculptPainterTool(tool, parts, hand));
      prop.name = tool;
      // Cancel the resting sleeve angle and stretch, retaining the animated swing.
      prop.rotation.z = -arm.rotation.z;
      const grip = new Group();
      grip.position.y = palmY;
      grip.scale.y = stretch;
      grip.add(prop);
      arm.add(grip);
    }
    const leg = pants.leg(s);
    const boot = gear.boot(s);
    boot.scale.x = 1.13;
    leg.add(boot);
    leg.position.set(s * 0.092, 0.41, 0);
    leg.rotation.y = s * 0.38;
    body.add(arm);
    group.add(leg);
    return { arm, leg, s };
  });
  const items = addRandomItems(look, sheet.mesh, limbs[0].arm, limbs[1].arm, material, stretch);
  const accessories = [...headwear.materials, pants.material, ...gear.layers.map(layer => layer.material),
    ...items.layers.map(layer => layer.material)];
  if (items.chain) accessories.push(items.chain.material);
  const updatePet = hasPetGhost(id) ? attachPet(group, body, limbs[1].arm,
    sculpt(material, ({ ball }) => {
      for (const side of [-1, 1]) {
        ball("#09080b", [side * 0.025, 0.049, 0.071], [0.012, 0.019, 0.007], -side * 0.13);
      }
      ball("#09080b", [0, 0.004, 0.077], [0.009, 0.012, 0.005]);
    }), material) : undefined;
  const shade = new Mesh(new SphereGeometry(1, 24, 8), new MeshBasicMaterial({
    color: "#160d22", transparent: true, opacity: 0.38, depthWrite: false,
  }));
  shade.scale.set(0.277, 0.003, 0.212);
  shade.position.y = 0.012;
  group.add(shade);
  const { last } = motion;
  group.rotation.y = motion.facing;
  return {
    group,
    sheet,
    layers: [sheet, ...headwear.layers, pants, ...gear.layers, ...items.layers],
    reset() { motion.initialized = false; },
    update(pose: Walker, time: number, dt: number, reduced: boolean, opacity: number) {
      const floor = floorHeight(pose);
      const dx = pose.x - last.x, dz = pose.z - last.z;
      const travel = Math.hypot(dx, dz);
      const reset = !motion.initialized || travel > 0.55;
      if (reset) {
        motion.facing = motion.heading = pi - pose.yaw;
        motion.stride = motion.phase = 0;
        motion.initialized = true;
      } else if (travel > 0.0001) {
        motion.heading = Math.atan2(dx, dz);
        motion.phase += travel * 7;
        motion.stride = 1;
      } else motion.stride = MathUtils.damp(motion.stride, 0, 10, dt);
      last.set(pose.x, floor, pose.z);
      const turning = motion.heading - motion.facing;
      motion.facing += Math.atan2(Math.sin(turning), Math.cos(turning)) * (reduced ? 1 : 1 - Math.exp(-14 * dt));
      group.rotation.y = motion.facing;
      const swing = reduced ? 0 : Math.sin(motion.phase) * motion.stride;
      const clothPhase = reduced ? 0 : time * 0.85 + motion.phase * 0.45;
      sheet.mesh.morphTargetInfluences![0] = reduced ? 0 : Math.cos(clothPhase);
      sheet.mesh.morphTargetInfluences![1] = reduced ? 0 : Math.sin(clothPhase);
      const onSteps = !pose.downstairs && pose.x > stairs.wallX && pose.z < stairs.topZ;
      group.position.copy(last);
      if (onSteps) group.position.y += 0.088;
      group.visible = opacity > 0;
      if (material.transparent !== (opacity < 1)) {
        material.transparent = sheet.material.transparent = opacity < 1;
        sheet.material.needsUpdate = true;
        material.needsUpdate = true;
      }
      material.opacity = sheet.material.opacity = opacity;
      for (const part of accessories) {
        if (part.transparent !== material.transparent) {
          part.transparent = material.transparent;
          part.needsUpdate = true;
        }
        part.opacity = opacity;
      }
      shade.visible = !onSteps;
      shade.material.opacity = 0.38 * opacity;
      body.position.y = 0.018 + (reduced ? 0 : 0.018 * Math.sin(time * 2.35) + 0.023 * Math.abs(swing));
      body.rotation.z = swing * 0.042;
      for (const { arm, leg, s } of limbs) {
        arm.rotation.x = swing * s * 0.39;
        leg.rotation.x = -swing * s * 0.49;
      }
      items.update(time, reduced);
      updatePet?.(time, dt, motion.stride, reduced, reset);
    },
    dispose() {
      group.traverse(child => { if (child instanceof Mesh) child.geometry.dispose(); });
      accessories.forEach(part => part.dispose());
      sheet.material.dispose();
      material.dispose();
      shade.material.dispose();
    },
  };
}
