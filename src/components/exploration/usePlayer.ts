import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import { Mesh, MeshPhongMaterial, MeshLambertMaterial, MeshStandardMaterial, type Object3D } from "three";
import { createFollowCamera } from "@/lib/exploration/follow";
import type { createPlayerGhost } from "@/lib/characters/player";
import { createWardrobe } from "@/lib/characters/wardrobe";
import { addTraitFill } from "@/lib/characters/trait-fill";

export function usePlayer(model: Object3D | null, thirdPerson: boolean, avatarId?: number,
  avatarOptions?: readonly { tokenId: number }[], traitFill = false) {
  const { scene, gl, invalidate } = useThree();
  const player = useRef<ReturnType<typeof createPlayerGhost> | null>(null);
  const follow = useRef<ReturnType<typeof createFollowCamera> | null>(null);
  const wardrobe = useRef<ReturnType<typeof createWardrobe> | null>(null);

  // Keep camera clearance and player orientation through wardrobe changes.
  useLayoutEffect(() => {
    if (!model || !thirdPerson) return;
    follow.current = createFollowCamera(model);
    const session = createWardrobe(avatar => {
      player.current?.group.removeFromParent();
      player.current = avatar;
      // A sibling of the room so the player's sheet cannot block clue raycasts.
      if (avatar) {
        avatar.group.traverse(object => {
          if (!(object instanceof Mesh)) return;
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          const solid = materials.every(material =>
            (material instanceof MeshPhongMaterial || material instanceof MeshLambertMaterial || material instanceof MeshStandardMaterial) &&
            (!material.transparent || material.alphaTest > 0));
          object.castShadow = solid;
          object.receiveShadow = solid && !materials.includes(avatar.sheet.material);
        });
        if (traitFill) addTraitFill(avatar.group);
        scene.add(avatar.group);
      }
      invalidate();
    }, invalidate, Math.min(4, gl.capabilities.getMaxAnisotropy()));
    wardrobe.current = session;
    return () => {
      session.dispose();
      wardrobe.current = null;
      follow.current = null;
    };
  }, [model, thirdPerson, scene, gl, invalidate, traitFill]);

  useLayoutEffect(() => {
    wardrobe.current?.select(avatarId, avatarOptions ?? []);
  }, [model, thirdPerson, scene, gl, invalidate, avatarId, avatarOptions, traitFill]);

  return { player, follow };
}
