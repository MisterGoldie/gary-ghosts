import {
  CatmullRomCurve3, CircleGeometry, DoubleSide, Float32BufferAttribute, Group, MathUtils, Matrix4, Mesh, MeshLambertMaterial, MeshPhongMaterial,
  MeshDepthMaterial, PlaneGeometry, SphereGeometry, TubeGeometry, Vector2, Vector3, type Object3D,
} from "three";

import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyInkOutline } from "./ink";
import { spring } from "./motion";

// Both the link vertices and their shadow use sheet-local coordinates.
// Anchor the top to the sleeves, fading to free swing down the chest and back.
const shoulderMotion = `
  uniform mat4 chainInverse;
  uniform vec2 leftShoulder;
  uniform vec2 rightShoulder;

  float shoulderWeight(float z) {
    return 1.0 - smoothstep(0.078, 0.15, abs(z));
  }

  vec3 followSleeve(vec3 point, float direction) {
    vec2 shoulder = point.x < 0.0 ? leftShoulder : rightShoulder;
    float a = direction * shoulder.x;
    float c = cos(a), s = sin(a);
    point.y -= 0.741 + (direction < 0.0 ? shoulder.y : 0.0);
    point.yz = mat2(c, s, -s, c) * point.yz;
    point.y += 0.741 + (direction > 0.0 ? shoulder.y : 0.0);
    return point;
  }
`;

// Track the chain around the entire torso. Include radial distance so a
// raised arm can't pick up a stripe far away from the actual links.
function chainMotion(sheet: Mesh, pivot: Group, path: CatmullRomCurve3, stretch: number,
  gold: MeshPhongMaterial, depth: MeshDepthMaterial) {
  const cloth = sheet.material as MeshPhongMaterial;
  const compile = cloth.onBeforeCompile;
  const key = cloth.customProgramCacheKey();
  const drape = Array.from({ length: 17 }, (_, i) => {
    const p = path.getPointAt(i / 32);
    return new Vector3(Math.atan2(Math.abs(p.x), p.z) * 0.2, p.y / stretch, Math.hypot(p.x, p.z));
  });
  const worldToSheet = new Matrix4();
  const inverse = new Matrix4();
  const uniforms = {
    chainInverse: { value: inverse },
    leftShoulder: { value: new Vector2() },
    rightShoulder: { value: new Vector2() },
  };
  // The visible links and the shadow map must bend around the same shoulders.
  gold.customProgramCacheKey = depth.customProgramCacheKey = () => "cuban-link-" + stretch;
  const bendLinks: MeshPhongMaterial["onBeforeCompile"] = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shoulderMotion + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec3 rest = position;
      rest.y /= ${stretch.toFixed(4)};
      vec3 held = (chainInverse * vec4(followSleeve(rest, 1.0), 1.0)).xyz;
      held.y *= ${stretch.toFixed(4)};
      transformed = mix(position, held, shoulderWeight(rest.z));
    `);
  };
  depth.onBeforeCompile = bendLinks;
  gold.onBeforeCompile = (shader, renderer) => {
    bendLinks(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float edge = abs(dot(normal, normalize(vViewPosition)));
      outgoingLight *= mix(0.035, 1.0, smoothstep(0.24, 0.52, edge));
      #include <opaque_fragment>
    `);
    applyInkOutline(shader, "handDrawn", 0.65);
  };
  cloth.customProgramCacheKey = () => key + "-chain";
  cloth.onBeforeCompile = (shader, renderer) => {
    compile.call(cloth, shader, renderer);
    shader.uniforms.chainDrape = { value: drape };
    // Sleeves have separate arm pivots. Use their posed vertices without
    // changing the local coordinates used by the face and pencil marks.
    shader.uniforms.worldToSheet = {
      get value() { return worldToSheet.copy(sheet.matrixWorld).invert(); },
    };
    shader.vertexShader = "uniform mat4 worldToSheet; varying vec3 chainPoint;\n" +
      shader.vertexShader.replace("#include <project_vertex>", `
        chainPoint = (worldToSheet * (modelMatrix * vec4(transformed, 1.0))).xyz;
        #include <project_vertex>
      `);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = `
      varying vec3 chainPoint;
      uniform vec3 chainDrape[17];
      ${shoulderMotion}
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
      if (chainPoint.y > 0.46 && chainPoint.y < 0.91) {
        vec3 local = (chainInverse * vec4(chainPoint, 1.0)).xyz;
        float shoulder = shoulderWeight(chainPoint.z);
        local = mix(local, followSleeve(chainPoint, -1.0), shoulder);
        vec3 drapeUV = vec3(atan(abs(local.x), local.z) * 0.2,
          local.y + mix(0.007, 0.014, shoulder), length(local.xz));
        float d2 = 1.0;
        for (int i = 0; i < 16; i++) {
          vec3 edge = chainDrape[i+1] - chainDrape[i];
          vec3 delta = drapeUV - chainDrape[i];
          delta -= edge * clamp(dot(delta.xy, edge.xy) / dot(edge.xy, edge.xy), 0.0, 1.0);
          delta.z *= mix(0.32, 0.67, shoulder);
          d2 = min(d2, dot(delta, delta));
        }
        outgoingLight *= 0.42 + 0.58 * smoothstep(0.018, 0.033, sqrt(d2));
      }
      #include <opaque_fragment>
    `);
  };
  return (left: Object3D, right: Object3D) => {
    // Keep extreme gallery gestures from pulling a necklace up over the face.
    uniforms.leftShoulder.value.set(MathUtils.clamp(left.rotation.x, -0.30, 0.30), left.position.y - 0.741);
    uniforms.rightShoulder.value.set(MathUtils.clamp(right.rotation.x, -0.30, 0.30), right.position.y - 0.741);
    pivot.updateMatrix();
    // Undo the pivot in sheet space, including the hinge height.
    inverse.copy(pivot.matrix).invert();
    inverse.elements[13] += pivot.position.y;
  };
}

