import { useThree } from "@react-three/fiber";
import { useEffect } from "react";

export function RendererLifecycle({ onUnavailable }: { onUnavailable: () => void }) {
  const gl = useThree(state => state.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    const contextLost = (event: Event) => { event.preventDefault(); onUnavailable(); };
    canvas.addEventListener("webglcontextlost", contextLost);
    return () => canvas.removeEventListener("webglcontextlost", contextLost);
  }, [gl, onUnavailable]);
  return null;
}
