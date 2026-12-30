import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import type { Object3D } from "three";
import { createFollowCamera } from "@/lib/exploration/follow";
import type { createPlayerGhost } from "@/lib/characters/player";
import { createWardrobe } from "@/lib/characters/wardrobe";

export function usePlayer(model: Object3D | null, thirdPerson: boolean, avatarId?: number,
  avatarOptions?: readonly { tokenId: number }[]) {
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
      if (avatar) scene.add(avatar.group);
      invalidate();
    }, invalidate, Math.min(4, gl.capabilities.getMaxAnisotropy()));
    wardrobe.current = session;
    return () => {
      session.dispose();
      wardrobe.current = null;
      follow.current = null;
    };
  }, [model, thirdPerson, scene, gl, invalidate]);

  useLayoutEffect(() => {
    wardrobe.current?.select(avatarId, avatarOptions ?? []);
  }, [model, thirdPerson, scene, gl, invalidate, avatarId, avatarOptions]);

  return { player, follow };
}
