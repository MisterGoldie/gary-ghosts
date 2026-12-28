import * as THREE from "three";
import { weatherNoise } from "./exploration/weather";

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
