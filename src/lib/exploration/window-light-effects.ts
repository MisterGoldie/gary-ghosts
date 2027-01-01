import {
  AdditiveBlending, BufferGeometry, DataTexture, DoubleSide, Float32BufferAttribute, Group,
  LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, Points, RGBAFormat, ShaderMaterial,
  UnsignedByteType, Vector3,
} from "three";

type Interior = "hospital" | "ammons";
type Vector3Tuple = [number, number, number];
type WindowSource = {
  start: Vector3Tuple;
  end: Vector3Tuple;
  beamWidth: number;
  floor: { position: Vector3Tuple; size: [number, number] };
  wall: { position: Vector3Tuple; size: [number, number]; rotationY: number };
};

const sources: Record<Interior, WindowSource[]> = {
  hospital: [
    {
      start: [8.78, 2.08, 2.65], end: [7.28, 0.28, 2.65], beamWidth: 1.65,
      floor: { position: [7.28, 0.018, 2.65], size: [2.9, 2.25] },
      wall: { position: [7.28, 1.63, 4.88], size: [2.45, 1.25], rotationY: 0 },
    },
    {
      start: [-8.78, 2.08, -2.65], end: [-7.28, 0.28, -2.65], beamWidth: 1.65,
      floor: { position: [-7.28, 0.018, -2.65], size: [2.9, 2.25] },
      wall: { position: [-7.28, 1.63, -4.88], size: [2.45, 1.25], rotationY: 0 },
    },
  ],
  ammons: [
    {
      start: [3.54, 1.66, 1.17], end: [2.05, 0.22, 1.17], beamWidth: 1.25,
      floor: { position: [2.55, 0.018, 1.17], size: [2.35, 1.45] },
      wall: { position: [-3.52, 1.46, 1.17], size: [1.75, 1.08], rotationY: Math.PI / 2 },
    },
    {
      start: [-3.54, 1.66, 1.17], end: [-2.05, 0.22, 1.17], beamWidth: 1.25,
      floor: { position: [-2.55, 0.018, 1.17], size: [2.35, 1.45] },
      wall: { position: [3.52, 1.46, 1.17], size: [1.75, 1.08], rotationY: Math.PI / 2 },
    },
  ],
};

