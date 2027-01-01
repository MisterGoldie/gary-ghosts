import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, Float32BufferAttribute, LinearFilter,
  PlaneGeometry, RGBAFormat, UnsignedByteType, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial, Object3D, SphereGeometry,
  Quaternion, TorusGeometry, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createEquipment, createPants } from "./equipment";
import { applyInkOutline } from "./ink";
import { sculptBoxingGlove } from "./boxing";
import { handPose, prepareGrip } from "./hands";
import { createHeadwear } from "./headwear";
import { addRandomItems, handColor } from "./items";
import { attachPet, hasPetGhost } from "./pet";
import { attachBrushPaint, painterTool, sculptPainterTool } from "./painter";
import { createJunior } from "./junior";
import { createSheet } from "./sheet";
import { bakeCharacterOcclusion } from "./occlusion";
import rarity from "@/data/v2-rarity.json";
import type { Bounds, WalkPose } from "../exploration/movement";
import type { GalleryPose } from "./gallery-poses";

type Point = [number, number, number];
export type HandReach = { side: number; facing: number; point: Vector3; weight: number; curl?: number; lean?: number };
const pi = Math.PI, ink = "#211929", red = "#d02b32";
const { ghosts, traits } = rarity;
function contactShadowTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - size / 2) / (size / 2);
      const dy = (y + 0.5 - size / 2) / (size / 2);
      const edge = Math.max(0, 1 - dx * dx - dy * dy);
      const alpha = Math.round(edge * edge * 255);
      const offset = (y * size + x) * 4;
      data[offset + 3] = alpha;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
const colors: Record<string, string> = {
  Yellow: "#ffde26", Green: "#3fb650", Red: red, Blue: "#394be8", Brown: "#854022", Pink: "#ff60ae", Purple: "#913cd1", Multicolor: "#66e2a3",
  "Light Brown": "#c27d39", White: "#fff8ee", Distressed: "#595365", Black: ink,
  Orange: "#ff840e", Camo: "#707344", "Light Ups": "#cdc7b8", "All Hallows Eve": "#622e7b",
  "Bright Yellow": "#fff035", "Grey N Red": "#777583", "White N Grey": "#ebe9e6",
  Pinkish: "#c55b7e", "Outside Clothes": "#d7a878", Army: "#647032", Bred: "#282536",
};

