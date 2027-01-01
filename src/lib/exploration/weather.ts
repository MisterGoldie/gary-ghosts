import * as THREE from "three";

export type WeatherRelief = "natural" | "wood" | "metal" | "plaster" | "tile" | "instance";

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

export function weatherSurfaces(textures: Set<THREE.Texture>, { ceilingHeight = 0, localSpace = false, serialize = false } = {}) {
  const noise = weatherNoise();
  textures.add(noise);

  return (
    materials: (THREE.MeshStandardMaterial | THREE.MeshLambertMaterial)[],
    wear: number,
    rust: number,
    relief: WeatherRelief = "natural",
  ) => {
    const materialProfile = relief === "instance"
      ? `float weatherWood = 1.0 - step(0.49, abs(vHospitalSurface - 1.0));
         float weatherMetal = 1.0 - step(0.49, abs(vHospitalSurface - 2.0));
         float weatherPlaster = 1.0 - step(0.49, abs(vHospitalSurface - 3.0));
         float weatherTile = 1.0 - step(0.49, abs(vHospitalSurface - 4.0));`
      : `float weatherWood = ${relief === "wood" ? "1.0" : "0.0"};
         float weatherMetal = ${relief === "metal" ? "1.0" : "0.0"};
         float weatherPlaster = ${relief === "plaster" ? "1.0" : "0.0"};
         float weatherTile = ${relief === "tile" ? "1.0" : "0.0"};`;
    const plasterWeather = relief === "instance" ? `
          if (weatherPlaster > 0.5) {
            float plasterStain = 0.22 * mottling(uv * 2.8) + 0.38 * mottling(uv * 9.0)
              + 0.28 * mottling(uv * 31.0) + 0.12 * grain;
            float plasterRunoff = mottling(uv * vec2(26.0, 1.7)) * mottling(uv * vec2(8.0, 1.2));
            float plasterDamp = 1.0 - smoothstep(0.42, 1.4,
              p.y + 0.35 * (plasterStain - 0.5));
            float plasterDirt = smoothstep(0.42, 0.88,
              plasterStain + 0.16 * plasterRunoff + 0.12 * plasterDamp);
            dirt = mix(dirt, plasterDirt, 0.84);
          }` : "";
    const tileWeather = relief === "instance" ? `
          if (weatherTile > 0.5) {
            float tileStain = 0.18 * mottling(uv * 2.8) + 0.36 * mottling(uv * 9.0)
              + 0.32 * mottling(uv * 31.0) + 0.14 * grain;
            float tileScuffs = mottling(uv * vec2(36.0, 4.0)) * mottling(uv * vec2(13.0, 1.8));
            float tileDirt = smoothstep(0.50, 0.92,
              tileStain + 0.12 * tileScuffs + 0.08 * tileGrout);
            dirt = mix(dirt, tileDirt, 0.88);
          }` : "";
    const grimeProfile = relief === "instance"
      ? `float grimeStrength = mix(mix(1.0, 0.82, weatherPlaster), 0.68, weatherTile);
         vec3 grimeColor = mix(mix(vec3(0.27, 0.23, 0.16), vec3(0.52, 0.47, 0.40), weatherPlaster),
           vec3(0.51, 0.48, 0.42), weatherTile);`
      : `float grimeStrength = 1.0;
         vec3 grimeColor = vec3(0.27, 0.23, 0.16);`;
    for (const mat of materials) {
      // Three.js serializes userData but drops shader callbacks and uniforms.
      if (serialize) mat.userData.ammonsWeather = { wear, rust, relief };
      mat.customProgramCacheKey = () => "weather-" + relief;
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
          ${materialProfile}
          float horizontalFace = step(max(face.x, face.z), face.y);
          float woodAxis = mix(p.x + p.z, p.z, horizontalFace);
          float woodAcross = mix(p.y, p.x, horizontalFace);
          float woodWave = 0.5 + 0.5 * sin(woodAxis * 94.0 +
            (mottling(vec2(woodAxis * 2.7, woodAcross * 5.0)) - 0.5) * 5.0);
          float woodFibers = smoothstep(0.48, 0.88, woodWave) *
            (0.55 + 0.45 * mottling(vec2(woodAxis * 7.0, woodAcross * 13.0)));
          vec2 scratchUv = uv * vec2(180.0, 7.0);
          float metalScratches = smoothstep(0.82, 0.98, mottling(scratchUv));
          float chipField = 0.65 * mottling(uv * 8.0) + 0.35 * mottling(uv * 29.0);
          float plasterChips = smoothstep(0.82, 0.95, chipField + 0.18 * (stain - 0.5));
          vec2 tileFract = fract(p.xz * 2.0);
          vec2 tileEdge = min(tileFract, 1.0 - tileFract);
          float tileGrout = 1.0 - smoothstep(0.025, 0.075, min(tileEdge.x, tileEdge.y));
          diffuseColor.rgb *= 1.0 - woodFibers * weatherWood * weatherWear.x * 0.045;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.68,
            metalScratches * weatherMetal * weatherWear.x * 0.12);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.47, 0.42, 0.34),
            plasterChips * weatherPlaster * weatherWear.x * 0.12);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.68,
            tileGrout * weatherTile * weatherWear.x * 0.18);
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
          ${plasterWeather}
          ${tileWeather}
          ${grimeProfile}
          diffuseColor.rgb *= mix(vec3(1.0), grimeColor, dirt * weatherWear.x * grimeStrength);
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
          float weatherHeight = (grain * 0.0012 + woodFibers * weatherWood * 0.0009 +
            metalScratches * weatherMetal * 0.00055 + plasterChips * weatherPlaster * 0.0018 -
            tileGrout * weatherTile * 0.0016) * weatherWear.x;
          vec3 weatherSlope = sign(weatherDet) *
            (dFdx(weatherHeight)*weatherRx + dFdy(weatherHeight)*weatherRy);
          normal = normalize(abs(weatherDet)*normal-weatherSlope+normal*0.00000001);
        `);
      };
    }
  };
}
