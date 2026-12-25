import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute,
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
    function finger(color: string, path: Point[], radius: number) {
      const curve = new CatmullRomCurve3(path.map(point => new Vector3(...point)), false, "centripetal");
      const longitudinalSegments = 16, radialSegments = 8;
      const frames = curve.computeFrenetFrames(longitudinalSegments, false);
      const positions: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= longitudinalSegments; i++) {
        const t = i / longitudinalSegments;
        const center = curve.getPointAt(t);
        const taper = 0.08 + 0.92 * Math.pow(1 - t, 0.68);
        const knuckle = 1 + 0.16 * Math.sin(3 * pi * t) * Math.sin(pi * t);
        const width = radius * taper * knuckle;
        const depth = width * (0.76 + 0.16 * Math.sin(2 * pi * t + 0.4));
        for (let j = 0; j < radialSegments; j++) {
          const angle = 2 * pi * j / radialSegments;
          const vertex = center.clone()
            .addScaledVector(frames.normals[i], width * Math.cos(angle))
            .addScaledVector(frames.binormals[i], depth * Math.sin(angle));
          positions.push(vertex.x, vertex.y, vertex.z);
        }
      }
      const start = positions.length / 3;
      positions.push(...path[0]);
      const end = positions.length / 3;
      positions.push(...path[path.length - 1]);
      for (let i = 0; i < longitudinalSegments; i++) {
        for (let j = 0; j < radialSegments; j++) {
          const next = (j + 1) % radialSegments;
          const a = i * radialSegments + j;
          const b = (i + 1) * radialSegments + j;
          const c = (i + 1) * radialSegments + next;
          const d = i * radialSegments + next;
          indices.push(a, b, d, b, c, d);
        }
      }
      const last = longitudinalSegments * radialSegments;
      for (let j = 0; j < radialSegments; j++) {
        const next = (j + 1) % radialSegments;
        indices.push(start, j, next, end, last + next, last + j);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      add(geometry, color, [0, 0, 0], [1, 1, 1]);
    }
    function palm(color: string) {
      const stations = [
        { y: -0.258, width: 0.012, depth: 0.011, center: 0, knuckle: 0 },
        { y: -0.279, width: 0.017, depth: 0.015, center: -0.001, knuckle: 0 },
        { y: -0.308, width: 0.025, depth: 0.018, center: -0.003, knuckle: 0 },
        { y: -0.333, width: 0.033, depth: 0.018, center: 0, knuckle: 0.003 },
        { y: -0.352, width: 0.037, depth: 0.016, center: 0.001, knuckle: 0.007 },
        { y: -0.369, width: 0.032, depth: 0.014, center: 0, knuckle: 0.003 },
      ];
      const radialSegments = 20;
      const positions: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i < stations.length; i++) {
        const station = stations[i];
        for (let j = 0; j < radialSegments; j++) {
          const angle = 2 * pi * j / radialSegments;
          const across = Math.cos(angle);
          const knuckles = [-0.62, -0.21, 0.21, 0.62].reduce((sum, center) =>
            sum + Math.exp(-Math.pow((across - center) / 0.18, 2)), 0);
          const width = station.width * (1 + 0.06 * Math.sin(3 * angle + i * 0.55));
          const depth = station.depth * (1 + 0.08 * Math.cos(2 * angle + i * 0.4));
          positions.push(
            station.center + width * across,
            station.y - station.knuckle * knuckles,
            depth * Math.sin(angle),
          );
        }
      }
      const top = positions.length / 3;
      positions.push(0, stations[0].y, 0);
      const bottom = positions.length / 3;
      positions.push(0, stations[stations.length - 1].y - 0.002, 0);
      for (let i = 0; i < stations.length - 1; i++) {
        for (let j = 0; j < radialSegments; j++) {
          const next = (j + 1) % radialSegments;
          const a = i * radialSegments + j;
          const b = (i + 1) * radialSegments + j;
          const c = (i + 1) * radialSegments + next;
          const d = i * radialSegments + next;
          indices.push(a, d, b, b, d, c);
        }
      }
      const last = (stations.length - 1) * radialSegments;
      for (let j = 0; j < radialSegments; j++) {
        const next = (j + 1) % radialSegments;
        indices.push(top, next, j, bottom, last + j, last + next);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      add(geometry, color, [0, 0, 0], [1, 1, 1]);
    }
    return {
      add,
      ball: (c: string, p: Point, s: Point, angle = 0) => add(new SphereGeometry(1, 14, 10), c, p, s, [0, 0, angle]),
      box: (c: string, p: Point, s: Point, angle = 0) => add(new BoxGeometry(), c, p, s, [0, 0, angle]),
      ring: (c: string, p: Point, r: number, thickness: number, angle = 0) =>
        add(new TorusGeometry(r, thickness, 6, 32), c, p, [1, 1, 1], [pi / 2, 0, angle]),
      finger, palm,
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
    applyInkOutline(shader, "handDrawn");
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
  const glitchMaterials: MeshBasicMaterial[] = [];
  if (look["Sheet Color"] === "Glitch White") {
    const fragments = new Group();
    fragments.name = "Glitch Fragments";
    const palette = new Map<string, MeshBasicMaterial>();
    const chips: { position: Point; size: Point; color: string; rotationY?: number; rotationZ?: number }[] = [
      { position: [-0.08, 0.72, -0.162], size: [0.026, 0.022, 0.006], color: "#283ef0", rotationZ: 0.05 },
      { position: [0.07, 0.68, -0.16], size: [0.014, 0.033, 0.006], color: "#e52b31", rotationZ: -0.07 },
      { position: [-0.14, 0.62, -0.154], size: [0.064, 0.019, 0.007], color: "#23d34c", rotationZ: -0.04 },
      { position: [0.14, 0.59, -0.166], size: [0.018, 0.018, 0.006], color: "#283ef0", rotationZ: 0.06 },
      { position: [-0.18, 0.5, -0.17], size: [0.02, 0.042, 0.007], color: "#e52b31", rotationZ: -0.1 },
      { position: [0.18, 0.47, -0.184], size: [0.039, 0.026, 0.007], color: "#23d34c", rotationZ: 0.05 },
      { position: [-0.16, 0.41, -0.218], size: [0.022, 0.038, 0.007], color: "#283ef0", rotationZ: -0.06 },
      { position: [0.12, 0.38, -0.246], size: [0.056, 0.027, 0.007], color: "#e52b31", rotationZ: 0.04 },
      { position: [-0.14, 0.58, 0.137], size: [0.034, 0.018, 0.006], color: "#e52b31", rotationZ: -0.06 },
      { position: [0.13, 0.45, 0.168], size: [0.017, 0.035, 0.006], color: "#23d34c", rotationZ: 0.05 },
      { position: [-0.035, 1.08, -0.105], size: [0.021, 0.024, 0.006], color: "#e52b31", rotationZ: -0.06 },
      { position: [0.048, 1.04, -0.125], size: [0.015, 0.036, 0.006], color: "#23d34c", rotationZ: 0.05 },
      { position: [-0.085, 0.99, -0.128], size: [0.044, 0.014, 0.006], color: "#283ef0", rotationZ: -0.04 },
      { position: [0.09, 0.96, -0.135], size: [0.018, 0.019, 0.006], color: "#e52b31", rotationZ: 0.08 },
      { position: [-0.03, 0.92, -0.16], size: [0.028, 0.04, 0.006], color: "#23d34c", rotationZ: -0.05 },
    ];
    for (const chip of chips) {
      let chipMaterial = palette.get(chip.color);
      if (!chipMaterial) {
        chipMaterial = new MeshBasicMaterial({ color: chip.color, toneMapped: false });
        palette.set(chip.color, chipMaterial);
        glitchMaterials.push(chipMaterial);
      }
      const fragment = new Mesh(new BoxGeometry(...chip.size), chipMaterial);
      fragment.position.set(...chip.position);
      fragment.rotation.set(0, chip.rotationY ?? 0, chip.rotationZ ?? 0);
      fragments.add(fragment);
    }
    body.add(fragments);
  }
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
    const arm = sculpt(material, ({ add, ball, finger, palm, ring }) => {
      ball(hand, [0, -0.243, 0], [0.022, 0.085, 0.022]);
      if (look.Wristwatch && s === -1) {
        ring(ink, [0, -0.272, 0], 0.024, 0.01);
      }
      // Only the Boxing orientation uses Arm Color in the final 750.
      if (look["Arm Color"]) return sculptBoxingGlove(s, palmY, add);
      const m = (x: number) => s * x;
      palm(hand);
      if (tool) return; // The curled fingers are modeled around the tool.
      const digits: { path: Point[]; radius: number }[] = [
        { path: [[m(-0.027), -0.331, 0], [m(-0.043), -0.348, 0.003], [m(-0.071), -0.382, 0.006], [m(-0.084), -0.414, 0.004]], radius: 0.011 },
        { path: [[m(-0.009), -0.337, 0], [m(-0.019), -0.36, 0.004], [m(-0.039), -0.401, 0], [m(-0.031), -0.433, -0.006]], radius: 0.0115 },
        { path: [[m(0.009), -0.338, 0], [m(0.01), -0.369, 0.005], [m(-0.002), -0.419, -0.004], [m(0.013), -0.452, -0.01]], radius: 0.0125 },
        { path: [[m(0.027), -0.332, 0], [m(0.039), -0.36, 0.004], [m(0.06), -0.395, 0], [m(0.07), -0.428, -0.008]], radius: 0.011 },
        { path: [[m(0.027), -0.31, 0], [m(0.045), -0.301, 0.005], [m(0.071), -0.306, 0.01], [m(0.091), -0.326, 0.006]], radius: 0.013 },
      ];
      for (const digit of digits) {
        finger(hand, digit.path, digit.radius);
      }
    });
    arm.name = look["Arm Color"] ? "Boxing glove" : s === -1 ? "Left hand" : "Right hand";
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
    ...items.layers.map(layer => layer.material), ...items.materials, ...glitchMaterials];
  if (items.chain) accessories.push(items.chain.material);
  const petMaterial = hasPetGhost(id) ? material.clone() : undefined;
  const updatePet = petMaterial ? attachPet(group, body, limbs[1].arm,
    sculpt(material, ({ ball }) => {
      for (const side of [-1, 1]) {
        ball("#09080b", [side * 0.025, 0.049, 0.071], [0.012, 0.019, 0.007], -side * 0.13);
      }
      ball("#09080b", [0, 0.004, 0.077], [0.009, 0.012, 0.005]);
    }), petMaterial) : undefined;
  if (petMaterial) accessories.push(petMaterial);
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
      const previousFacing = motion.facing;
      const turning = motion.heading - motion.facing;
      motion.facing += Math.atan2(Math.sin(turning), Math.cos(turning)) * (reduced ? 1 : 1 - Math.exp(-14 * dt));
      const facingStep = reset ? 0 : Math.atan2(
        Math.sin(motion.facing - previousFacing), Math.cos(motion.facing - previousFacing));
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
      items.update(time, reduced, motion.stride, motion.phase, facingStep, dt);
      headwear.update(motion.stride, motion.phase, facingStep, dt, reduced);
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
