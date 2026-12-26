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
    // Keep ink in the resting mesh coordinates as cloth moves and the camera turns.
    .replace("#include <project_vertex>", `vInkPosition = position * vec3(
      length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
      #include <project_vertex>`);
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
      vec2 penUV = vInkPosition.xy + vInkPosition.z * vec2(0.71, -0.57);
      float pressure = inkNoise(penUV * 12.0);
      float tooth = inkNoise(penUV * 74.0);
      float inkWobble = (pressure - 0.5) * ${(0.38 * wobbleScale).toFixed(3)}
        + (tooth - 0.5) * ${(0.16 * wobbleScale).toFixed(3)};
      float edge = clamp(0.29 + inkWobble, 0.14, 0.44);
      float feather = clamp(0.55 * fwidth(inkFacing), 0.038, 0.13);
      float inkOutline = 1.0 - smoothstep(edge - feather, edge + feather, inkFacing);
      // Short, lighter retraces just inside the main contour.
      float retrace = abs(inkFacing - edge - 0.105 - 0.035 * tooth);
      inkOutline = max(inkOutline, 0.82 * smoothstep(0.58, 0.8, pressure)
        * (1.0 - smoothstep(0.008, 0.028 + feather, retrace)));
      outgoingLight = mix(outgoingLight, vec3(0.001, 0.0008, 0.001), inkOutline);
      #include <opaque_fragment>
    ` : `
      float inkFacing = abs(dot(normalize(normal), normalize(vViewPosition)));
      float inkWobble = (inkNoise(vInkPosition.xy * 19.0) - 0.5) * ${(0.44 * wobbleScale).toFixed(3)}
        + (inkNoise(vInkPosition.zy * 57.0) - 0.5) * ${(0.24 * wobbleScale).toFixed(3)}
        + (inkNoise((vInkPosition.xy + vInkPosition.z) * 83.0) - 0.5) * ${(0.2 * wobbleScale).toFixed(3)};
      float inkInner = 0.26 + inkWobble;
      float inkWidth = 0.42 + (inkNoise(vInkPosition.xz * 38.0) - 0.5) * ${(0.24 * wobbleScale).toFixed(3)};
      float inkOuter = inkInner + inkWidth;
      float inkOutline = 1.0 - smoothstep(inkInner, inkOuter, inkFacing);
      float overlapWobble = (inkNoise(vInkPosition.xz * 57.0) - 0.5) * ${(0.18 * wobbleScale).toFixed(3)}
        + (inkNoise(vInkPosition.yz * 26.0) - 0.5) * ${(0.12 * wobbleScale).toFixed(3)};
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
