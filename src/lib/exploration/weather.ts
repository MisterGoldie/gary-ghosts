import * as THREE from "three";

// One repeatable noise field keeps rain streaks continuous across instanced boards.
export function weatherNoise() {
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

export function weatherSurfaces(textures: Set<THREE.Texture>, { ceilingHeight = 0, localSpace = false } = {}) {
  const noise = weatherNoise();
  textures.add(noise);

  return (materials: (THREE.MeshStandardMaterial | THREE.MeshLambertMaterial)[], wear: number, rust: number) => {
    for (const mat of materials) {
      mat.onBeforeCompile = shader => {
        shader.uniforms.weatherCeiling = { value: ceilingHeight };
        shader.uniforms.weatherLocalSpace = { value: localSpace };
        shader.uniforms.weatherNoise = { value: noise };
        shader.uniforms.weatherWear = { value: new THREE.Vector2(wear, rust) };
        shader.vertexShader = "uniform bool weatherLocalSpace; varying vec3 weatherPos;\n" + shader.vertexShader.replace(
          "#include <project_vertex>", `#include <project_vertex>
          vec4 weatherLocal = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            weatherLocal = instanceMatrix * weatherLocal;
          #endif
          weatherPos = weatherLocalSpace ? weatherLocal.xyz : (modelMatrix * weatherLocal).xyz;`);
        shader.fragmentShader = `
          varying vec3 weatherPos;
          uniform float weatherCeiling;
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
          if (weatherCeiling > 0.0) {
            // Moisture collects along skirting and leaks down from the ceiling.
            float level = p.y < -0.2 ? p.y + 2.72 : p.y;
            float edge = min(level, weatherCeiling - level);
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
        `).replace("#include <normal_fragment_maps>", `
          #include <normal_fragment_maps>
          // Small relief follows the existing grain without extra textures.
          vec3 weatherDx = dFdx(-vViewPosition);
          vec3 weatherDy = dFdy(-vViewPosition);
          vec3 weatherRx = cross(weatherDy, normal);
          vec3 weatherRy = cross(normal, weatherDx);
          float weatherDet = dot(weatherDx, weatherRx);
          float weatherHeight = grain * 0.0012 * weatherWear.x;
          vec3 weatherSlope = sign(weatherDet) *
            (dFdx(weatherHeight)*weatherRx + dFdy(weatherHeight)*weatherRy);
          normal = normalize(abs(weatherDet)*normal-weatherSlope+normal*0.00000001);
        `);
      };
    }
  };
}
