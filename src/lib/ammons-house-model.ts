import * as THREE from "three";

type Point = [number, number, number];

// One repeatable noise field keeps rain streaks continuous across instanced boards.
function weatherExterior(textures: Set<THREE.Texture>) {
  const pixels = new Uint8Array(256 * 256);
  let seed = 3860;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const noise = new THREE.DataTexture(pixels, 256, 256, THREE.RedFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.generateMipmaps = true;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  textures.add(noise);

  return (materials: THREE.MeshStandardMaterial[], wear: number, rust: number) => {
    for (const mat of materials) {
      mat.onBeforeCompile = shader => {
        shader.uniforms.weatherNoise = { value: noise };
        shader.uniforms.weatherWear = { value: new THREE.Vector2(wear, rust) };
        shader.vertexShader = "varying vec3 weatherPos;\n" + shader.vertexShader.replace(
          "#include <project_vertex>", `#include <project_vertex>
          vec4 weatherLocal = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            weatherLocal = instanceMatrix * weatherLocal;
          #endif
          weatherPos = (modelMatrix * weatherLocal).xyz;`);
        shader.fragmentShader = `
          varying vec3 weatherPos;
          uniform sampler2D weatherNoise;
          uniform vec2 weatherWear;
          float mottling(vec2 p) { return texture2D(weatherNoise, p / 256.0).r; }
        ` + shader.fragmentShader.replace("#include <color_fragment>", `
          #include <color_fragment>
          vec3 p = weatherPos;
          vec3 face = abs(cross(dFdx(p), dFdy(p)));
          vec2 uv = face.y > max(face.x, face.z) ? p.xz : vec2(p.x + p.z, p.y);
          float grain = mottling(uv * 106.0);
          float stain = 0.46 * mottling(uv * 2.8) + 0.31 * mottling(uv * 9.0)
                      + 0.15 * mottling(uv * 31.0) + 0.08 * grain;
          float runoff = mottling(uv * vec2(42.0, 2.1)) * mottling(uv * vec2(11.0, 1.3));
          float damp = 1.0 - smoothstep(0.42, 1.48, p.y + 0.55 * (stain - 0.5));
          float dirt = smoothstep(0.35, 0.86, stain + 0.32 * runoff + 0.22 * damp);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.27, 0.23, 0.16), dirt * weatherWear.x);
          float oxide = smoothstep(0.49, 0.68, stain + 0.29 * runoff + 0.12 * (grain - 0.5));
          vec3 corrosion = mix(vec3(0.085, 0.023, 0.008), vec3(0.48, 0.138, 0.032), grain);
          diffuseColor.rgb = mix(diffuseColor.rgb, corrosion, oxide * weatherWear.y);
        `);
      };
    }
  };
}

/** An exterior interpretation of the reference photograph, not a surveyed replica. */
export function createAmmonsHouseModel() {
  const group = new THREE.Group();
  group.name = "Ammons house exterior";
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const branchGeometry = new THREE.CylinderGeometry(0.65, 1, 1, 7);
  geometries.add(boxGeometry);
  geometries.add(branchGeometry);
  const batches = new Map<THREE.Material, { boxes: THREE.Matrix4[]; branches: THREE.Matrix4[] }>();
  const transform = new THREE.Object3D();

  function material(color: string, options: THREE.MeshStandardMaterialParameters = {}) {
    const result = new THREE.MeshStandardMaterial({ color, roughness: 0.92, ...options });
    materials.add(result);
    return result;
  }
  const palette = {
    siding: material("#b8b5a8"),
    sidingLight: material("#c2bfb2"),
    sidingDark: material("#aaa99e"),
    seams: material("#8c8e85"),
    frame: material("#ded8c6"),
    trim: material("#bbb6a5"),
    wood: material("#7b7b6c"),
    roof: material("#343b3a"),
    roofSeams: material("#444b48"),
    stone: material("#969587"),
    foundation: material("#73776d"),
    glass: material("#273632", { roughness: 0.38, metalness: 0.18, emissive: "#d8a05d", emissiveIntensity: 0.3 }),
    curtain: material("#6c7164", { emissive: "#ba8750", emissiveIntensity: 0.12 }),
    metal: material("#403934", { metalness: 0.2, roughness: 0.88 }),
    brass: material("#b09b6e", { metalness: 0.6 }),
    earth: material("#55574b"),
    ground: material("#757361"),
    grass: material("#8c8061"),
    grassDark: material("#655f49"),
    bark: material("#464a3f"),
    fence: material("#8f8b74"),
    pavement: material("#4a504c"),
    concrete: material("#aaa594"),
  };

  const weather = weatherExterior(textures);
  weather([palette.siding, palette.sidingLight, palette.sidingDark, palette.wood, palette.fence], 1, 0);
  weather([palette.frame, palette.trim], 0.88, 0.16);
  weather([palette.foundation, palette.stone], 1, 0.06);
  weather([palette.roof, palette.roofSeams], 0.94, 0.09);
  weather([palette.metal], 0.76, 0.95);

  function batch(mat: THREE.Material) {
    if (!batches.has(mat)) batches.set(mat, { boxes: [], branches: [] });
    return batches.get(mat)!;
  }
  function box(name: string, position: Point, scale: Point, mat: THREE.Material, rotation: Point = [0, 0, 0]) {
    transform.position.set(...position);
    transform.scale.set(...scale);
    transform.rotation.set(...rotation);
    transform.updateMatrix();
    batch(mat).boxes.push(transform.matrix.clone());
    // Names stay on the batches; individual boards share a draw call.
    void name;
  }
  function branch(from: Point, to: Point, radius: number, mat = palette.bark) {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const direction = end.clone().sub(start);
    transform.position.copy(start).add(end).multiplyScalar(0.5);
    transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    transform.scale.set(radius, direction.length(), radius);
    transform.updateMatrix();
    batch(mat).branches.push(transform.matrix.clone());
  }
  function mesh(name: string, geometry: THREE.BufferGeometry, mat: THREE.Material, position: Point = [0, 0, 0]) {
    geometries.add(geometry);
    const result = new THREE.Mesh(geometry, mat);
    result.name = name;
    result.position.set(...position);
    result.castShadow = true;
    result.receiveShadow = true;
    group.add(result);
    return result;
  }

  // A small slice of the street, with a beveled edge rather than an infinite floor.
  const groundShape = new THREE.Shape();
  groundShape.moveTo(-6.5, -6.9);
  groundShape.lineTo(6.5, -6.9);
  groundShape.quadraticCurveTo(6.9, -6.9, 6.9, -6.5);
  groundShape.lineTo(6.9, 6.5);
  groundShape.quadraticCurveTo(6.9, 6.9, 6.5, 6.9);
  groundShape.lineTo(-6.5, 6.9);
  groundShape.quadraticCurveTo(-6.9, 6.9, -6.9, 6.5);
  groundShape.lineTo(-6.9, -6.5);
  groundShape.quadraticCurveTo(-6.9, -6.9, -6.5, -6.9);
  const soil = mesh("Cutaway street base", new THREE.ExtrudeGeometry(groundShape, { depth: 0.32, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.1, bevelThickness: 0.08, curveSegments: 3 }), palette.earth, [0, -0.1, 0]);
  soil.rotation.x = -Math.PI / 2;
  box("Yard", [0, 0.25, -0.4], [13.5, 0.12, 12], palette.ground);
  box("Carolina Street", [0, 0.27, 6.15], [13.5, 0.1, 1.2], palette.pavement);
  box("Sidewalk", [0, 0.33, 5.4], [13.5, 0.12, 0.65], palette.concrete);
  box("Curb", [0, 0.31, 5.78], [13.5, 0.18, 0.14], palette.stone);
  for (let x = -6; x < 7; x += 1.5) box("Sidewalk joints", [x, 0.395, 5.4], [0.018, 0.006, 0.65], palette.seams);
  box("Front path", [-0.6, 0.34, 4.78], [1.25, 0.12, 0.75], palette.concrete);

  // Main volume and enclosed porch follow the proportions in demon.webp.
  box("Foundation", [0, 0.59, -0.65], [5.48, 0.6, 5.5], palette.foundation);
  box("House", [0, 1.98, -0.65], [5.4, 2.5, 5.4], palette.siding);
  box("Porch foundation", [0, 0.58, 2.9], [4.8, 0.58, 1.8], palette.foundation);
  box("Enclosed porch", [0, 1.91, 2.9], [4.7, 2.36, 1.72], palette.siding);
  box("Porch lower wall", [0, 0.95, 3.78], [4.72, 0.44, 0.08], palette.sidingLight);

  // Staggered siding panels are instanced, including the side and rear elevations.
  const sidingMats = [palette.siding, palette.sidingLight, palette.siding, palette.sidingDark];
  for (let row = 0; row < 8; row++) {
    const y = 0.9 + row * 0.3;
    for (let col = 0; col < 6; col++) {
      const offset = row % 2 ? 0.24 : 0;
      const x = -2.25 + col * 0.9;
      const z = -2.9 + col * 0.9;
      const mat = sidingMats[(row * 3 + col) % sidingMats.length];
      box("Front siding", [x, y, 2.059], [0.88, 0.285, 0.018], mat);
      box("Rear siding", [x, y, -3.359], [0.88, 0.285, 0.018], mat);
      for (const side of [-1, 1]) {
        box("Side siding", [side * 2.709, y, z], [0.018, 0.285, 0.88], mat);
        box("Siding joints", [side * 2.724, y, z + offset], [0.007, 0.28, 0.012], palette.seams);
      }
    }
  }

  const gable = new THREE.Shape();
  gable.moveTo(-2.7, 0);
  gable.lineTo(2.7, 0);
  gable.lineTo(0, 1.62);
  gable.closePath();
  mesh("Front gable", new THREE.ShapeGeometry(gable), palette.sidingLight, [0, 3.23, 2.06]);
  const rearGable = mesh("Rear gable", new THREE.ShapeGeometry(gable), palette.siding, [0, 3.23, -3.36]);
  rearGable.rotation.y = Math.PI;
  const pitch = Math.atan2(1.78, 2.98);
  const roofLength = Math.hypot(2.98, 1.78);
  for (const side of [-1, 1]) {
    box("Pitched roof", [side * 1.49, 4.03, -0.65], [roofLength, 0.14, 5.94], palette.roof, [0, 0, -side * pitch]);
    for (let band = 0; band < 12; band++) {
      const fraction = (band + 0.5) / 12;
      box("Roof shingle seams", [side * (0.05 + fraction * 2.94), 4.96 - fraction * 1.78, -0.65], [0.017, 0.012, 5.93], palette.roofSeams, [0, 0, -side * pitch]);
    }
    for (const z of [-3.65, 2.35]) box("Gable fascia", [side * 1.49, 4.03, z], [roofLength + 0.13, 0.12, 0.12], palette.frame, [0, 0, -side * pitch]);
    box("Eaves", [side * 2.97, 3.15, -0.65], [0.13, 0.15, 6.06], palette.trim);
  }
  box("Ridge", [0, 4.95, -0.65], [0.18, 0.14, 6.04], palette.roof);
  for (let row = 0; row < 6; row++) {
    const y = 3.35 + row * 0.25;
    const width = 5.4 * (1 - (y - 3.23) / 1.62);
    box("Gable courses", [0, y, 2.071], [width, 0.014, 0.009], palette.seams);
  }
  box("Attic vent recess", [0, 4.35, 2.09], [0.34, 0.5, 0.04], palette.metal);
  for (let index = 0; index < 5; index++) box("Attic vent slats", [0, 4.15 + index * 0.09, 2.13], [0.33, 0.035, 0.05], palette.trim);

  const porchRoof = new THREE.BufferGeometry();
  const vertices = [
    -2.58, 3.11, 3.99, 2.58, 3.11, 3.99, 1.72, 3.73, 2.12, -1.72, 3.73, 2.12,
    -2.58, 3.11, 1.91, 2.58, 3.11, 1.91,
  ];
  porchRoof.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  porchRoof.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 1, 5, 2, 4, 2, 5, 4, 3, 2]);
  porchRoof.computeVertexNormals();
  mesh("Porch hip roof", porchRoof, palette.roof);
  box("Porch front gutter", [0, 3.1, 4], [5.25, 0.12, 0.12], palette.frame);
  for (const x of [-2.43, 2.43]) box("Porch corner trim", [x, 1.97, 3.82], [0.12, 2.27, 0.1], palette.frame);

  function windowPanel(x: number, y: number, z: number, width: number, height: number, angle = 0) {
    const place = (dx: number, dy: number, dz: number, scale: Point, mat: THREE.Material) => {
      box("Window", [x + dx * Math.cos(angle) + dz * Math.sin(angle), y + dy, z - dx * Math.sin(angle) + dz * Math.cos(angle)], scale, mat, [0, angle, 0]);
    };
    place(0, 0, 0, [width, height, 0.045], palette.glass);
    for (const side of [-1, 1]) {
      place(side * (width / 2 + 0.025), 0, 0.035, [0.07, height + 0.13, 0.08], palette.frame);
      place(0, side * (height / 2 + 0.025), 0.035, [width + 0.12, 0.07, 0.08], palette.frame);
      place(side * width * 0.37, 0, 0.03, [width * 0.18, height * 0.94, 0.025], palette.curtain);
    }
    place(0, -0.05, 0.065, [width, 0.045, 0.04], palette.trim);
    place(0, -height / 2 - 0.09, 0.06, [width + 0.18, 0.07, 0.16], palette.trim);
  }
  for (const x of [-1.97, -1.3, 0.38, 1.1, 1.86]) windowPanel(x, 1.97, 3.8, x < 0 ? 0.55 : 0.64, 1.63);
  for (const side of [-1, 1]) {
    windowPanel(side * 2.74, 2, -0.35, 0.84, 1.2, side * Math.PI / 2);
    windowPanel(side * 2.74, 2, -2.12, 0.84, 1.2, side * Math.PI / 2);
    windowPanel(side * 1.25, 1.95, -3.4, 0.9, 1.25, Math.PI);
    windowPanel(side * 2.4, 1.99, 2.91, 1.32, 1.59, side * Math.PI / 2);
  }
  box("Front door", [-0.59, 1.84, 3.85], [0.94, 2.08, 0.1], palette.frame);
  box("Door upper glass", [-0.59, 2.22, 3.91], [0.68, 0.96, 0.025], palette.glass);
  box("Door lower panel", [-0.59, 1.25, 3.91], [0.68, 0.75, 0.025], palette.wood);
  box("Door handle", [-0.94, 1.71, 3.95], [0.04, 0.13, 0.05], palette.brass);
  box("Mailbox", [0.2, 1.13, 3.89], [0.26, 0.34, 0.17], palette.metal);
  box("Mailbox lid", [0.2, 1.33, 3.92], [0.31, 0.07, 0.2], palette.metal);
  for (let step = 0; step < 3; step++) box("Front steps", [-0.59, 0.65 - step * 0.13, 4.05 + step * 0.29], [1.48, 0.3, 0.45], palette.stone);
  box("Porch light", [-0.59, 2.97, 3.88], [0.15, 0.2, 0.12], palette.brass);
  const porchLight = new THREE.PointLight("#f1b768", 3.2, 4, 2);
  porchLight.position.set(-0.59, 2.91, 4.02);
  group.add(porchLight);

  // Address plaque is a local canvas texture; the scene downloads no texture assets.
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#d8d1b9";
      context.fillRect(0, 0, 64, 256);
      context.fillStyle = "#292f2a";
      context.textAlign = "center";
      context.font = "bold 47px serif";
      [..."3860"].forEach((digit, index) => context.fillText(digit, 32, 53 + index * 59));
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      textures.add(texture);
      const plaqueMaterial = material("#ffffff", { map: texture });
      const plaque = mesh("3860 address plaque", new THREE.PlaneGeometry(0.13, 0.52), plaqueMaterial, [2.37, 2.3, 3.9]);
      plaque.castShadow = false;
    }
  }

  const streetSignPosition: Point = [5.15, 0, 5.45];
  box("Street sign post", [streetSignPosition[0], 1.06, streetSignPosition[2]], [0.09, 1.81, 0.09], palette.metal);
  box("Street sign bracket", [streetSignPosition[0], 2.335, streetSignPosition[2]], [0.07, 0.15, 0.07], palette.metal);
  function streetSign(name: string, label: string, y: number, rotation: number) {
    let map: THREE.CanvasTexture | undefined;
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 96;
      const context = canvas.getContext("2d");
      if (context) {
        context.fillStyle = "#285c49";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.strokeStyle = "#e7e6d3";
        context.lineWidth = 6;
        context.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
        context.fillStyle = "#ffffff";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.font = "bold 37px sans-serif";
        context.fillText(label, canvas.width / 2, canvas.height / 2);
        map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
        textures.add(map);
      }
    }
    // White preserves the lettering and green printed on the texture.
    const signMaterial = material(map ? "#ffffff" : "#285c49", map ? { map } : {});
    const sign = new THREE.Group();
    sign.name = name;
    sign.position.set(streetSignPosition[0], y, streetSignPosition[2]);
    sign.rotation.y = rotation;
    group.add(sign);
    box(name + " board", [streetSignPosition[0], y, streetSignPosition[2]],
      [1.7, 0.32, 0.036], palette.metal, [0, rotation, 0]);
    const faceGeometry = new THREE.PlaneGeometry(1.7, 0.32);
    for (const direction of [1, -1]) {
      const face = mesh(name + (direction === 1 ? " front" : " back"),
        faceGeometry, signMaterial, [0, 0, direction * 0.019]);
      face.rotation.y = direction === 1 ? 0 : Math.PI;
      face.castShadow = false;
      sign.add(face);
    }
  }
  streetSign("Carolina St street sign", "CAROLINA ST", 2.12, 0);
  streetSign("E 39th Ave street sign", "E 39TH AVE", 2.55, Math.PI / 2);

  for (const side of [-1, 1]) {
    for (let index = 0; index < 18; index++) {
      const z = -5.8 + index * 0.34;
      box("Fence pickets", [side * 5.6, 0.92, z], [0.08, 1.16 + (index % 3) * 0.04, 0.19], palette.fence, [0, 0, side * 0.025]);
    }
    for (const y of [0.65, 1.17]) box("Fence rails", [side * 5.64, y, -2.9], [0.1, 0.09, 6.2], palette.wood);
  }
  function tree(x: number, z: number, height: number, direction: number) {
    branch([x, 0.3, z], [x + 0.15, height * 0.64, z - 0.1], 0.17);
    branch([x + 0.15, height * 0.64, z - 0.1], [x - 0.2, height, z], 0.09);
    for (let index = 0; index < 5; index++) {
      const angle = index * 2.24 + direction;
      const y = height * (0.38 + index * 0.095);
      const end: Point = [x + Math.cos(angle) * 1.22, y + 1.06, z + Math.sin(angle) * 0.95];
      branch([x, y, z], end, 0.065);
      for (let fork = 0; fork < 2; fork++) branch(end, [end[0] + Math.cos(angle + fork - 0.5) * 0.65, end[1] + 0.8, end[2] + Math.sin(angle + fork - 0.5) * 0.5], 0.026);
    }
  }
  tree(4.6, 1.2, 5.5, 0.8);
  tree(-4.65, -3.6, 4.8, 2.8);
  tree(4.35, -4.1, 4.4, 1.4);

  // Deterministic tufts and fallen leaves keep the yard consistent across renders.
  for (let index = 0; index < 85; index++) {
    const x = Math.sin(index * 127.1) * 5.35;
    const z = Math.cos(index * 73.7) * 5.05;
    if (Math.abs(x) < 3.05 && z > -3.7 && z < 4.9) continue;
    const mat = index % 3 ? palette.grass : palette.grassDark;
    box("Dry grass", [x, 0.36, z], [0.025, 0.18, 0.025], mat, [0.15, index, 0.25]);
    box("Fallen leaves", [x + 0.12, 0.32, z + 0.1], [0.13, 0.015, 0.08], mat, [0, index, 0]);
  }

  for (const [mat, entries] of batches) {
    for (const kind of ["boxes", "branches"] as const) {
      const matrices = entries[kind];
      if (!matrices.length) continue;
      const instances = new THREE.InstancedMesh(kind === "boxes" ? boxGeometry : branchGeometry, mat, matrices.length);
      instances.name = `${kind}: ${mat instanceof THREE.MeshStandardMaterial ? mat.color.getHexString() : "material"}`;
      matrices.forEach((matrix, index) => instances.setMatrixAt(index, matrix));
      instances.instanceMatrix.needsUpdate = true;
      instances.castShadow = true;
      instances.receiveShadow = true;
      instances.computeBoundingSphere();
      group.add(instances);
    }
  }

  const mistMaterials: THREE.SpriteMaterial[] = [];
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      const gradient = context.createRadialGradient(64, 32, 0, 64, 32, 63);
      gradient.addColorStop(0, "rgba(209, 220, 218, 0.8)");
      gradient.addColorStop(0.5, "rgba(209, 220, 218, 0.22)");
      gradient.addColorStop(1, "rgba(209, 220, 218, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 128, 64);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      textures.add(texture);
      for (const position of [[-2.4, 0.51, 4.2], [2.8, 0.54, 3.4], [-3.4, 0.49, -3.9]] as Point[]) {
        const mist = new THREE.SpriteMaterial({ map: texture, opacity: 0.18, depthWrite: false, toneMapped: false });
        materials.add(mist);
        mistMaterials.push(mist);
        const sprite = new THREE.Sprite(mist);
        sprite.name = "Ground mist";
        sprite.position.set(...position);
        sprite.scale.set(6.4, 0.65, 1);
        group.add(sprite);
      }
    }
  }

  return {
    group,
    setNight(night: boolean) {
      palette.glass.emissiveIntensity = night ? 0.42 : 0.015;
      palette.curtain.emissiveIntensity = night ? 0.19 : 0;
      porchLight.intensity = night ? 3.2 : 0;
      mistMaterials.forEach(mist => { mist.opacity = night ? 0.18 : 0.035; });
    },
    dispose() {
      group.traverse(object => { if (object instanceof THREE.InstancedMesh) object.dispose(); });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(mat => mat.dispose());
      textures.forEach(texture => texture.dispose());
      group.clear();
    },
  };
}
