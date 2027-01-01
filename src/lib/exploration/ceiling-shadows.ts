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

// Give the strongest working fixture one reusable shadow map. Changing
// fixtures keeps both the number of shadow samplers and the light count fixed.
export function trackCeilingShadows(fixtures: Object3D) {
  const lamps: SpotLight[] = [];
  fixtures.traverse(light => {
    if (light instanceof SpotLight && light.name === "Hospital downlight") lamps.push(light);
  });
  const source = new Vector3();
  let current: SpotLight | undefined;
  return {
    update(player: Object3D) {
      let best = current ?? lamps[0];
      let strongest = 0;
      for (const lamp of lamps) {
        if (lamp.intensity <= 0) continue;
        lamp.getWorldPosition(source).sub(player.position);
        source.y -= 1.18; // face height above the player's feet
        const distance = source.length();
        if (source.y <= 0 || distance >= lamp.distance) continue;
        const cone = Math.cos(lamp.angle);
        const incidence = source.y / distance;
        if (incidence <= cone) continue;
        const inner = Math.cos(lamp.angle * (1 - lamp.penumbra));
        const t = Math.min(1, (incidence - cone) / (inner - cone));
        const power = lamp.intensity * t*t*(3-2*t) / Math.pow(distance,lamp.decay);
        // Avoid swapping back and forth on the seam between two pools.
        const score = power * (lamp === current ? 1.12 : 1);
        if (score > strongest) { strongest = score; best = lamp; }
      }
      if (!best || best === current) return;
      if (current) {
        current.castShadow = false;
        const spare = best.shadow;
        best.shadow = current.shadow;
        current.shadow = spare;
      }
      current = best;
      current.castShadow = true;
      const shadow = current.shadow;
      shadow.camera.layers.set(characterLayer);
      shadow.camera.near = 0.12;
      shadow.mapSize.set(512,512);
      shadow.normalBias = 0.003;
      shadow.bias = -0.00008;
      shadow.autoUpdate = shadow.needsUpdate = true;
    },
    dispose() {
      if (!current) return;
      current.castShadow = false;
      current.shadow.dispose();
      current.shadow.map = null;
      current = undefined;
    },
  };
}