// Fit a closed necklace over both shoulders. Build in unstretched units
// so the links retain their proportions on the tall cloak.
function chainShape(stretch: number) {
  const points = [
    [0, 0.56, 0.201], [0.117, 0.602, 0.175], [0.185, 0.69, 0.118],
    [0.212, 0.756, 0.076], [0.222, 0.793, 0.043], [0.222, 0.799, 0],
    [0.213, 0.79, -0.044], [0.192, 0.765, -0.088],
    [0.145, 0.753, -0.14], [0.077, 0.724, -0.184], [0, 0.714, -0.199],
  ].map(([x,y,z]) => new Vector3(x, y * stretch, z));
  const path = new CatmullRomCurve3([
    ...points, ...points.slice(1,-1).reverse().map(p => new Vector3(-p.x,p.y,p.z)),
  ], true);
  const count = 32;
  const pitch = path.getLength() / count;
  // Opposite corners of a Cuban link pass over and under its neighbors.
  // Flatten the whole weave, including the wire, but retain its drawn normals.
  const loop = Array.from({ length: 24 }, (_, j) => {
    const a = j * Math.PI / 12;
    const twist = Math.sin(2 * a);
    return new Vector3(0.77 * Math.cos(a), 0.5 * Math.sin(a), twist * (0.37 - 0.08 * twist * twist));
  });
  const link = new TubeGeometry(new CatmullRomCurve3(loop, true), 48, 0.19, 12, true);
  const links = [];
  const p = new Vector3(), n = new Vector3();
  for (let i = 0; i < count; i++) {
    const shape = link.clone();
    const { position, normal } = shape.attributes;
    for (let j = 0; j < position.count; j++) {
      p.fromBufferAttribute(position, j);
      n.fromBufferAttribute(normal, j);
      const u = MathUtils.euclideanModulo(i + p.x, count) / count;
      const center = path.getPointAt(u);
      const along = path.getTangentAt(u);
      // Roll the flat links onto the sloping sleeve cap, then let them
      // turn toward the chest and back as the chain hangs down.
      const shoulder = 1 - MathUtils.smoothstep(Math.abs(center.z), 0.03, 0.145);
      const across = new Vector3(center.x, 0.225 * shoulder, center.z).cross(along).normalize();
      const outward = new Vector3().crossVectors(along, across);
      center.addScaledVector(across, pitch * p.y).addScaledVector(outward, pitch * p.z * 0.26);
      const facing = along.multiplyScalar(n.x).addScaledVector(across, n.y).addScaledVector(outward, n.z);
      position.setXYZ(j, center.x, center.y, center.z);
      normal.setXYZ(j, facing.x, facing.y, facing.z);
    }
    links.push(shape);
  }
  return {stretch,path,geometry:mergeGeometries(links)};
}

