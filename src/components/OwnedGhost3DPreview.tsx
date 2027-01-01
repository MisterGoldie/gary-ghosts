"use client";

import { useEffect, useRef, useState } from "react";
import {
  HemisphereLight, DirectionalLight, PerspectiveCamera, Scene, SRGBColorSpace,
  Mesh, MeshPhongMaterial, PCFSoftShadowMap,
  TextureLoader, WebGLRenderer, type Texture,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { previewBackground } from "@/lib/v2-preview-background";
import { createPlayerGhost } from "@/lib/characters/player";
import { createGalleryPoses } from "@/lib/characters/gallery-poses";

export default function OwnedGhost3DPreview({ tokenId, name, rearView = false, poseOnIdle = false }: {
  tokenId: number; name: string; rearView?: boolean; poseOnIdle?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    } catch (cause) {
      console.error("Unable to initialize the owned ghost 3D preview.", cause);
      setError("3D preview is unavailable in this browser.");
      return;
    }

    let disposed = false;
    const scene = new Scene();
    const camera = new PerspectiveCamera(38, 1, 0.05, 20);
    camera.position.set(0.16, 1.02, rearView ? -2.95 : 2.95);
    camera.lookAt(0, 0.81, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    scene.add(new HemisphereLight(0xfff5e8, 0x77788a, .85));
    const keyLight = new DirectionalLight(0xffeddf, 2.5);
    keyLight.position.set(2.5, 4, 3);
    keyLight.target.position.set(0,.8,0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024,1024);
    Object.assign(keyLight.shadow.camera,{left:-1.3,right:1.3,top:1.3,bottom:-1.3,near:1,far:8});
    keyLight.shadow.camera.updateProjectionMatrix();
    keyLight.shadow.normalBias = .004;
    keyLight.shadow.bias = -.00015;
    scene.add(keyLight,keyLight.target);
    const fillLight = new DirectionalLight(0xb7ceff, 1.1);
    fillLight.position.set(-3, 2.2, -2);
    scene.add(fillLight);

    const avatar = createPlayerGhost(tokenId);
    if (avatar.group.name !== `Gary Ghost #${tokenId}`) {
      avatar.dispose();
      renderer.dispose();
      setError("A 3D model is not available for this V2 Ghost.");
      return;
    }
    scene.add(avatar.group);
    avatar.group.traverse(object=>{
      if (!(object instanceof Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      // Exclude glow cards, floor shading and animated face overlays.
      const solid = materials.every(m=>m instanceof MeshPhongMaterial && (!m.transparent || m.alphaTest>0));
      object.castShadow = solid;
      object.receiveShadow = solid && !materials.includes(avatar.sheet.material);
    });

    const controls = new OrbitControls(camera, canvas);
    controls.target.set(0, 0.81, 0);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    controls.enableDamping = !reducedMotion;
    controls.enablePan = false;
    controls.minDistance = 1.65;
    controls.maxDistance = 4.5;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI - 0.25;
    controls.update();

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setClearColor(0x000000, 0);
    const render = () => {
      if (!disposed) renderer.render(scene, camera);
    };
    const loader = new TextureLoader();
    const textures: Texture[] = [];
    function loadLayer(url: string | undefined, apply: (texture: Texture) => void) {
      if (!url) return;
      loader.load(url, texture => {
        if (disposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        textures.push(texture);
        apply(texture);
        render();
      }, undefined, loadError => {
        if (!disposed) console.error(`Unable to load 3D ghost layer ${url}.`, loadError);
      });
    }
    loadLayer(avatar.sheet.eyeUrl, texture => { avatar.sheet.eyeArt.value = texture; });
    loadLayer(avatar.sheet.mouthUrl, texture => { avatar.sheet.mouthArt.value = texture; });
    for (const layer of avatar.layers) {
      loadLayer(layer.url, texture => {
        layer.material.map = texture;
        if (layer.material === avatar.sheet.material && avatar.glitchMaterial) {
          avatar.glitchMaterial.map = texture;
          avatar.glitchMaterial.visible = true;
        }
        layer.material.visible = true;
        layer.material.needsUpdate = true;
      });
    }

    const resize = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = canvas;
      if (!clientWidth || !clientHeight) return;
      renderer.setSize(clientWidth, clientHeight, false);
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      render();
    });
    resize.observe(canvas);
    controls.addEventListener("change", render);
    const contextLost = (event: Event) => {
      event.preventDefault();
      setError("The 3D preview stopped. Switch back to 2D artwork to continue.");
    };
    canvas.addEventListener("webglcontextlost", contextLost);
    renderer.setSize(canvas.clientWidth || 400, canvas.clientHeight || 400, false);
    camera.aspect = (canvas.clientWidth || 400) / (canvas.clientHeight || 400);
    camera.updateProjectionMatrix();
    const pose = { x: 0, z: 0, yaw: Math.PI, pitch: 0, downstairs: false };
    let animationFrame = 0;
    let previous = performance.now();
    let interacting = false;
    let pause = 0;
    const nextPose = poseOnIdle && !reducedMotion ? createGalleryPoses(tokenId) : undefined;
    const startOrbit = () => { interacting = true; };
    const endOrbit = () => { interacting = false; pause = 1.5; };
    controls.addEventListener("start", startOrbit);
    controls.addEventListener("end", endOrbit);
    if (reducedMotion) {
      avatar.update(pose, 0, 0, true, 1);
      render();
    } else {
      const animate = (time: number) => {
        const dt = Math.min((time - previous) / 1000, 0.05);
        previous = time;
        pause = Math.max(0, pause-dt);
        const gesture = nextPose?.(interacting || pause > 0 ? 0 : dt, camera.position.distanceTo(controls.target) <= 2.55);
        avatar.update(pose, time / 1000, dt, false, 1, gesture);
        controls.update();
        render();
        animationFrame = requestAnimationFrame(animate);
      };
      animationFrame = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(animationFrame);
      resize.disconnect();
      controls.removeEventListener("change", render);
      controls.removeEventListener("start", startOrbit);
      controls.removeEventListener("end", endOrbit);
      controls.dispose();
      canvas.removeEventListener("webglcontextlost", contextLost);
      textures.forEach(texture => texture.dispose());
      avatar.dispose();
      keyLight.shadow.dispose();
      renderer.dispose();
    };
  }, [tokenId, rearView, poseOnIdle]);

  return (
    <figure className="overflow-hidden rounded-xl bg-panel-2">
      <canvas ref={canvasRef} style={{ background: previewBackground(tokenId) }}
        className="block aspect-square w-full touch-none"
        role="img" aria-label={`Interactive 3D model of ${name}. Drag to rotate and scroll or pinch to zoom.`} />
      {error
        ? <figcaption className="px-3 py-2 text-center text-sm text-muted" role="status">{error}</figcaption>
        : <figcaption className="px-3 py-2 text-center text-xs text-muted">Drag to rotate · Scroll or pinch to zoom</figcaption>}
    </figure>
  );
}
