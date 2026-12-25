type ShaderSource = { vertexShader: string; fragmentShader: string };

export function applyInkOutline(shader: ShaderSource,
  style: "clean" | "wobble" | "handDrawn" = "clean", wobbleScale = 1) {
  if (style === "clean") {
    const fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float inkFacing = abs(dot(normalize(normal), normalize(vViewPosition)));
      float inkOutline = 1.0 - smoothstep(0.16, 0.46, inkFacing);
      outgoingLight = mix(outgoingLight, vec3(0.001, 0.0008, 0.001), inkOutline);
      #include <opaque_fragment>
    `);
    if (fragmentShader === shader.fragmentShader) {
      throw new Error("The character ink outline requires the opaque fragment shader chunk.");
    }
    shader.fragmentShader = fragmentShader;
    return;
  }

  const vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vInkPosition;")
    .replace("#include <project_vertex>", "vInkPosition = transformed;\n#include <project_vertex>");
  const fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>
      varying vec3 vInkPosition;
      float inkHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float inkNoise(vec2 p) {
        vec2 cell = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(inkHash(cell), inkHash(cell + vec2(1.0, 0.0)), f.x),
          mix(inkHash(cell + vec2(0.0, 1.0)), inkHash(cell + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
    `)
    .replace("#include <opaque_fragment>", style === "wobble" ? `
      float inkFacing = abs(dot(normalize(normal), normalize(vViewPosition)));
      float inkWobble = (inkNoise(vInkPosition.xy * 14.0) - 0.5) * ${(0.34 * wobbleScale).toFixed(3)}
        + (inkNoise(vInkPosition.zy * 43.0) - 0.5) * ${(0.16 * wobbleScale).toFixed(3)}
        + (inkNoise(gl_FragCoord.xy * 0.055) - 0.5) * ${(0.32 * wobbleScale).toFixed(3)};
      float inkInner = 0.16 + inkWobble;
      float inkOuter = 0.46 + inkWobble;
      float inkOutline = 1.0 - smoothstep(inkInner, inkOuter, inkFacing);
      outgoingLight = mix(outgoingLight, vec3(0.001, 0.0008, 0.001), inkOutline);
      #include <opaque_fragment>
    ` : `
      float inkFacing = abs(dot(normalize(normal), normalize(vViewPosition)));
      float inkWobble = (inkNoise(vInkPosition.xy * 19.0) - 0.5) * ${(0.44 * wobbleScale).toFixed(3)}
        + (inkNoise(vInkPosition.zy * 57.0) - 0.5) * ${(0.24 * wobbleScale).toFixed(3)}
        + (inkNoise(gl_FragCoord.xy * 0.08) - 0.5) * ${(0.3 * wobbleScale).toFixed(3)};
      float inkInner = 0.26 + inkWobble;
      float inkWidth = 0.42 + (inkNoise(vInkPosition.xz * 38.0) - 0.5) * ${(0.24 * wobbleScale).toFixed(3)};
      float inkOuter = inkInner + inkWidth;
      float inkOutline = 1.0 - smoothstep(inkInner, inkOuter, inkFacing);
      float overlapWobble = (inkNoise(vInkPosition.xz * 57.0) - 0.5) * ${(0.18 * wobbleScale).toFixed(3)}
        + (inkNoise(gl_FragCoord.yx * 0.065) - 0.5) * ${(0.12 * wobbleScale).toFixed(3)};
      float overlapInner = inkInner + 0.09 + overlapWobble;
      float overlapInk = 1.0 - smoothstep(overlapInner, overlapInner + 0.16, inkFacing);
      float inkAmount = clamp(inkOutline + 0.28 * overlapInk, 0.0, 1.0);
      outgoingLight = mix(outgoingLight, vec3(0.001, 0.0008, 0.001), inkAmount);
      #include <opaque_fragment>
    `);
  if (vertexShader === shader.vertexShader ||
      fragmentShader === shader.fragmentShader ||
      !fragmentShader.includes("float inkOutline")) {
    throw new Error("The hand-drawn ink outline requires its expected shader chunks.");
  }
  shader.vertexShader = vertexShader;
  shader.fragmentShader = fragmentShader;
}