let chainTemplate: ReturnType<typeof chainShape> | undefined;
function goldChain(stretch: number, sheet: Mesh, pivot: Group) {
  if (chainTemplate?.stretch!==stretch) chainTemplate = chainShape(stretch);
  const {path,geometry} = chainTemplate;
  const material = new MeshPhongMaterial({
    color: "#bb9131", specular: "#efdaa4", shininess: 24, emissive: "#86651e",
  });
  const chain = new Mesh(geometry.clone(), material);
  chain.name = "Gold Chain";
  // Leave clearance for the moving folds under the lower links.
  chain.scale.set(1, 1 / stretch, 1);
  const depth = new MeshDepthMaterial();
  chain.customDepthMaterial = depth;
  return { chain, update: chainMotion(sheet, pivot, path, stretch, material, depth) };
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
  // The world shadow maps can be wider than the knot per texel. Project
  // the actual print onto the chest for close contact, fading as it lifts.
  const cloth = sheet.material as MeshPhongMaterial;
  const compile = cloth.onBeforeCompile;
  const key = cloth.customProgramCacheKey();
  const swing = new Vector2();
  cloth.customProgramCacheKey = () => key + "-tie";
  cloth.onBeforeCompile = (shader, renderer) => {
    compile.call(cloth, shader, renderer);
    shader.uniforms.tiePrint = { get value() { return material.visible ? material.map : null; } };
    shader.uniforms.tieMotion = { value: swing };
    shader.uniforms.tieStretch = { value: stretch };
    shader.fragmentShader = `
      uniform sampler2D tiePrint;
      uniform vec2 tieMotion;
      uniform float tieStretch;
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
      if (clothPosition.z > 0.09 && clothPosition.y < 0.74 && clothPosition.y > 0.30) {
        float down = (0.715 - clothPosition.y) * tieStretch - 0.006;
        float knot = 135.0 * 0.00083;
        float turn = tieMotion.x * smoothstep(0.0, 0.09, down - knot);
        float across = clothPosition.x * cos(turn) - (down - knot) * sin(turn);
        float along = clothPosition.x * sin(turn) + (down - knot) * cos(turn);
        along /= cos(tieMotion.y);
        vec2 px = vec2(480.0 + across / 0.00083, 685.0 + along / 0.00083);
        if (abs(across) < 0.083 && px.y > 535.0 && px.y < 1051.0) {
          float gap = 0.179 + 0.15 * down + max(along, 0.0) * sin(tieMotion.y)
            - 1.25 * across * across - clothPosition.z;
          vec2 uvTie = vec2(px.x / 960.0, 1.0 - px.y / 1344.0);
          float mask = texture2D(tiePrint, uvTie, 2.0).a;
          outgoingLight *= 1.0 - 0.34 * mask * (1.0 - smoothstep(0.015, 0.115, gap));
        }
      }
      #include <opaque_fragment>
    `);
  };
  function pose() {
    swing.set(angle, lift);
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

  const chainPivot = look["Gold Chain"] ? new Group() : undefined;
  const necklace = chainPivot && goldChain(stretch, sheet, chainPivot);
  const chain = necklace?.chain;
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
  const watch = left.getObjectByName("Wristwatch");
  if (watch) {
    // Sample only the dial from the 75 x 58 drawing, excluding the painted strap.
    const face = new CircleGeometry(0.0185, 40);
    const uv = face.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (33 + 35*(uv.getX(i)-0.5))/75, 1-(27 - 36*(uv.getY(i)-0.5))/58);
    }
    const dial = new Mesh(face, art("Wristwatch"));
    dial.name = "Watch dial";
    dial.position.z = 0.0263;
    dial.rotation.z = -left.rotation.z;
    watch.add(dial);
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
        // Keep the low-profile weave against the cloth through a turn.
        const targetX = stride * 0.012 * Math.sin(gait + 0.7);
        const targetY = MathUtils.clamp(-turnRate * 0.025, -0.065, 0.065);
        const targetZ = stride * 0.028 * Math.sin(gait);
        [chainTiltX, chainVelocityX] = spring(chainTiltX, chainVelocityX, targetX, step);
        [chainTiltY, chainVelocityY] = spring(chainTiltY, chainVelocityY, targetY, step);
        [chainTiltZ, chainVelocityZ] = spring(chainTiltZ, chainVelocityZ, targetZ, step);
      }
      chainPivot.rotation.set(chainTiltX, chainTiltY, chainTiltZ);
      necklace?.update(left, right);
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
