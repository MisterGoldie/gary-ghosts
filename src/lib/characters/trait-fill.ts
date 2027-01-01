import { Material, Mesh, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial, type Object3D } from "three";
import { hospitalShadowShader } from "../exploration/ceiling-shadows";

// A broad camera-side bounce for tour avatars. Keep the scene lighting and
// specular response, lifting only dark areas of lit character materials.
export function addTraitFill(group: Object3D) {
  const seen = new Set<Material>();
  group.traverse(object => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (seen.has(material) || material.userData.traitFill) continue;
      seen.add(material);
      if (!(material instanceof MeshPhongMaterial || material instanceof MeshLambertMaterial ||
          material instanceof MeshStandardMaterial)) continue;
      material.userData.traitFill = true;
      const compile = material.onBeforeCompile.bind(material);
      const cache = material.customProgramCacheKey();
      material.onBeforeCompile = (shader,renderer) => {
        compile(shader,renderer);
        shader.fragmentShader = hospitalShadowShader(shader.fragmentShader, false);
        shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
          float traitShade = 1.0 - smoothstep(0.08, 0.55,
            dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)));
          float traitFacing = max(0.0, dot(normal, normalize(vec3(-0.35, 0.5, 1.0))));
          outgoingLight += diffuseColor.rgb * traitShade * (0.055 + 0.19 * traitFacing);
          #include <opaque_fragment>
        `);
      };
      material.customProgramCacheKey = () => cache + "-trait-fill-v1";
      material.needsUpdate = true;
    }
  });
}
