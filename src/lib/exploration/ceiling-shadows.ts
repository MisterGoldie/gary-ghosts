import { SpotLight, Vector3, type Object3D } from "three";

// Keep the avatar visible on the regular camera layer too. Hospital shadow
// cameras only need the character, not five floors of instanced architecture.
export const characterLayer = 2;

export function setHouseShadows(group: Object3D, thirdPerson: boolean) {
  for (const lamp of group.children) {
    if (!(lamp instanceof SpotLight)) continue;
    lamp.shadow.normalBias = 0.003;
    lamp.shadow.bias = -0.00008;
    lamp.shadow.autoUpdate = thirdPerson;
    // Clear the last player silhouette when going back to a cached room.
    lamp.shadow.needsUpdate = true;
  }
}

// Only the stationary architecture belongs in the cached key-light map.
export const buildingLayer = 3;

// The only hospital spotlight with a shadow map is a zero-intensity projector.
// Apply its visibility to the combined direct light, so crossing between two
// bright beams doesn't wash away the silhouette. Keep a softer occlusion
// on the tile when a fixture goes out, leaving the character's fill intact.
export function hospitalShadowShader(fragment: string, floor: boolean) {
  return fragment.replace("#include <lights_fragment_end>", `
    #include <lights_fragment_end>
    #if defined(USE_SHADOWMAP) && NUM_SPOT_LIGHT_SHADOWS > 0
      vec4 projection = vSpotLightCoord[0];
      if (receiveShadow && projection.w > 0.0 && projection.z <= projection.w ${floor ? "&& weatherTile > 0.5" : ""}) {
        SpotLightShadow caster = spotLightShadows[0];
        float visibility = getShadow(spotShadowMap[0], caster.shadowMapSize,
          ${floor ? "0.55" : "0.82"}, caster.shadowBias, caster.shadowRadius, projection);
        reflectedLight.directDiffuse *= visibility;
        reflectedLight.directSpecular *= visibility;
        ${floor ? "reflectedLight.indirectDiffuse *= mix(1.0, visibility, 0.55);" : ""}
      }
    #endif
  `);
}

export function trackCeilingShadows(fixtures: Object3D, mobile = false) {
  const lamps: SpotLight[] = [];
  fixtures.traverse(light => {
    if (light instanceof SpotLight && light.name === "Hospital downlight") lamps.push(light);
  });
  const projector = new SpotLight(0xffffff, 0, 4.6, 0.68, 0.5);
  projector.name = "Hospital character shadow";
  projector.castShadow = true;
  const shadow = projector.shadow;
  shadow.camera.layers.set(characterLayer);
  shadow.camera.near = 0.24;
  const size = mobile ? 256 : 512;
  shadow.mapSize.set(size, size);
  shadow.normalBias = mobile ? 0.005 : 0.003;
  shadow.bias = -0.00008;
  const source = new Vector3();
  const offset = new Vector3();
  const previous = new Vector3(Infinity, Infinity, Infinity);
  return {
    projector,
    update(player: Object3D, dt: number) {
      const feet = player.position;
      const snap = previous.distanceToSquared(feet) > 1;
      previous.copy(feet);
      // Blend illumination at waist height. The wider footprint here overlaps
      // even when neither neighbouring fixture reaches the top of the hat.
      let total = 0, x = 0, z = 0;
      for (const lamp of lamps) {
        if (lamp.intensity <= 0) continue;
        lamp.getWorldPosition(source).sub(feet);
        source.y -= 0.8;
        const distance = source.length();
        if (source.y <= 0 || distance >= lamp.distance) continue;
        const cone = Math.cos(lamp.angle);
        const incidence = source.y / distance;
        if (incidence <= cone) continue;
        const inner = Math.cos(lamp.angle * (1 - lamp.penumbra));
        const t = Math.min(1, (incidence - cone) / (inner - cone));
        const weight = lamp.intensity * t*t*(3-2*t) / Math.pow(distance, lamp.decay);
        total += weight;
        x += weight * source.x;
        z += weight * source.z;
      }
      // A little side fill keeps the silhouette readable directly below a
      // tube. Limit the throw when a distant lamp is the only one still lit.
      source.set(x, 0, z).multiplyScalar(0.64 / (total + 0.25)).clampLength(0, 0.95);
      source.x += 0.48;
      source.y = 3.2;
      offset.lerp(source, snap ? 1 : 1 - Math.exp(-10 * dt));
      projector.position.copy(feet).add(offset);
      projector.target.position.copy(feet);
      projector.target.position.y += 0.78;
      projector.target.updateMatrixWorld();
    },
    dispose() {
      projector.removeFromParent();
      projector.dispose();
    },
  };
}
