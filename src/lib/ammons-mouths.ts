import { MathUtils, Vector2 } from "three";

// Displace the drawing in source pixels. Each gesture has a center, a region
// that fades to zero at its edges, a duration, and its own sampling motion.
type Gesture = [number, number, number, number, number, string];
const mouths: Record<string, Gesture> = {
  Cheezy: [222,150,142,96,1.65, `
    p.x -= strength * q.x * 14.0;
    p.y += strength * (10.0*q.x + 7.0*q.x*q.x);
  `],
  Happy: [220,233,195,161,1.55, `
    float laugh = strength * (0.65 - 0.35*cos(phase*18.85));
    p.y -= laugh * (14.0 + 25.0*q.y - 32.0*q.x*q.x);
    p.x -= laugh * 9.0*q.x;
  `],
  "Kinda Happy": [220,185,185,110,1.85, `
    p.y += strength * (16.0*smoothstep(-0.35,0.65,q.x) + 4.0*sin(7.0*q.x-phase*6.28));
  `],
  "Red Tape": [221,216,137,92,1.35, `
    float bulge = strength * (0.70 - 0.30*cos(phase*12.57));
    p.xy -= bulge * (q * vec2(14.0,18.0) + vec2(3.0*sin(phase*6.28),3.0));
  `],
  Sad: [220,221,172,132,2.25, `
    p.y += strength * (9.0 - 27.0*q.x*q.x + 3.2*sin(phase*37.7)*smoothstep(-0.2,0.3,q.y));
  `],
  Smiley: [213,151,155,90,1.45, `
    p.y += strength * (15.0*q.x*q.x + 10.0*q.y);
    p.x -= strength * 18.0*q.x;
  `],
  Stressed: [234,153,155,95,1.18, `
    p.y += strength * (6.0*sin(phase*37.7+q.x*8.0) + 3.0*sin(phase*56.5));
    p.x += strength * (4.0*sin(phase*25.13) + 8.0*q.x);
  `],
};

// These mouths are part of the 384 x 416 eye crop. Keep the upper edge of
// each region below the eyelids, even when a blink and a gesture coincide.
const combined: Record<string, Gesture> = {
  Basic: [182,260,96,63,1.7, `
    p.xy -= strength * vec2(9.0*q.x,14.0*q.y+3.0);
  `],
  Gross: [188,331,189,98,2.1, `
    p.y += strength * (9.0*sin(q.x*5.0-phase*6.28) + 4.0);
  `],
  Wavy: [190,290,148,72,1.65, `
    p.y += strength * 8.0*sin(q.x*6.28-phase*12.57);
  `],
  Triangle: [191,298,166,87,1.8, `
    p.y += strength * (14.0*q.x*q.x - 4.0);
    p.x -= strength * 9.0*q.x;
  `],
};

export function createMouthGesture(mouth?: string, eyes?: string) {
  const spec = mouth ? mouths[mouth] : combined[eyes ?? ""];
  if (!spec) return;
  const [x,y,w,h,duration,move] = spec;
  const size = mouth ? "vec2(448.0,592.0)" : "vec2(384.0,416.0)";
  const uniform = { value: new Vector2() };
  let elapsed = -0.6 - Math.random()*2.5;
  return {
    uniform,
    shader: `
      uniform vec2 mouthGesture;
      vec2 expressMouth(vec2 uv) {
        vec2 p = uv * ${size};
        vec2 q = (p - vec2(${x}.0,${y}.0)) / vec2(${w}.0,${h}.0);
        float phase = mouthGesture.y;
        float strength = mouthGesture.x * (1.0-smoothstep(0.56,1.0,max(abs(q.x),abs(q.y))));
        ${move}
        return p / ${size};
      }
    `,
    update(dt: number, reduced: boolean) {
      if (reduced) {
        uniform.value.set(0,0);
        elapsed = -1;
        return;
      }
      elapsed += MathUtils.clamp(dt,0,0.1);
      if (elapsed >= duration) elapsed = -2.5 - Math.random()*5;
      const t = Math.max(0,elapsed/duration);
      uniform.value.set(MathUtils.smoothstep(t,0,0.26)*(1-MathUtils.smoothstep(t,0.54,1)),t);
    },
  };
}
