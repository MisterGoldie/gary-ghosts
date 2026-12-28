import { CatmullRomCurve3, DoubleSide, Group, LatheGeometry, Mesh, MeshLambertMaterial, TubeGeometry, Vector2, Vector3 } from "three";
import { ghostHood } from "./ghost-model";

export function createJunior(body: Group) {
  const fabric = new MeshLambertMaterial({ color: "#b8b6c2", side: DoubleSide, toneMapped: false });
  fabric.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      #ifdef USE_MAP
        outgoingLight += texture2D(map, vMapUv).rgb * 1.05;
      #endif
      #include <opaque_fragment>
    `);
  };
  const hood = new Group();
  const { face, tip, collar } = ghostHood(fabric, true);
  hood.add(face, tip, collar);
  hood.scale.set(0.00061,0.0005,0.00062);
  hood.position.set(0.006,0.825,0);
  body.add(hood);

  const bucket = new Group();
  bucket.name = "Junior trick-or-treat bucket";
  const green = new MeshLambertMaterial({color:"#357340",side:DoubleSide});
  const print = new MeshLambertMaterial({side:DoubleSide});
  // Local origin at the hand. Reproject the tilted label from the 2000px frame.
  const wall = new LatheGeometry([new Vector2(111,-398),new Vector2(140,-195)],64,Math.PI*1.5,Math.PI);
  const {position,uv} = wall.attributes;
  for(let i=0;i<position.count;i++) {
    const x=position.getX(i), down=-position.getY(i)-155+position.getZ(i)*0.23;
    uv.setXY(i,(1490+0.94*x+0.34*down)/2000,1-(1297-0.34*x+0.94*down)/2000);
  }
  const shell = new LatheGeometry([[0,-402],[110,-402],[109,-394],[137,-198],
    [149,-197],[149,-155],[132,-155],[106,-385],[0,-385]].map(([x,y])=>new Vector2(x,y)),64);
  const handle = new CatmullRomCurve3([-1,-0.8,-0.5,0,0.5,0.8,1].map(t=>
    new Vector3(100*Math.sin(t*Math.PI/2),178*(Math.cos(t*Math.PI/2)-1),110*Math.sin(t*Math.PI/2))));
  bucket.add(new Mesh(shell,green),new Mesh(wall,print),new Mesh(new TubeGeometry(handle,36,9,8),green));
  bucket.scale.set(0.00079,0.00065,0.00079);
  bucket.rotation.z=0.31;
  body.add(bucket);
  return {
    layers: [{material:fabric,url:"/ghost-items/hooded-ghost.webp?v=2"},{material:print,url:"/ghost-items/junior.webp"}],
    green,
    follow(arm:Mesh | Group) {
      arm.updateMatrix();
      bucket.position.set(0,-0.333,0.012).applyMatrix4(arm.matrix);
      bucket.rotation.x=arm.rotation.x*0.3;
    }
  };
}


