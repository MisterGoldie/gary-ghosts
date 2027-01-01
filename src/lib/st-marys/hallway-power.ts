import { MathUtils } from "three";
import { corridorFixtures } from "./layout";

// Stagger failing ballasts so the route never goes completely dark.
export function createHallwayPower(random = Math.random) {
  const power = corridorFixtures.map(() => 1);
  const candidates = corridorFixtures.map((_,i) => i).filter(i => !corridorFixtures[i].dim);
  const pick = () => candidates.splice(Math.floor(random()*candidates.length),1)[0];
  const faulty = [corridorFixtures.findIndex(f => f.dim),pick(),pick()];
  let index = -1, time = -3-random()*5, speed = 1, outage = 0;
  return {
    power,
    update(dt: number, reduced: boolean) {
      if (reduced) {
        power.fill(1);
        index = -1;
        time = -5;
        return;
      }
      time += Math.min(dt,.07)*speed;
      if (time < 0) return;
      if (index < 0) {
        index = faulty[Math.floor(random()*faulty.length)];
        speed = .8+random()*.35;
        outage = random()<.18 ? 6+random()*8 : 0;
      }
      const ease = MathUtils.smootherstep;
      // Two uneven dips, then either recover or stay dark before warming up.
      power[index] = 1-.75*ease(time,0,.16)+.69*ease(time,.2,.38)
        -.94*ease(time,.55,.74)+ease(time,.82+outage,1.26+outage);
      if (time>=1.26+outage) {
        power[index]=1;
        index=-1;
        speed=1;
        time=-7-random()*13;
      }
    },
  };
}
