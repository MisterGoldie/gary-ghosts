import * as THREE from "three";
import { createGhostModel } from "./ghost-model";

const { Vector3, MathUtils } = THREE;
type Route<Zone extends string> = {
  destinations: Zone[];
  initial: Zone;
  start: THREE.Vector3;
  pickSpot: (zone: Zone) => THREE.Vector3;
  passage: (zone: Zone) => THREE.Vector3[];
  locate: (position: THREE.Vector3) => Zone;
  ground?: (position: THREE.Vector3) => void;
  onSteps?: (position: THREE.Vector3) => boolean;
};

// Round each bend locally so a long glide can't swing wide through a wall.
function glide(points: THREE.Vector3[]) {
  const path = new THREE.CurvePath<THREE.Vector3>();
  let start = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const bend = points[i];
    const trim = (toward: THREE.Vector3) =>
      bend.clone().lerp(toward, Math.min(0.45, 0.38 / bend.distanceTo(toward)));
    const entry = trim(points[i - 1]), exit = trim(points[i + 1]);
    path.add(new THREE.LineCurve3(start, entry));
    path.add(new THREE.QuadraticBezierCurve3(entry, bend, exit));
    start = exit;
  }
  path.add(new THREE.LineCurve3(start, points[points.length - 1]));
  return path;
}

function createWanderer<Zone extends string>(group: THREE.Group, random: () => number, route: Route<Zone>) {
  const { destinations, pickSpot, passage } = route;
  const between = (low: number, high: number) => MathUtils.lerp(low, high, random());

  const position = group.position.copy(route.start);
  const ahead = new Vector3();
  let room = route.initial;
  let glance = 0;
  let heading = between(-0.24, 0.24);
  let wait = between(1.25, 2.25);
  let path: THREE.CurvePath<THREE.Vector3> | undefined;
  let duration = 0, elapsed = 0;
  let pace = 1, targetPace = 1, changePaceIn = 0;
  let visibleFor = between(14, 32), hiddenFor = 0;
  let fadeIn = 2, fadeOut = between(1.2, 2.4);

  function relocate() {
    // room is the destination, so use the actual position at disappearance.
    const here = route.locate(position);
    const choices = destinations.filter(name => name !== here);
    room = choices[Math.floor(random() * choices.length)];
    position.copy(pickSpot(room));
    path = undefined;
    wait = between(2, 4);
    heading = between(-Math.PI, Math.PI);
    visibleFor = between(22, 46);
    fadeOut = between(1.2, 2.4);
    fadeIn = 0;
  }

  function depart() {
    let next = destinations[Math.floor(random() * destinations.length)];
    let spot = pickSpot(next);
    if (next === room && spot.distanceTo(position) < 0.9) {
      const others = destinations.filter(name => name !== room);
      next = others[Math.floor(random() * others.length)];
      spot = pickSpot(next);
    }
    const via = room === next ? [] : [...passage(room).reverse(), ...passage(next)];
    path = glide([position.clone(), ...via, spot]);
    duration = path.getLength() / between(0.55, 0.96);
    // Start turning a little before lifting off toward the next spot.
    elapsed = -0.45;
    room = next;
  }

  function wander(step: number) {
    if (step === 0) return glance;
    if (!path) {
      wait -= step;
      if (wait <= 0) depart();
    }
    if (path) {
      changePaceIn -= step;
      if (changePaceIn <= 0) {
        targetPace = random() < 0.18 ? 0.08 : between(0.62, 1.19);
        changePaceIn = between(1.1, 3.8);
      }
      pace = MathUtils.damp(pace, targetPace, 3, step);
      elapsed += step * pace;
      const progress = MathUtils.smoothstep(elapsed, 0, duration);
      path.getPoint(progress, position);
      route.ground?.(position);
      if (progress < 1) {
        path.getPoint(Math.min(1, progress + 0.24 / path.getLength()), ahead);
        heading = Math.atan2(ahead.x - position.x, ahead.z - position.z);
      } else {
        path = undefined;
        wait = between(0.3, 5);
        heading += between(-1.8, 1.8);
      }
    }

    // Look into turns before the trailing cloth catches up.
    const angle = heading - group.rotation.y;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    group.rotation.y += MathUtils.clamp(turn * 4, -2.05, 2.05) * step;
    glance = MathUtils.damp(glance, MathUtils.clamp(turn, -0.43, 0.43), 4, step);
    return glance;
  }

  return function update(step: number) {
    if (hiddenFor > 0) {
      hiddenFor -= step;
      if (hiddenFor <= 0) relocate();
      return { glance, opacity: 0 };
    }
    visibleFor -= step;
    fadeIn += step;
    if (visibleFor <= 0) hiddenFor = between(6, 17);
    const opacity = MathUtils.smootherstep(fadeIn, 0, 1.8) * MathUtils.smootherstep(visibleFor, 0, fadeOut);
    return { glance: wander(step), opacity };
  };
}

export function createRoamingGhost<Zone extends string>(texture: THREE.Texture, route: Route<Zone>, random = Math.random) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const model = createGhostModel(texture);
  const { group } = model;
  const wander = createWanderer(group, random, route);
  let elapsed = 0;

  function update(delta: number, eye: THREE.Vector3, reducedMotion: boolean) {
    const step = reducedMotion ? 0 : Math.min(delta, 0.12);
    elapsed += step;
    const { glance, opacity } = wander(step);
    // The camera only controls the close-up fade to avoid clipping the mesh.
    const p = group.position;
    const distance = Math.hypot(eye.x - p.x, eye.z - p.z, eye.y - p.y - 1.51);
    model.animate(elapsed, glance, opacity * MathUtils.smoothstep(distance, 0.47, 1.05), route.onSteps?.(p) ?? false);
  }
  return { group, update, dispose: model.dispose };
}