// One draw call per articulated part, including the stitches, fingers and boot laces.
function sculpt(material: MeshLambertMaterial | MeshPhongMaterial, build: (part: ReturnType<typeof tools>) => void) {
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

function wristwatch(material: MeshPhongMaterial) {
  const watch = sculpt(material, ({ add }) => {
    // Wrap the elliptical forearm and leave narrow ink gaps between links.
    add(new CylinderGeometry(0.019, 0.018, 0.024, 32), ink, [0,0,0], [1,1,0.94]);
    for (let i = 0; i < 16; i++) {
      const a = i * pi / 8;
      add(new BoxGeometry(0.007, 0.021, 0.004), i % 2 ? "#716b64" : "#888078",
        [0.019*Math.sin(a), 0, 0.018*Math.cos(a)], [1,1,1], [0,a,0]);
    }
    // The case overlaps the front links so there is no gap in profile.
    add(new CylinderGeometry(0.021, 0.021, 0.009, 40), ink, [0,0,0.02], [1,1,1], [pi/2,0,0]);
    add(new CylinderGeometry(0.0195, 0.0195, 0.002, 40), "#998974", [0,0,0.025], [1,1,1], [pi/2,0,0]);
  });
  watch.name = "Wristwatch";
  watch.position.y = -0.263;
  return watch;
}

// Facing and stride belong to the walker, independent of the selected model.
export function createPlayerMotion() {
  return { last: new Vector3(), facing: 0, heading: 0, phase: 0, clothTravel: 0, stride: 0, run: 0, initialized: false };
}

type PlayerGhostOptions = { floorShadow?: boolean; castShadow?: boolean };

export function createPlayerGhost(id?: number, motion = createPlayerMotion(), options: PlayerGhostOptions = {}) {
  const build = buildPlayerGhost(id,motion,options);
  let part = build.next();
  while (!part.done) part = build.next();
  return part.value;
}

// Tours can yield between expensive parts or abandon a superseded selection.
// The gallery and GLB exporter still consume the same build synchronously.
export function* buildPlayerGhost(id?: number, motion = createPlayerMotion(),
  { floorShadow = true, castShadow = false }: PlayerGhostOptions = {}) {
  const token = ghosts.find(item => item.id === id);
  const look: Record<string, string> = {};
  for (const key of token?.traits ?? []) look[traits[key].category] = traits[key].value;
  // Special editions omit facial traits. Match their finished artwork.
  const eyes = id === 484 ? "Wavy" : id === 288 ? "Boo" : token ? look.Eyes : "Basic";
  const sheet = createSheet(look["Sheet Color"], id, eyes, id === 288 ? "Smiley" : look.Mouth);
  // Start downloading the artwork while the remaining geometry is built.
  yield [sheet.url, sheet.eyeUrl, sheet.mouthUrl];
  const hand = handColor(look, id);
  const shoe = look["Shoe Color"] ?? (id === 675 ? "Army" : "Bred");
  const boot = colors[shoe] ?? red;
  const pants = createPants(look["Pants Color"], colors[look["Pants Color"]] ?? (id === 484 ? colors.Green : "#454587"), id === 484);
  const headwear = createHeadwear(look);
  yield [pants.url, ...headwear.layers.map(layer => layer.url)];
  const gear = createEquipment(shoe, boot, look["Back Item"] ?? (id === 288 ? "Backpack" : undefined));
  yield gear.layers.map(layer => layer.url);
  const group = new Group();
  group.name = id ? "Gary Ghost #" + id : "Gary Ghost";
  const material = new MeshLambertMaterial({ vertexColors: true });
  const watchMetal = look.Wristwatch ? new MeshPhongMaterial({
    vertexColors: true, specular: "#99918b", shininess: 86,
  }) : undefined;
  if (watchMetal) watchMetal.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      // The crystal sits just above the bezel on the front of the case.
      float crystal = smoothstep(.025,.026,vInkPosition.z);
      float glint = 1.0 - abs(dot(normal,normalize(vViewPosition)));
      outgoingLight += vec3(.34,.41,.47) * crystal * glint * glint;
      #include <opaque_fragment>
    `);
    applyInkOutline(shader, "handDrawn", 0.5);
  };
  const gloves = look["Arm Color"] ? new MeshPhongMaterial({
    vertexColors: true, specular: "#54403c", shininess: 30,
  }) : undefined;
  if (gloves) gloves.onBeforeCompile = shader => applyInkOutline(shader, "handDrawn");
  // A little fill keeps the sheet readable in the unlit corners of the cellar.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",
      "outgoingLight += diffuseColor.rgb * 0.27;\n#include <opaque_fragment>");
    applyInkOutline(shader, "handDrawn");
  };
  const body = new Group();
  const junior = id === 675 ? createJunior(body) : undefined;
  body.add(sheet.mesh, headwear.group, gear.group);
  const glitchMaterials: MeshBasicMaterial[] = [];
  if (look["Sheet Color"] === "Glitch White") {
    const fragments = new Group();
    fragments.name = "Glitch Fragments";
    // Cut the displaced pixels from the sheet itself. Coordinates are
    // [center x, y, z, source left, top, width, height, yaw] in the 960x1344 crop.
    const patches = [
      [-0.202,0.72,-0.103, 260,318,48,48,-0.85],
      [0.193,0.67,-0.11, 644,288,11,30,0.95],
      [-0.223,0.55,-0.115, 68,704,40,46,-0.8],
      [0.227,0.51,-0.112, 788,702,48,48,0.86],
      [-0.25,0.41,-0.126, 116,942,48,48,-0.62],
      [0.247,0.395,-0.137, 644,1086,48,48,0.65],
      [-0.124,0.307,-0.168, 337,1182,20,14,-0.3],
      [0.063,0.315,-0.22, 404,1230,88,48,0.2],
      [-0.218,0.45,0.13, 164,990,100,48,-0.7],
      [0.219,0.392,0.135, 788,894,48,48,0.7],
      [-0.057,1.108,-0.104, 356,114,48,60,-0.5],
      [0.074,1.067,-0.112, 513,36,36,42,0.48],
      [-0.146,1.008,-0.105, 284,126,24,48,-0.85],
      [0.151,0.963,-0.108, 566,212,48,10,0.95],
      [-0.18,0.907,-0.105, 308,414,40,48,-1.04],
    ];
    const pixels = new MeshBasicMaterial({ side: DoubleSide, alphaTest: 0.35, toneMapped: false });
    glitchMaterials.push(pixels);
    for (const [x,y,z,left,top,w,h,yaw] of patches) {
      const patch = new PlaneGeometry(w*0.00094, h*0.0008);
      const uv = patch.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i,(left + w*uv.getX(i))/960,1-(top + h*(1-uv.getY(i)))/1344);
      }
      const fragment = new Mesh(patch, pixels);
      fragment.position.set(x,y,z);
      fragment.rotation.y = yaw;
      fragments.add(fragment);
    }
    // Share the texture loaded by either viewer, including its lifetime.
    pixels.visible = false;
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
  const limbs: {
    arm: ReturnType<typeof sculpt>; leg: Group; trouser: ReturnType<typeof pants.leg>;
    boot: ReturnType<typeof gear.boot>; s: number; grip?: Vector3; paint?: ReturnType<typeof attachBrushPaint>;
  }[] = [];
  for (const s of [-1,1]) {
    const tool = painterTool(id, s);
    const palmY = -0.314;
    const angle = s * 0.66;
    const gesture = tool === "Paint palette" ? "palette" :
      (junior && s === 1) || tool === "Paintbrush" ? "brush" : hasPetGhost(id) ? "leash" : "open";
    const pose = look["Arm Color"] ? undefined :
      handPose(s, gesture, stretch, angle, palmY, material);
    yield;
    const arm = sculpt(gloves ?? material, ({ add, ball }) => {
      ball(hand, [0, -0.243, 0], [0.017, 0.085, 0.016]);
      // Only the Boxing orientation uses Arm Color in the final 750.
      if (look["Arm Color"]) return sculptBoxingGlove(s, palmY, add);
      if (pose) add(pose.geometry, hand, [0,0,0], [1,1,1]);
    });
    arm.name = look["Arm Color"] ? "Boxing glove" : s === -1 ? "Left hand" : "Right hand";
    if (arm instanceof Mesh && !look["Arm Color"] && (gesture==="open" || (gesture==="leash" && s<0))) prepareGrip(arm);
    if (look["Hand Color"] === "Multicolor" && arm instanceof Mesh) {
      const { position, color } = arm.geometry.attributes;
      const inks = ["#e78424", "#e78424", "#dc3854", "#3289bc", "#9a438b", "#efb632"].map(c => new Color(c));
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        const key = Math.round(900 * (x + y * 0.7 + z * 0.24));
        const c = inks[Math.abs(key) % inks.length];
        color.setXYZ(i, c.r, c.g, c.b);
      }
    }
    arm.add(sheet.sleeve(s));
    if (watchMetal && s === -1) arm.add(wristwatch(watchMetal));
    arm.scale.y = 1 / stretch;
    arm.position.set(s * 0.174, 0.741, 0);
    arm.rotation.z = angle;
    let paint;
    if (tool) {
      const prop = sculpt(material, parts => sculptPainterTool(tool, parts));
      prop.name = tool;
      // Cancel the resting sleeve angle and stretch, retaining the animated swing.
      prop.rotation.z = -arm.rotation.z;
      const grip = new Group();
      grip.position.y = palmY;
      grip.scale.y = stretch;
      grip.add(prop);
      arm.add(grip);
      if (tool === "Paintbrush") paint = attachBrushPaint(group, prop);
    }
    const leg = new Group();
    // Pivot the trouser leg at the ankle so the sole can stay level on the floor.
    const trouser = pants.leg(s);
    trouser.geometry.translate(0, 0.19, 0);
    trouser.position.y = -0.19;
    leg.add(trouser);
    yield;
    const boot = gear.boot(s);
    const bootScale = 0.855;
    boot.scale.setScalar(bootScale);
    boot.position.y = (bootScale - 1) * (shoe === "Light Ups" ? 0.377 : 0.3925);
    // Turn the toes outward independently of the pant legs.
    boot.rotation.y = s * 0.48;
    leg.add(boot);
    leg.position.set(s * 0.092, 0.41, 0);
    leg.rotation.y = s * 0.38;
    body.add(arm);
    group.add(leg);
    limbs.push({ arm, leg, trouser, boot, s, grip: pose?.grip, paint });
    yield;
  }
  junior?.follow(limbs[1].arm);
  const items = addRandomItems(look, sheet.mesh, limbs[0].arm, limbs[1].arm, material, stretch);
  const accessories = [sheet.threads.material, ...headwear.materials, pants.material, ...gear.layers.map(layer => layer.material),
    ...gear.materials, ...items.layers.map(layer => layer.material), ...items.materials, ...glitchMaterials];
  if (junior) accessories.push(junior.green, ...junior.layers.map(layer => layer.material));
  if (items.chain) accessories.push(items.chain.material);
  if (watchMetal) accessories.push(watchMetal);
  if (gloves) accessories.push(gloves);
  const petMaterial = hasPetGhost(id) ? material.clone() : undefined;
  const updatePet = petMaterial ? attachPet(group, body, limbs[1].arm,
    sculpt(material, ({ ball }) => {
      for (const side of [-1, 1]) {
        ball("#09080b", [side * 0.025, 0.049, 0.071], [0.012, 0.019, 0.007], -side * 0.13);
      }
      ball("#09080b", [0, 0.004, 0.077], [0.009, 0.012, 0.005]);
    }), petMaterial, limbs[1].grip!, material) : undefined;
  if (petMaterial) accessories.push(petMaterial);
  const paint = limbs[1].paint;
  if (paint) accessories.push(paint.material);
  const shadowTexture = contactShadowTexture();
  const shade = new Mesh(new PlaneGeometry(1, 1).rotateX(-pi / 2), new MeshBasicMaterial({
    color: "#160d22", map: shadowTexture, transparent: true, opacity: 0.38,
    depthTest: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, toneMapped: false,
  }));
  shade.name = "Player contact shadow";
  shade.renderOrder = 1;
  shade.scale.set(1.15, 1, 0.88);
  shade.material.opacity = 0.62;
  shade.position.y = 0.03;
  shade.visible = floorShadow;
  group.add(shade);
  if (castShadow) group.traverse(object => {
    if (!(object instanceof Mesh)) return;
    // Shared by My Ghosts and both worlds. Three's depth pass uses the
    // artwork's alphaTest for cutouts such as the moving clip-on tie.
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const solid = materials.every(m =>
      (m instanceof MeshPhongMaterial || m instanceof MeshLambertMaterial || m instanceof MeshStandardMaterial)
      && (!m.transparent || m.alphaTest > 0));
    object.castShadow = solid && !object.userData.lightEffect;
    object.receiveShadow = solid && !object.userData.lightEffect;
  });
  if (castShadow) yield* bakeCharacterOcclusion(group);
  const { last } = motion;
  const direction = new Vector3(), resting = new Vector3(), rotation = new Quaternion();
  const armLength = look["Arm Color"] ? .49 : .32;
  group.rotation.y = motion.facing;
  let previousSpin = 0;
  const preferredHand = painterTool(id,-1) ? 1 :
    (junior || updatePet || look.Balloon || look["Playing Card"] || painterTool(id,1)) ? -1 : undefined;
  const hands = limbs.map(({arm,s}) => ({ arm, palm:new Vector3(0,-armLength,.018), side:s,
    curl(value: number) {
      if (arm instanceof Mesh && arm.morphTargetInfluences) arm.morphTargetInfluences[0]=value;
    },
  }));
  return {
    group,
    // Keep the leash, bucket, cards and balloon out of the reach. A painter
    // can use the brush hand without driving the broad palette into the door.
    preferredHand,
    carryHand: hands[preferredHand === -1 ? 0 : 1],
    otherHand: hands[preferredHand === -1 ? 1 : 0],
    sheet,
    glitchMaterial: glitchMaterials[0],
    layers: [sheet, ...headwear.layers, pants, ...gear.layers, ...items.layers, ...(junior?.layers ?? [])],
    reset() { motion.initialized = false; },
    update(pose: WalkPose, time: number, dt: number, reduced: boolean, opacity: number, gallery?: GalleryPose, handReach?: HandReach, jump = 0, walls?: readonly Bounds[]) {
      sheet.updateFace(dt, reduced);
      const floor = pose.floor ?? 0;
      const dx = pose.x - last.x, dz = pose.z - last.z;
      const travel = Math.hypot(dx, dz);
      const reset = !motion.initialized || travel > 0.55;
      const onSteps = pose.onSteps ?? false;
      const speed = dt > 0 ? travel / dt : 0;
      const runTarget = onSteps ? 0 : MathUtils.smoothstep(speed, 1.85, 3.15);
      const previousContact = .6 + .1 * motion.run;
      motion.run = reset ? 0 : MathUtils.damp(motion.run, runTarget, 10, dt);
      const stepLength = .6 + .22 * motion.run;
      // Each half cycle ends with a new foot taking the weight. Running
      // shortens the planted part of the cycle and adds a brief flight.
      const contact = .6 + .1 * motion.run;
      const support = 1 - contact;
      let footfall = false;
      if (reset) {
        motion.facing = motion.heading = pi - pose.yaw;
        motion.stride = motion.phase = 0;
        motion.initialized = true;
      } else if (travel > 0.0001) {
        motion.heading = Math.atan2(dx, dz);
        const before = motion.phase / pi;
        const after = before + travel / stepLength;
        footfall = Math.floor(after - contact) > Math.floor(before - previousContact);
        motion.phase = (after % 2) * pi;
        // Keep the drape continuous when the feet reset to their idle stance.
        motion.clothTravel = (motion.clothTravel + travel * pi / 0.6 * 0.45) % (2 * pi);
        motion.stride = MathUtils.damp(motion.stride, 1, 13, dt);
      } else {
        motion.stride = MathUtils.damp(motion.stride, 0, 12, dt);
        if (motion.stride < 0.001) motion.stride = 0;
      }
      last.set(pose.x, floor, pose.z);
      if (handReach) motion.heading = handReach.facing;
      const previousFacing = motion.facing;
      const turning = motion.heading - motion.facing;
      motion.facing += Math.atan2(Math.sin(turning), Math.cos(turning)) * (reduced ? 1 : 1 - Math.exp(-14 * dt));
      const facingStep = reset ? 0 : Math.atan2(
        Math.sin(motion.facing - previousFacing), Math.cos(motion.facing - previousFacing));
      group.rotation.y = motion.facing;
      const walking = reduced || gallery ? 0 : motion.stride * (1 - jump);
      const running = motion.run * walking;
      const swing = Math.sin(motion.phase) * walking;
      const passing = Math.cos(motion.phase);
      const clothPhase = reduced ? 0 : time * 0.85 + motion.clothTravel;
      sheet.mesh.morphTargetInfluences![0] = reduced ? 0 : Math.cos(clothPhase);
      sheet.mesh.morphTargetInfluences![1] = reduced ? 0 : Math.sin(clothPhase);
      group.position.copy(last);
      group.position.y += .42 * jump;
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
      shade.visible = floorShadow;
      shade.material.opacity = 0.62 * opacity * (1 - 0.45 * MathUtils.clamp(jump, 0, 1));
      body.position.y = 0.018 + (reduced ? 0 : 0.018 * Math.sin(time * 2.35) * (1-walking)
        + passing * passing * (.017 * walking - .033 * running) + .016 * running);
      if (!gallery) {
        body.position.x = -.009 * passing * walking;
        body.rotation.y = swing * (.045 + .025 * motion.run);
      }
      body.rotation.z = passing * walking * .008;
      body.rotation.x = handReach ? (handReach.lean ?? .047)*handReach.weight : .012 * walking + .044 * running;
      for (const hand of hands) hand.curl(handReach?.side===hand.side ? handReach.curl ?? 0 : 0);
      for (const { arm, leg, trouser, boot, s } of limbs) {
        // Local phase runs from -1 to 1, with the foot passing under the
        // hip at zero. Move back exactly as fast as the root during stance.
        const phase = (motion.phase / pi + (s > 0 ? 1 : 0)) % 2 - 1;
        const recovery = MathUtils.clamp(phase / contact, -1, 1);
        // Match the position and backward velocity of the planted boot
        // at both ends of the swing, so it lands without skating forward.
        const offset = Math.abs(phase) >= contact
          ? Math.sign(phase) - phase
          : recovery * (support + .5 * (1 - recovery * recovery));
        const reach = offset * stepLength * walking * (onSteps ? .35 : 1);
        const lift = Math.cos(.5 * pi * recovery) ** 2 * walking;
        // Measure each shoulder separately so the free arm keeps swinging.
        let freedom = 1;
        if (walls) {
          const yaw = motion.facing + body.rotation.y;
          const x = pose.x + s*.18*Math.cos(yaw);
          const z = pose.z - s*.18*Math.sin(yaw);
          let nearest = .64**2;
          for (const wall of walls) {
            const dx = Math.max(wall.left-x,0,x-wall.right);
            const dz = Math.max(wall.back-z,0,z-wall.front);
            nearest = Math.min(nearest,dx*dx+dz*dz);
          }
          freedom = MathUtils.smoothstep(Math.sqrt(nearest),.23,.64);
        }
        arm.rotation.set(swing * s * (.26 + .18 * motion.run)*freedom,0,
          s*MathUtils.lerp(.15,.66 + .55*jump,freedom));
        arm.scale.y = 1/stretch;
        if (handReach && handReach.side===s && handReach.weight>0) {
          // Solve in the stretched torso's frame, including bob, lean and floor height.
          const {point,weight} = handReach;
          body.worldToLocal(direction.copy(point)).sub(arm.position);
          const length = direction.length();
          resting.set(0,-1,0).applyQuaternion(arm.quaternion);
          rotation.setFromUnitVectors(resting,direction.normalize()).multiply(arm.quaternion);
          arm.quaternion.slerp(rotation,weight);
          arm.scale.y = MathUtils.lerp(arm.scale.y,MathUtils.clamp(length/armLength,.56,1.12),weight);
        }
        leg.position.set(s*0.092, 0.41 + lift * (onSteps ? .105 : .075 + .06 * motion.run), reach);
        leg.position.y += .045 * jump;
        leg.rotation.set(.24 * jump, s * 0.38 * (1-walking), 0);
        boot.rotation.y = s * (0.48 - 0.36 * walking);
        // The boot mesh is authored relative to the hip. Rotate around
        // the ankle so the heel lifts first without detaching the cuff.
        const pitch = lift * (.06 - .22 * recovery);
        boot.rotation.x = pitch;
        boot.position.z = (.19 + boot.position.y) * Math.sin(pitch);
        trouser.rotation.x = -Math.atan2(reach, 0.32);
      }
      let torsoTurn = facingStep;
      if (gallery) {
        const { step, turn, reach, weight, bow, wave, shrug, shuffle, lean, rise, spin, kick, scare } = gallery;
        const side = wave && updatePet ? 1 : gallery.side;
        const yaw = side * turn * 0.68;
        // Rotate the whole character, including held items and the pet. The
        // wrapped delta keeps the hair and chain from snapping after a full turn.
        group.rotation.y += spin;
        const spinDelta = spin - previousSpin;
        torsoTurn += yaw - body.rotation.y + Math.atan2(Math.sin(spinDelta), Math.cos(spinDelta));
        previousSpin = spin;
        shade.material.opacity *= 1 - rise*4;
        body.rotation.y = yaw;
        body.rotation.x = bow;
        body.rotation.z = side * (0.055*reach - 0.035*weight + lean);
        body.position.x = side * (0.039*weight - 0.021*turn);
        body.position.y += rise - 0.022*weight;
        body.position.z = 0.042*turn - 0.42*Math.sin(bow) + 0.065*scare;
        for (const { arm, leg, s } of limbs) {
          const lead = s === -side;
          const lift = lead ? Math.sin(Math.PI*(step+shuffle)) : 0;
          const kickOut = lead ? kick : 0;
          leg.position.set(s*(0.092 + (lead ? 0.024*step + 0.083*shuffle : 0)),
            0.41 + rise + 0.065*lift + 0.048*kickOut, lead ? 0.115*step : 0);
          leg.rotation.x = -0.12*lift - 0.62*kickOut + rise*(lead ? 0.55 : 1.25);
          leg.rotation.y = s*0.38 + (lead ? side*0.32*step : 0) - s*0.48*kickOut;
          arm.position.y = 0.741 + 0.034*shrug + 0.04*scare;
          arm.rotation.z = s*(0.66 + (lead ? 0.48 : -0.16)*reach + (lead ? wave : 0) + 0.62*shrug - bow + 0.12*scare);
          arm.rotation.x = (lead ? -0.52 : 0.24)*reach - 0.24*shrug - bow - 1.58*scare;
        }
      }
      junior?.follow(limbs[1].arm);
      paint?.update(dt, reduced || opacity <= 0, reset);
      items.update(time, reduced, motion.stride, motion.phase, torsoTurn, dt);
      headwear.update(motion.stride, motion.phase, torsoTurn, dt, reduced);
      updatePet?.(time, dt, motion.stride, reduced, reset);
      return footfall && jump === 0 && !gallery;
    },
    dispose() {
      paint?.dispose();
      group.traverse(child => { if (child instanceof Mesh) child.geometry.dispose(); });
      accessories.forEach(part => part.dispose());
      items.chain?.customDepthMaterial?.dispose();
      sheet.material.dispose();
      material.dispose();
      shadowTexture.dispose();
      shade.material.dispose();
    },
  };
}
