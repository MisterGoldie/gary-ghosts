import {
  CatmullRomCurve3, DoubleSide, Float32BufferAttribute, Group, MathUtils, Mesh, MeshLambertMaterial, MeshPhongMaterial,
  PlaneGeometry, SphereGeometry, TubeGeometry, Vector3, type Object3D,
} from "three";

import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyInkOutline } from "./ammons-ink";
import { spring } from "./ammons-motion";

// Fit a closed necklace over both shoulders. Build in unstretched units
// so the oval links retain their proportions on the tall cloak.
function goldChain(stretch: number) {
  const points = [
    [0, 0.56, 0.207], [0.119, 0.602, 0.184], [0.195, 0.693, 0.117],
    [0.214, 0.794, 0.051], [0.211, 0.824, 0], [0.2, 0.807, -0.074],
    [0.156, 0.753, -0.153], [0.083, 0.724, -0.192], [0, 0.714, -0.206],
  ].map(([x,y,z]) => new Vector3(x, y * stretch, z));
  const path = new CatmullRomCurve3([
    ...points, ...points.slice(1,-1).reverse().map(p => new Vector3(-p.x,p.y,p.z)),
  ], true);
  const count = 36;
  const pitch = path.getLength() / count;
  const links = [];
  for (let i = 0; i < count; i++) {
    const center = path.getPointAt(i / count);
    const along = path.getTangentAt(i / count);
    const radial = new Vector3(center.x, 0, center.z).normalize();
    const across = new Vector3().crossVectors(radial, along).normalize();
    across.applyAxisAngle(along, i % 2 ? 0.79 : -0.79);
    const oval = Array.from({ length: 16 }, (_, j) => {
      const angle = j * Math.PI / 8;
      return center.clone().addScaledVector(along, pitch * 0.79 * Math.cos(angle))
        .addScaledVector(across, 0.021 * Math.sin(angle));
    });
    links.push(new TubeGeometry(new CatmullRomCurve3(oval, true), 32, 0.0085, 10, true));
  }
  const material = new MeshPhongMaterial({
    color: "#e7a62b", specular: "#ffec9a", shininess: 34, emissive: "#674009",
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float edge = abs(dot(normal, normalize(vViewPosition)));
      outgoingLight *= mix(0.035, 1.0, smoothstep(0.13, 0.42, edge));
      #include <opaque_fragment>
    `);
    applyInkOutline(shader, "handDrawn");
  };
  const chain = new Mesh(mergeGeometries(links), material);
  chain.name = "Gold Chain";
  // Leave clearance for the moving folds under the lower links.
  chain.scale.set(1.026, 1 / stretch, 1.026);
  return chain;
}

// Sampled separately because boxing uses different inks for the same color names.
const hands: Record<string, string> = {
  Blue: "#4242e5", Brown: "#715e47", Pink: "#ff29f3", Green: "#4f7a34",
  Purple: "#8f5ea5", "Light Brown": "#c07125", White: "#ffffff",
  Yellow: "#e1d614", Red: "#e61d1a", Multicolor: "#e78424",
};
const arms: Record<string, string> = {
  Blue: "#2a2ae5", Green: "#0eaa00", White: "#ffffff", Red: "#fe4209", Yellow: "#f0ee00",
};

export function handColor(look: Record<string, string>, id?: number) {
  if (id === 675) return "#53484e";
  if (id === 484) return hands["Light Brown"];
  return hands[look["Hand Color"]] ?? arms[look["Arm Color"]] ?? "#fff8e8";
}

function clipOnTie(sheet: Mesh, material: MeshLambertMaterial, stretch: number) {
  // The clip starts at (475, 550) in the 960 x 1344 sheet crop. Keep the
  // knot rigid down to row 685, then bend the blade in unstretched units.
  const geometry = new PlaneGeometry(1, 1, 8, 24);
  const { position, uv } = geometry.attributes;
  const tie = new Mesh(geometry, material);
  tie.name = "Clip On Tie";
  tie.position.set(0, 0.715, 0.179);
  tie.scale.y = 1 / stretch;
  sheet.add(tie);
  const pixel = 0.00083;
  const rows = Array.from({ length: 25 }, (_, i) => {
    const y = 535 + i * 21.5;
    for (let j = 0; j <= 8; j++) uv.setXY(i*9+j, (380+j*25)/960, 1-y/1344);
    return { y, length: Math.max(0, y-685)*pixel };
  });
  let angle = 0, speed = 0, lift = 0, liftSpeed = 0;
  function pose() {
    rows.forEach(({ y, length }, i) => {
      const bend = MathUtils.smoothstep(length, 0, 0.09);
      const swing = angle * bend;
      const sin = Math.sin(swing), cos = Math.cos(swing);
      const down = (Math.min(y,685)-550)*pixel + length*cos*Math.cos(lift);
      for (let j = 0; j <= 8; j++) {
        const across = (380+j*25-480)*pixel;
        const x = across*cos + length*sin;
        // Bow across the chest and leave room for the moving hem.
        const z = 0.15*down + length*Math.sin(lift) - 1.25*across*across;
        position.setXYZ(i*9+j, x, across*sin-down, z);
      }
    });
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  pose();
  return (stride: number, phase: number, turnRate: number, dt: number, reset: boolean) => {
    const idle = stride < 0.001 && Math.abs(turnRate) < 0.001;
    const motion = Math.abs(angle) + Math.abs(speed) + Math.abs(lift) + Math.abs(liftSpeed);
    if (reset || (idle && motion < 0.001)) {
      if (motion === 0) return;
      angle = speed = lift = liftSpeed = 0;
    } else {
      // A damped pendulum lags turns and swings back through vertical on stops.
      const drive = stride*0.23*Math.sin(phase) - MathUtils.clamp(turnRate*0.065,-0.45,0.45);
      speed += (49*(drive-Math.sin(angle)) - 6*speed)*dt;
      angle = MathUtils.clamp(angle + speed*dt,-0.56,0.56);
      const outward = stride*0.08*(1+Math.sin(2*phase)) + 0.22*Math.abs(angle);
      [lift,liftSpeed] = spring(lift,liftSpeed,outward,dt);
    }
    pose();
  };
}

export function addRandomItems(look: Record<string, string>, sheet: Mesh,
  left: Object3D, right: Object3D, solid: MeshLambertMaterial, stretch: number) {
  const layers: { material: MeshLambertMaterial; url: string }[] = [];
  const materials: MeshLambertMaterial[] = [];
  function art(name: string) {
    const material = new MeshLambertMaterial({ alphaTest: 0.35, side: DoubleSide });
    material.onBeforeCompile = shader => applyInkOutline(shader, "handDrawn");
    material.visible = false;
    layers.push({ material, url: "/ghost-items/" + name.toLowerCase().replaceAll(" ", "-") + ".webp" });
    return material;
  }

  const chain = look["Gold Chain"] ? goldChain(stretch) : undefined;
  const chainPivot = chain ? new Group() : undefined;
  if (chain && chainPivot) {
    chain.name = "Gold Chain";
    chain.position.y = -0.82;
    chainPivot.name = "Gold Chain Motion";
    chainPivot.position.y = 0.82;
    chainPivot.add(chain);
    sheet.add(chainPivot);
  }

  const updateTie = look["Clip On Tie"] ? clipOnTie(sheet, art("Clip On Tie"), stretch) : undefined;

  // These layers share the generator coordinates of the cloak. Keep only the
  // front triangles so the artwork never repeats across the character's back.
  for (const name of ["Boy Scout Belt", "Breasts", "Nose"]) {
    if (!look[name]) continue;
    const geo = sheet.geometry.clone();
    const index = geo.getIndex()!;
    const front: number[] = [];
    const normal = geo.attributes.normal;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
      if (normal.getZ(a) + normal.getZ(b) + normal.getZ(c) > 0) front.push(a,b,c);
    }
    geo.setIndex(front);
    const item = new Mesh(geo, art(name));
    item.name = name;
    item.morphTargetInfluences = sheet.morphTargetInfluences;
    item.scale.set(1.012, 1, 1.012);
    item.position.z = name === "Nose" ? 0.009 : 0.003;
    sheet.add(item);
  }
  if (look.Wristwatch) {
    const watch = new Mesh(new PlaneGeometry(0.068, 0.053), art("Wristwatch"));
    watch.position.set(0, -0.272, 0.028);
    watch.rotation.z = -left.rotation.z;
    left.add(watch);
  }
  if (look["Playing Card"]) {
    const card = new Mesh(new PlaneGeometry(0.17, 0.19), art("Playing Card"));
    card.position.set(0.07, -0.302, 0.008);
    card.rotation.z = -right.rotation.z;
    right.add(card);
  }
  let tether: Group | undefined;
  if (look.Balloon) {
    tether = new Group();
    tether.name = "Balloon Tether";
    tether.position.set(0.008, -0.335, 0);
    right.add(tether);
    const curve = new CatmullRomCurve3([
      new Vector3(), new Vector3(0.085, 0.19, 0), new Vector3(0.094, 0.38, 0.014),
      new Vector3(0.13, 0.53, 0), new Vector3(0.14, 0.65, 0),
    ]);
    const string = new TubeGeometry(curve, 28, 0.0022, 5);
    string.setAttribute("color", new Float32BufferAttribute(new Float32Array(string.attributes.position.count * 3).fill(0.009), 3));
    const line = new Mesh(string, solid);
    tether.add(line);
    // Rows of the 250 x 310 illustration, including the pinched neck and flared knot.
    // Project the same artwork onto both halves of a single closed skin.
    const profile = [
      [14,143,143],[16,127,162],[21,113,176],[32,97,189],[50,77,203],
      [70,65,214],[90,60,222],[110,57,226],[130,60,226],[150,62,224],
      [170,67,221],[190,76,214],[210,88,206],[230,105,195],[245,125,184],
      [259,146,176],[267,159,173],[270,162,172],[274,161,175],[281,156,184],
      [290,151,194],[294,150,191],[297,149,176],[303,149,156],[305,150,150],
    ];
    const sides = 48;
    const globe = new SphereGeometry(1, sides, profile.length - 1);
    const { position, uv } = globe.attributes;
    for (let i = 0; i < position.count; i++) {
      const [row, left, right] = profile[Math.floor(i / (sides + 1))];
      const angle = (i % (sides + 1)) * 2 * Math.PI / sides;
      const radius = (right - left) / 2;
      const x = left + radius * (1 - Math.cos(angle));
      const depth = radius * Math.sin(angle) * (row > 270 ? 0.42 : 1);
      position.setXYZ(i, (x - 167) * 0.001, (270 - row) * 0.001, depth * 0.001);
      uv.setXY(i, x / 250, 1 - row / 310);
    }
    globe.computeVertexNormals();
    const latex = art("Balloon");
    latex.alphaTest = 0;
    latex.color.set("#c42d28");
    latex.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #ifdef USE_MAP
          vec4 paint = texture2D(map, vMapUv);
          diffuseColor.rgb = mix(diffuseColor.rgb, paint.rgb, paint.a);
        #endif
      `);
      applyInkOutline(shader, "wobble", 0.55);
    };
    const balloon = new Mesh(globe, latex);
    balloon.name = "Balloon";
    balloon.position.copy(curve.getPoint(1));
    tether.add(balloon);
  }
  let chainTiltX = 0, chainTiltY = 0, chainTiltZ = 0;
  let chainVelocityX = 0, chainVelocityY = 0, chainVelocityZ = 0;
  let balloonTiltX = 0, balloonTiltY = 0, balloonTiltZ = 0;
  let balloonVelocityX = 0, balloonVelocityY = 0, balloonVelocityZ = 0;
  return { layers, materials, chain, update(time: number, reduced: boolean, stride = 0, phase = 0,
    facingStep = 0, dt = 0.016) {
    updateTie?.(stride, phase, facingStep / Math.max(dt, 0.001), MathUtils.clamp(dt, 0, 0.05), reduced);
    if (chainPivot) {
      if (reduced) {
        chainTiltX = chainTiltY = chainTiltZ = 0;
        chainVelocityX = chainVelocityY = chainVelocityZ = 0;
      } else {
        const step = Math.min(Math.max(dt, 0), 0.05);
        const gait = phase * 2;
        const turnRate = facingStep / Math.max(dt, 0.001);
        const targetX = stride * 0.035 * Math.sin(gait + 0.7);
        const targetY = MathUtils.clamp(-turnRate * 0.04, -0.14, 0.14);
        const targetZ = stride * 0.045 * Math.sin(gait);
        [chainTiltX, chainVelocityX] = spring(chainTiltX, chainVelocityX, targetX, step);
        [chainTiltY, chainVelocityY] = spring(chainTiltY, chainVelocityY, targetY, step);
        [chainTiltZ, chainVelocityZ] = spring(chainTiltZ, chainVelocityZ, targetZ, step);
      }
      chainPivot.rotation.set(chainTiltX, chainTiltY, chainTiltZ);
    }
    if (!tether) return;
    tether.quaternion.copy(right.quaternion).invert();
    if (reduced) {
      balloonTiltX = balloonTiltY = balloonTiltZ = 0;
      balloonVelocityX = balloonVelocityY = balloonVelocityZ = 0;
    } else {
      const step = Math.min(Math.max(dt, 0), 0.05);
      const turnRate = facingStep / Math.max(dt, 0.001);
      const targetX = stride * 0.22 * Math.sin(phase + 0.45);
      const targetY = MathUtils.clamp(-turnRate * 0.055, -0.32, 0.32);
      const targetZ = stride * 0.18 * Math.sin(phase - 0.6);
      [balloonTiltX, balloonVelocityX] = spring(balloonTiltX, balloonVelocityX, targetX, step);
      [balloonTiltY, balloonVelocityY] = spring(balloonTiltY, balloonVelocityY, targetY, step);
      [balloonTiltZ, balloonVelocityZ] = spring(balloonTiltZ, balloonVelocityZ, targetZ, step);
    }
    tether.rotateX(balloonTiltX);
    tether.rotateY(balloonTiltY);
    tether.rotateZ(balloonTiltZ);
  }};
}
