type ShaderSource = { fragmentShader: string };

export function applyInkOutline(shader: ShaderSource) {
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
}
