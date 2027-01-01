import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial } from "three";

export function HospitalDust({active,reduced}: {active:boolean; reduced:{current:boolean}}) {
  const points=useRef<Points>(null);
  const resource=useMemo(()=>{
    const positions:number[]=[];
    let seed=821;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<90;i++) positions.push((i%2?1:-1)*(6.4+random()*2),.4+random()*2.4,(random()-.5)*7.6);
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
    const material=new ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{time:{value:0}},
      vertexShader:`uniform float time; varying float fade;
        void main(){
          vec3 p=position;
          p.x+=.07*sin(time*.3+p.y*8.);
          p.y+=.06*sin(time*.23+p.z*3.);
          vec4 v=modelViewMatrix*vec4(p,1.);
          fade=1.-smoothstep(2.,7.,length(v.xyz));
          gl_Position=projectionMatrix*v;
          gl_PointSize=clamp(9./max(1.,-v.z),1.,3.);
        }`,
      fragmentShader:`varying float fade; void main(){
        float a=(1.-smoothstep(.1,.5,length(gl_PointCoord-.5)))*fade*.22;
        gl_FragColor=vec4(.88,.83,.68,a);
      }`,
    });
    return {geometry,material};
  },[]);
  useEffect(()=>()=>{resource.geometry.dispose();resource.material.dispose();},[resource]);
  useFrame((_,dt)=>{
    if(points.current) points.current.visible=active&&!reduced.current;
    if(active&&!reduced.current) resource.material.uniforms.time.value+=Math.min(dt,.07);
  });
  return <points ref={points} geometry={resource.geometry} material={resource.material} dispose={null}/>;
}
