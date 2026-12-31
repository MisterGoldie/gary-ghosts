import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, Group, MeshBasicMaterial, PointLight } from "three";

function apparition(shadow: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  if (shadow) {
    ctx.filter = "blur(9px)";
    ctx.beginPath();
    ctx.ellipse(128, 54, 29, 23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(112, 65);
    ctx.bezierCurveTo(42, 78, 79, 130, 40, 248);
    ctx.lineTo(206, 248);
    ctx.bezierCurveTo(174, 152, 221, 85, 144, 65);
    ctx.fill();
  }
  ctx.globalCompositeOperation = shadow ? "destination-in" : "source-over";
  const glow = ctx.createRadialGradient(128,128,0,128,128,128);
  glow.addColorStop(0,"white");
  glow.addColorStop(shadow ? .55 : .13, shadow ? "white" : "#fffbc8aa");
  glow.addColorStop(1,"#ffffff00");
  ctx.fillStyle = glow;
  ctx.fillRect(0,0,256,256);
  return new CanvasTexture(canvas);
}

export function FifthFloor({ active, reduced, noise }: {
  active: boolean; reduced: {current: boolean}; noise: () => void;
}) {
  const textures = useMemo(() => [apparition(true), apparition(false)], []);
  useEffect(() => () => textures.forEach(texture => texture.dispose()), [textures]);
  const lamp = useRef<PointLight>(null);
  const shade = useRef<Group>(null);
  const pigment = useMemo(() => new MeshBasicMaterial({map:textures[0], transparent:true, depthWrite:false}), [textures]);
  useEffect(() => () => pigment.dispose(), [pigment]);
  const battery = useRef<Group>(null);
  const clock = useRef({ hall: -3, records: -2, sound: 6, direction: 1 });
  useFrame(({ camera }, delta) => {
    const light = lamp.current!;
    light.intensity = 0;
    light.children[0].visible = false;
    if (!active) return;
    const dt = Math.min(delta,.07);
    const {x,z} = camera.position;
    const near = x > -1 && Math.abs(z)<5;
    const c = clock.current;
    if (near && (c.sound -= dt) <= 0) {
      noise();
      c.sound = 11 + Math.random()*19;
    }
    if (near || c.records >= 0) c.records += dt;
    if (c.records > 11) c.records = -8 - Math.random()*16;
    const charge = c.records < 0 ? 4 : Math.max(0,4-Math.floor(c.records/1.25));
    battery.current!.children.forEach((bar,i) => { bar.visible = i<charge; });
    const s = c.records / 4;
    shade.current!.visible = !reduced.current && s>0 && s<1;
    if (shade.current!.visible) {
      shade.current!.position.z = -3.85 + 1.85*s;
      pigment.opacity = .72*Math.sin(Math.PI*s);
    }
    if (Math.abs(x)<2 || c.hall>=0) c.hall += dt;
    if (c.hall>6) {
      c.hall = -12-Math.random()*20;
      c.direction = Math.random()<.5 ? -1 : 1;
    }
    if (!reduced.current && c.hall>0) {
      light.children[0].visible = true;
      const t = c.hall/6;
      light.position.set(.58*Math.sin(t*7),1.8+.22*Math.sin(t*10),c.direction*(18*t-9));
      light.intensity = 8*Math.sin(Math.PI*t);
      light.scale.setScalar(Math.sin(Math.PI*t));
    }
  });
  return <>
    <pointLight ref={lamp} intensity={0} color="#fff3ba" distance={4}>
      <sprite scale={[.9,.9,1]}><spriteMaterial map={textures[1]} transparent depthWrite={false} /></sprite>
    </pointLight>
    <group visible={active}>
    <group ref={shade} visible={false}>
      {[1,-1].map(side => <mesh key={side} material={pigment} position={[2+side*.15,1.19,0]} rotation-y={side*Math.PI/2}>
        <planeGeometry args={[1.25,2.36]}/>
      </mesh>)}
    </group>
    <group position={[2.16,1.52,1.72]} rotation-y={Math.PI/2}>
      <mesh><boxGeometry args={[.25,.37,.14]}/><meshStandardMaterial color="#24272a"/></mesh>
      <mesh position={[0,.085,.071]}><planeGeometry args={[.19,.077]}/><meshBasicMaterial color="#101714"/></mesh>
      <group ref={battery}>
        {[0,1,2,3].map(i=><mesh key={i} position={[(i-1.5)*.043,.085,.073]}>
          <planeGeometry args={[.035,.054]}/><meshBasicMaterial color={i ? "#b1eb8d" : "#ffc257"}/>
        </mesh>)}
      </group>
      <mesh position={[-.08,.15,.072]}><circleGeometry args={[.011,12]}/><meshBasicMaterial color="#ff432a"/></mesh>
      {[0,1,2,3,4].map(i=><mesh key={i} position={[0,-.03-i*.023,.071]}>
        <planeGeometry args={[.16,.011]}/><meshBasicMaterial color="#080909"/>
      </mesh>)}
    </group>
    </group>
  </>;
}
