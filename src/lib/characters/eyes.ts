// Centers and radii in the original 384 × 416 eye layer. Some layers also
// contain a mouth, so keep every lid inside its own patch of the drawing.
type Eye = [number, number, number, number];
const openings: Record<string, Eye[]> = {
  Basic: [[112,149,59,52],[248,148,60,53]],
  Dots: [[133,152,12,11],[230,140,12,11]],
  Weird: [[122,161,46,51],[273,155,47,52]],
  Wavy: [[121,168,44,50],[244,163,49,53]],
  Triangle: [[125,144,47,32],[248,154,51,39]],
  Cyclops: [[190,161,78,63]],
  "Burglar Eyes": [[115,166,40,25],[257,166,37,17]],
  Googly: [[138,149,22,17],[221,191,25,21]],
  Gross: [[138,154,16,16],[222,197,16,15]],
  "Hot Glow": [[119,165,80,89],[269,161,74,88]],
  "Shell Shocked": [[117,181,39,39],[250,169,45,45]],
  Multiple: [[220,96,19,16],[148,141,34,28],[235,176,46,42],
    [143,244,49,39],[286,235,16,13],[242,267,30,21],[195,312,20,17]],
};

// Center, horizontal/vertical reach and travel in artwork pixels. Keep
// pupils inside their sockets and leave the surrounding ink stationary.
type Gaze = [...Eye, number];
const pupils: Record<string, Gaze[]> = {
  "Burglar Eyes": [[109,167,33,21,8],[252,158,31,18,6]],
  Cyclops: [[193,153,51,43,12]],
  Googly: [[138,151,19,16,4],[219,198,21,18,4]],
  Gross: [[137,154,34,33,7],[222,197,34,32,7]],
  "Hot Glow": [[119,165,48,50,9],[269,161,48,50,9]],
  "Shell Shocked": [[123,180,37,34,7],[246,170,43,42,8]],
  Multiple: openings.Multiple.map(([x,y,w,h]) => [x,y,w,h,w*.18]),
};
const travel: Record<string, number> = {
  Basic: 13, Dots: 17, Weird: 14, Triangle: 12, Wavy: 11, Button: 8, Spiral: 10,
};

