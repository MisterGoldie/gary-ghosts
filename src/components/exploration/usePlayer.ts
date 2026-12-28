import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import { SRGBColorSpace, TextureLoader, type Object3D, type Texture } from "three";
import { createFollowCamera } from "@/lib/exploration/follow";
import { createPlayerGhost, createPlayerMotion } from "@/lib/characters/player";

export function usePlayer(model: Object3D | null, thirdPerson: boolean, avatarId?: number) {
  const { scene, gl, invalidate } = useThree();
  const player = useRef<ReturnType<typeof createPlayerGhost> | null>(null);
  const follow = useRef<ReturnType<typeof createFollowCamera> | null>(null);
  const playerMotion = useRef<ReturnType<typeof createPlayerMotion> | null>(null);

  // Keep camera clearance and player orientation through wardrobe changes.
  useLayoutEffect(() => {
    if (!model || !thirdPerson) return;
    follow.current = createFollowCamera(model);
    playerMotion.current = createPlayerMotion();
    return () => {
      follow.current = null;
      playerMotion.current = null;
    };
  }, [model, thirdPerson]);

  useLayoutEffect(() => {
    invalidate();
    if (!model || !thirdPerson || !playerMotion.current) return;
    const avatar = createPlayerGhost(avatarId, playerMotion.current, { floorShadow: false });
    player.current = avatar;
    const loader = new TextureLoader();
    function loadLayer(url: string | undefined, apply: (texture: Texture) => void) {
      if (!url) return;
      return loader.load(url, texture => {
        if (player.current !== avatar) return;
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
        apply(texture);
        invalidate();
      });
    }
    const { eyeUrl, eyeArt, mouthUrl, mouthArt } = avatar.sheet;
    const artwork = [
      loadLayer(eyeUrl, texture => { eyeArt.value = texture; }),
      loadLayer(mouthUrl, texture => { mouthArt.value = texture; }),
      ...avatar.layers.map(({ url, material }) => loadLayer(url, texture => {
        material.map = texture;
        if (material === avatar.sheet.material && avatar.glitchMaterial) {
          avatar.glitchMaterial.map = texture;
          avatar.glitchMaterial.visible = true;
        }
        material.visible = true;
        material.needsUpdate = true;
      })),
    ];
    // A sibling of the room so the player's sheet cannot block clue raycasts.
    scene.add(avatar.group);
    return () => {
      avatar.group.removeFromParent();
      artwork.forEach(texture => texture?.dispose());
      avatar.dispose();
      player.current = null;
    };
  }, [model, thirdPerson, avatarId, scene, gl, invalidate]);

  return { player, follow };
}