function windowPattern() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    const edge = Math.max(0, Math.min(1, Math.min(u, v, 1 - u, 1 - v) / 0.07));
    const softEdge = edge * edge * (3 - 2 * edge);
    const mullion = Math.abs(u - 1 / 3) < 0.012 || Math.abs(u - 2 / 3) < 0.012 || Math.abs(v - 0.5) < 0.015;
    const index = (y * size + x) * 4;
    pixels[index] = pixels[index + 1] = pixels[index + 2] = 255;
    pixels[index + 3] = Math.round(softEdge * (mullion ? 22 : 220));
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat, UnsignedByteType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export function createWindowLightEffects(interior: Interior) {
  const group = new Group();
  group.name = `${interior} window light and dust`;
  const patternTexture = windowPattern();
  const patternMaterial = new MeshBasicMaterial({
    map: patternTexture, color: "#fff1d2", transparent: true, opacity: 0.15,
    depthWrite: false, side: DoubleSide, blending: AdditiveBlending, toneMapped: false,
  });
  const beamMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, toneMapped: false,
    uniforms: { time: { value: 0 }, strength: { value: 0.075 }, tint: { value: new Vector3(1, 0.94, 0.78) } },
    vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform float time;
      uniform float strength;
      uniform vec3 tint;
      varying vec2 vUv;
      void main() {
        float side = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
        float ends = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.76, 1.0, vUv.y));
        float haze = 0.82 + 0.18 * sin(vUv.x * 17.0 + vUv.y * 8.0 + time * 0.12);
        gl_FragColor = vec4(tint, side * ends * haze * strength);
      }`,
  });
  const floorGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const wallGeometry = new PlaneGeometry(1, 1);
  const beamGeometry = new PlaneGeometry(1, 1, 1, 8);

  for (const source of sources[interior]) {
    const floor = new Mesh(floorGeometry, patternMaterial);
    floor.name = "Soft window light on floor";
    floor.position.set(...source.floor.position);
    floor.scale.set(source.floor.size[0], 1, source.floor.size[1]);
    group.add(floor);

    const wall = new Mesh(wallGeometry, patternMaterial);
    wall.name = "Soft window light on wall";
    wall.position.set(...source.wall.position);
    wall.rotation.y = source.wall.rotationY;
    wall.scale.set(source.wall.size[0], source.wall.size[1], 1);
    group.add(wall);

    const dx = source.start[0] - source.end[0];
    const dy = source.start[1] - source.end[1];
    const length = Math.hypot(dx, dy);
    const beam = new Mesh(beamGeometry, beamMaterial);
    beam.name = "Restrained window dust beam";
    beam.position.set(
      (source.start[0] + source.end[0]) / 2,
      (source.start[1] + source.end[1]) / 2,
      (source.start[2] + source.end[2]) / 2,
    );
    beam.rotation.z = Math.atan2(-dx, dy);
    beam.scale.set(source.beamWidth, length, 1);
    group.add(beam);
  }

  const positions: number[] = [];
  let seed = interior === "hospital" ? 821 : 1701;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (const source of sources[interior]) {
    const dx = source.end[0] - source.start[0];
    const dy = source.end[1] - source.start[1];
    const length = Math.hypot(dx, dy);
    const normalX = -dy / length, normalY = dx / length;
    for (let i = 0; i < 28; i++) {
      const t = random();
      const spread = (random() - 0.5) * source.beamWidth * 0.7;
      positions.push(
        source.start[0] + dx * t + normalX * spread,
        source.start[1] + dy * t + normalY * spread,
        source.start[2] + (random() - 0.5) * source.beamWidth * 0.45,
      );
    }
  }
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const dustMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    uniforms: { time: { value: 0 }, tint: { value: new Vector3(1, 0.95, 0.8) } },
    vertexShader: `uniform float time;
      varying float fade;
      void main() {
        vec3 p = position;
        p.x += 0.045 * sin(time * 0.3 + p.y * 8.0);
        p.y += 0.035 * sin(time * 0.23 + p.z * 3.0);
        vec4 viewPosition = modelViewMatrix * vec4(p, 1.0);
        fade = 1.0 - smoothstep(2.0, 8.0, length(viewPosition.xyz));
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = clamp(8.0 / max(1.0, -viewPosition.z), 1.0, 2.8);
      }`,
    fragmentShader: `uniform vec3 tint;
      varying float fade;
      void main() {
        float dotFade = 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(tint, dotFade * fade * 0.2);
      }`,
  });
  const dust = new Points(dustGeometry, dustMaterial);
  dust.name = "Dust motes in selected window light";
  group.add(dust);

  const tint = new Vector3();
  let currentNight: boolean | undefined;
  return {
    group,
    update(night: boolean, active: boolean, reduced: boolean, delta: number) {
      group.visible = active && !reduced;
      if (!group.visible) return;
      if (currentNight !== night) {
        tint.set(night ? 0.58 : 1, night ? 0.74 : 0.94, night ? 1 : 0.78);
        patternMaterial.color.setRGB(tint.x, tint.y, tint.z);
        patternMaterial.opacity = night ? 0.075 : 0.15;
        beamMaterial.uniforms.tint.value.copy(tint);
        beamMaterial.uniforms.strength.value = night ? 0.035 : 0.075;
        dustMaterial.uniforms.tint.value.copy(tint);
        currentNight = night;
      }
      beamMaterial.uniforms.time.value += Math.min(delta, 0.07);
      dustMaterial.uniforms.time.value += Math.min(delta, 0.07);
    },
    dispose() {
      floorGeometry.dispose();
      wallGeometry.dispose();
      beamGeometry.dispose();
      dustGeometry.dispose();
      patternTexture.dispose();
      patternMaterial.dispose();
      beamMaterial.dispose();
      dustMaterial.dispose();
    },
  };
}