export function createEyeMotion(style = "") {
  const eyes = openings[style] ?? [];
  const blink = { value: new Float32Array(7) };
  const rotation = { value: 0 };
  const glance = { value: 0 };
  const delay = () => 3 + Math.random() * 5;
  const timers = Array.from({ length: style === "Multiple" ? eyes.length : Number(eyes.length > 0) },
    () => ({ start: delay(), twice: Math.random() < 0.15 }));
  let elapsed = 0;
  const tracks = pupils[style] ?? [];
  const shift = travel[style] ?? 0;
  const falloff = style === "Basic" ? " * (1.0-smoothstep(173.0,199.0,eyePixel.y))"
    : style === "Triangle" || style === "Wavy" ? " * (1.0-smoothstep(216.0,239.0,eyePixel.y))" : "";
  let glanceAt = 1 + Math.random()*2;
  let hold = .55 + Math.random()*.8;
  let direction = Math.random() < .5 ? -1 : 1;
  let spinSpeed = 0.65, targetSpeed = 0.65, changeSpeedAt = 0;
  function update(dt: number, reduced: boolean) {
    if (reduced) {
      blink.value.fill(0);
      rotation.value = glance.value = 0;
      return;
    }
    const step = Math.min(dt, 0.1);
    elapsed += step;
    if (style === "Spiral") {
      if (elapsed >= changeSpeedAt) {
        targetSpeed = 0.4 + Math.random() * 1.8;
        changeSpeedAt = elapsed + 1.5 + Math.random() * 3;
      }
      spinSpeed += (targetSpeed - spinSpeed) * (1 - Math.exp(-3 * step));
      rotation.value = (rotation.value + spinSpeed * step) % (2 * Math.PI);
    }
    if (tracks.length || shift) {
      const t = elapsed - glanceAt;
      const amount = Math.max(0, Math.min(1, t / .14, (hold - t) / .22));
      glance.value = direction * amount * amount * (3 - 2 * amount);
      if (t > hold) {
        glanceAt = elapsed + 1.6 + Math.random()*3;
        hold = .65 + Math.random()*.85;
        direction *= -1;
      }
    }
    timers.forEach((timer, i) => {
      const age = elapsed - timer.start;
      const t = timer.twice && age >= 0.32 ? age - 0.32 : age;
      const closure = Math.max(0, Math.min(1, t / 0.075, (0.23 - t) / 0.12));
      blink.value[i] = closure * closure * (3 - 2 * closure);
      if (age > (timer.twice ? 0.55 : 0.23)) {
        timer.start = elapsed + delay();
        timer.twice = Math.random() < 0.15;
      }
    });
  }

  // Compile only the selected trait's effects into the sheet shader.
  const socket = style === "Multiple" || style === "Googly" || style === "Gross";
  const mask = style === "Burglar Eyes";
  const glow = style === "Hot Glow" || style === "Shell Shocked";
  const lids = eyes.map(([x,y,w,h],i) => `{
    float closeBy = eyeBlink[${style === "Multiple" ? i : 0}];
    vec2 p = (eyePixel - vec2(${x}.0,${y}.0)) / vec2(${w}.0,${h}.0);
    if (closeBy > 0.0 && abs(p.x) < 1.0 && abs(p.y) < 1.0) {
      float arc = 0.12 - 0.24*p.x*p.x;
      float gap = abs(p.y - arc);
      float cover = smoothstep(1.0-closeBy, 1.06-closeBy, gap/1.2 + 0.06*closeBy);
      ${socket || mask ? `
        cover *= smoothstep(0.08, 0.35, max(eyes.r,max(eyes.g,eyes.b))*3.0);
        eyes.rgb = mix(eyes.rgb, ${mask ? "vec3(0.003)" : "vec3(0.042,0.009,0.008)"}, cover);
      ` : `
        eyes.a *= 1.0-cover;
        float stroke = closeBy * (1.0-smoothstep(1.6,3.5,gap*${h}.0))
          * (1.0-smoothstep(0.63,0.92,abs(p.x)));
        eyes.rgb = mix(eyes.rgb,vec3(0.002),stroke);
        eyes.a = max(eyes.a,stroke);
      `}
    }
  }`).join("\n");
  const shader = `
    vec2 eyePixel = vec2(eyeUV.x,1.0-eyeUV.y)*vec2(384.0,416.0);
    ${shift ? `eyePixel.x -= eyeGlance * ${shift}.0${falloff};` : ""}
    vec2 samplePixel = eyePixel;
    ${tracks.map(([x,y,w,h,amount]) => `{
      vec2 offset = (eyePixel - vec2(${x}.0,${y}.0)) / vec2(${w}.0,${h}.0);
      samplePixel.x -= eyeGlance * ${amount.toFixed(2)} * (1.0-smoothstep(0.20,1.0,dot(offset,offset)));
    }`).join("\n")}
    ${style === "Spiral" ? `
      bool leftEye = eyePixel.x < 190.0;
      vec2 center = leftEye ? vec2(111.0,156.0) : vec2(265.0,151.0);
      vec2 radius = vec2(52.0,71.0);
      vec2 q = (eyePixel-center)/radius;
      // Sample backwards in y-down pixels so both drawings turn clockwise.
      float a = -eyeRotation;
      vec2 spun = mat2(cos(a),sin(a),-sin(a),cos(a))*q;
      samplePixel = center + radius*spun;
    ` : ""}
    vec4 eyes = faceLayer(eyeArt,vec2(samplePixel.x/384.0,1.0-samplePixel.y/416.0));
    ${style === "Spiral" ? "eyes = mix(eyes,faceLayer(eyeArt,vec2(eyePixel.x/384.0,1.0-eyePixel.y/416.0)),smoothstep(0.82,1.0,length(q)));" : ""}
    ${glow ? "eyes.a *= 1.0-eyeBlink[0]*0.88;" : ""}
    ${lids}
  `;
  return { update, shader, uniforms: { eyeBlink: blink, eyeRotation: rotation, eyeGlance: glance } };
}
