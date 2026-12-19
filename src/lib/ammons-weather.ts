import * as THREE from "three";

// One repeatable noise field keeps rain streaks continuous across instanced boards.
function weatherNoise() {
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
  return noise;
}

// Capture the fitted shoe's coordinates once, before the porch pair and viewer
// rotate independently. The same scuffs then stay on the same parts of both.
export function weatherShoe(shoe: THREE.Object3D) {
  const noise = weatherNoise();
  shoe.updateMatrixWorld(true);
  shoe.traverse(mesh => {
    if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
    const material = mesh.material;
    const fitted = mesh.matrixWorld.clone();
    material.onBeforeCompile = shader => {
      shader.uniforms.shoeFit = { value: fitted };
      shader.uniforms.wearMap = { value: noise };
      shader.vertexShader = "uniform mat4 shoeFit; varying vec3 shoePoint;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", `#include <begin_vertex>
          shoePoint = (shoeFit * vec4(position, 1.0)).xyz;`);
      shader.fragmentShader = `
        varying vec3 shoePoint;
        uniform sampler2D wearMap;
        float wearSample(vec2 p) { return texture2D(wearMap, p / 256.0).r; }
      ` + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        vec3 p = shoePoint;
        vec2 uv = vec2(p.z + 0.31 * p.x, p.y + 0.67 * p.x);
        float grain = wearSample(uv * 970.0);
        float dust = 0.48 * wearSample(uv * 68.0) + 0.32 * wearSample(uv * 260.0) + 0.2 * grain;
        float low = 1.0 - smoothstep(0.015, 0.081, p.y);
        float ends = smoothstep(0.108, 0.164, abs(p.z));
        float rub = wearSample(vec2(uv.x * 105.0, (uv.y + uv.x * 0.22) * 720.0));
        float marks = smoothstep(0.67, 0.89, rub * 0.65 + dust * 0.35);
        vec3 ink = diffuseColor.rgb;
        float neutral = 1.0 - smoothstep(0.04, 0.23, max(max(ink.r, ink.g), ink.b) - min(min(ink.r, ink.g), ink.b));
        float grime = (0.12 + low * 0.55 + ends * 0.23) * smoothstep(0.24, 0.85, dust);
        float faded = (0.003 + dust * dust * 0.038 + marks * 0.046) * (1.0 + low);
        vec3 worn = ink * vec3(0.91, 0.86, 0.76) * (1.0 - grime - marks * 0.26);
        worn += vec3(1.0, 0.91, 0.79) * faded * (1.0 - ink.r);
        diffuseColor.rgb = mix(ink, worn, neutral);
      `);
    };
  });
  return noise;
}

export function weatherSurfaces(textures: Set<THREE.Texture>, inside = false) {
  const noise = weatherNoise();
  textures.add(noise);

  return (materials: (THREE.MeshStandardMaterial | THREE.MeshLambertMaterial)[], wear: number, rust: number) => {
    for (const mat of materials) {
      mat.onBeforeCompile = shader => {
        shader.uniforms.indoors = { value: inside };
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
          uniform bool indoors;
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
          if (indoors) {
            // Moisture collects along skirting and leaks down from the ceiling.
            float level = p.y < -0.2 ? p.y + 2.72 : p.y;
            float edge = min(level, 2.86 - level);
            float water = 1.0 - smoothstep(0.03, 0.58, edge + (stain - 0.5) * 0.8);
            float horizontal = step(max(face.x, face.z), face.y);
            float streaks = mix(runoff, 0.18, horizontal);
            float deposits = mix(water, 0.12, horizontal);
            float age = stain + 0.24 * streaks + 0.19 * deposits;
            dirt = smoothstep(0.38, 0.84, age);
            // Irregular tide marks and flecks of worn finish.
            float ring = 1.0 - smoothstep(0.0, 0.04, abs(age - 0.72));
            dirt = min(1.0, dirt + 0.16 * ring);
            float flecks = smoothstep(0.89, 1.05, grain + 0.36 * stain);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.34, 0.21), flecks * weatherWear.x * 0.28);
          }
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.27, 0.23, 0.16), dirt * weatherWear.x);
          float oxide = smoothstep(0.49, 0.68, stain + 0.29 * runoff + 0.12 * (grain - 0.5));
          vec3 corrosion = mix(vec3(0.085, 0.023, 0.008), vec3(0.48, 0.138, 0.032), grain);
          diffuseColor.rgb = mix(diffuseColor.rgb, corrosion, oxide * weatherWear.y);
        `);
      };
    }
  };
}
