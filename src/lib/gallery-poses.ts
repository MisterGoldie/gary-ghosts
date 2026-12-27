import { MathUtils } from "three";

const moves = ["step", "wave", "bow", "shuffle", "shrug", "groove", "hover", "twirl", "kick", "scare"] as const;
const resting = new Map<number, boolean>();

export type GalleryPose = {
  side: number; step: number; turn: number; reach: number; weight: number;
  bow: number; wave: number; shrug: number; shuffle: number; lean: number;
  rise: number; spin: number; kick: number; scare: number;
};

export function createGalleryPoses(tokenId: number) {
  // Reopening the same NFT keeps its disposition until the page reloads.
  if (!resting.has(tokenId)) resting.set(tokenId, Math.random() < 0.2);
  if (resting.get(tokenId)) return;

  let move = Math.floor(Math.random()*moves.length);
  let side = Math.random() < 0.5 ? -1 : 1;
  let elapsed = -1 - Math.random()*2;
  let duration = 2.7 + Math.random()*0.9;
  const ease = MathUtils.smootherstep;
  return (dt: number, zoomed: boolean): GalleryPose | undefined => {
    if (elapsed < 0 && zoomed) return;
    elapsed += dt;
    if (elapsed < 0) return;
    const pose = { side, step: 0, turn: 0, reach: 0, weight: 0,
      bow: 0, wave: 0, shrug: 0, shuffle: 0, lean: 0,
      rise: 0, spin: 0, kick: 0, scare: 0 };
    if (elapsed >= duration) {
      // Draw uniformly from all moves except the one just performed.
      move = (move + 1 + Math.floor(Math.random()*(moves.length-1))) % moves.length;
      side = Math.random() < 0.5 ? -1 : 1;
      duration = 2.7 + Math.random()*0.9;
      elapsed = -3 - Math.random()*8;
      return pose;
    }
    const t = elapsed/duration;
    const hold = ease(t,0,0.32) - ease(t,0.68,1);
    const beat = 2*Math.PI*t;
    switch (moves[move]) {
      case "step":
        pose.step = ease(t,0.06,0.26) - ease(t,0.75,0.95);
        pose.turn = ease(t,0.09,0.37) - ease(t,0.64,0.98);
        pose.reach = ease(t,0.16,0.43) - ease(t,0.6,0.86);
        pose.weight = ease(t,0,0.12) - ease(t,0.15,0.31)
          + ease(t,0.67,0.82) - ease(t,0.87,1);
        break;
      case "wave":
        pose.wave = hold*(1.45 + 0.26*Math.sin(4*beat));
        pose.turn = 0.34*hold;
        pose.lean = -0.05*hold;
        break;
      case "bow":
        pose.bow = 0.36*(ease(t,0.08,0.44) - ease(t,0.55,0.94));
        pose.weight = hold;
        break;
      case "shuffle":
        pose.shuffle = ease(t,0.08,0.3) - ease(t,0.69,0.92);
        pose.weight = hold*Math.cos(2*beat);
        pose.lean = 0.065*hold*Math.sin(2*beat);
        break;
      case "shrug":
        pose.shrug = hold*(0.86 + 0.14*Math.cos(3*beat));
        pose.lean = 0.085*hold;
        break;
      case "groove":
        pose.turn = 0.58*hold*Math.sin(2*beat);
        pose.lean = 0.095*hold*Math.cos(2*beat);
        pose.weight = hold*(0.5-0.5*Math.cos(4*beat));
        pose.shrug = 0.45*hold;
        break;
      case "hover":
        pose.rise = hold*(0.105 + 0.015*Math.cos(2*beat));
        pose.shrug = hold*(0.68 - 0.16*Math.sin(2*beat));
        pose.lean = 0.058*hold*Math.sin(beat);
        pose.turn = 0.32*hold*Math.sin(beat);
        break;
      case "twirl": {
        // Wind up, turn once in the air, then settle back on both feet.
        const air = ease(t,0.12,0.31) - ease(t,0.69,0.88);
        pose.spin = side * 2*Math.PI * ease(t,0.16,0.84);
        pose.turn = -0.38*(ease(t,0,0.14) - ease(t,0.14,0.36))
          + 0.24*(ease(t,0.64,0.84) - ease(t,0.84,1));
        pose.rise = 0.074*air;
        pose.shrug = 0.88*air;
        pose.weight = hold - air;
        break;
      }
      case "kick":
        pose.weight = hold;
        pose.lean = -0.055*hold;
        pose.kick = ease(t,0.24,0.42) - ease(t,0.52,0.74);
        pose.turn = 0.33*pose.kick;
        pose.shrug = 0.46*pose.kick;
        break;
      case "scare":
        pose.weight = ease(t,0,0.24) - ease(t,0.26,0.4);
        pose.scare = ease(t,0.26,0.39) - ease(t,0.68,0.96);
        pose.bow = -0.1*pose.weight + 0.19*pose.scare;
        pose.lean = 0.045*pose.scare*Math.sin(3*beat);
        break;
    }
    return pose;
  };
}
