import { useEffect, useRef } from "react";
import { Box3, DirectionalLight, HemisphereLight, Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export default function ShoeViewer({ shoe, onClose }: { shoe: Object3D; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const controls = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const viewer = dialog.current!;
    const surface = canvas.current!;
    viewer.showModal();
    const renderer = new WebGLRenderer({ canvas: surface, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor(0xe8decd);
    const scene = new Scene();
    // Share the porch's geometry and textures, but keep its transforms untouched.
    const copy = shoe.clone(true);
    copy.rotation.y = 0;
    copy.position.set(0, 0, 0);
    copy.position.sub(new Box3().setFromObject(copy, true).getCenter(new Vector3()));
    const light = new DirectionalLight(0xfff5ee, 2.4);
    light.position.set(3, 4, 2);
    scene.add(copy, light, new HemisphereLight(0xffffff, 0x998877, 2.2));
    const camera = new PerspectiveCamera(38, 1, 0.005, 10);
    camera.position.set(0.32, 0.21, 0.62);
    const orbit = new OrbitControls(camera, surface);
    controls.current = orbit;
    orbit.enablePan = false;
    orbit.minDistance = 0.21;
    orbit.maxDistance = 1.35;
    const draw = () => renderer.render(scene, camera);
    orbit.addEventListener("change", draw);
    const resize = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = surface;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = Math.max(38, 360 / Math.PI * Math.atan(0.32 / camera.aspect));
      camera.updateProjectionMatrix();
      draw();
    });
    resize.observe(surface);
    return () => {
      resize.disconnect();
      orbit.removeEventListener("change", draw);
      orbit.dispose();
      controls.current = null;
      renderer.dispose();
      viewer.close();
    };
  }, [shoe]);

  return (
    <dialog ref={dialog} onCancel={onClose} aria-label="Scary Gary Chuck" className="m-auto w-[min(92vw,48rem)] rounded-2xl bg-[#e8decd] text-[#271d18] backdrop:bg-black/75">
      <button type="button" aria-label="Close shoe viewer" className="absolute top-1 right-1 size-12 cursor-pointer appearance-none border-0 bg-transparent text-2xl shadow-none focus-visible:outline-none focus-visible:text-[#782820]" onClick={onClose}>×</button>
      <canvas ref={canvas} className="block h-[min(62dvh,32rem)] w-full touch-none" aria-label="Drag to rotate. Pinch or scroll to zoom." />
      <p className="text-center text-lg">these look pretty cool</p>
      <div className="flex items-center justify-center gap-4 pb-3 text-xl">
        <button type="button" className="size-11 cursor-pointer" aria-label="Zoom out" onClick={() => controls.current?.dollyOut(0.8)}>−</button>
        <button type="button" className="cursor-pointer" onClick={() => controls.current?.reset()}>Reset view</button>
        <button type="button" className="size-11 cursor-pointer" aria-label="Zoom in" onClick={() => controls.current?.dollyIn(0.8)}>+</button>
      </div>
    </dialog>
  );
}
