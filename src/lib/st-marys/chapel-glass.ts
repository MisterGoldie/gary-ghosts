import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from "three";
import { chapelEnd } from "./plan";

// Three lancets share one cutout texture. The leadwork stays crisp from the aisle.
export function addChapelGlass(group: Group, aisle: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 680;
  const ctx = canvas.getContext("2d")!;
  const lead = "#1d1821", gold = "#efb856";
  const glass = ["#347087","#204070","#963546","#38598a","#d18745","#326868","#482e59"];
  const arch = new Path2D();
  arch.moveTo(12,672);
  arch.lineTo(12,237);
  arch.quadraticCurveTo(12,102,192,12);
  arch.quadraticCurveTo(372,102,372,237);
  arch.lineTo(372,672);
  arch.closePath();
  ctx.save();
  ctx.clip(arch);
  ctx.strokeStyle = lead;
  ctx.lineWidth = 5;
  for (let row=0;row<15;row++) for (let col=-3;col<=3;col++) {
    const x = 192+col*72+(row%2)*36, y = row*51;
    ctx.beginPath();
    ctx.moveTo(x,y-51);
    ctx.lineTo(x+36,y);
    ctx.lineTo(x,y+51);
    ctx.lineTo(x-36,y);
    ctx.closePath();
    ctx.fillStyle = glass[(row*row+col*col+row)%glass.length];
    ctx.fill();
    ctx.stroke();
  }
  for (const x of [74,310]) {
    ctx.fillStyle = lead;
    ctx.fillRect(x-6,235,12,440);
    ctx.fillStyle = gold;
    ctx.fillRect(x-2,235,4,440);
  }
  function disk(radius: number, color: string) {
    ctx.beginPath();
    ctx.arc(0,0,radius,0,2*Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  }
  ctx.translate(192,245);
  disk(144,gold);
  disk(132,"#1a304a");
  for (let i=0;i<12;i++) {
    ctx.rotate(Math.PI/6);
    ctx.beginPath();
    ctx.moveTo(0,-19);
    ctx.quadraticCurveTo(-46,-85,0,-126);
    ctx.quadraticCurveTo(46,-85,0,-19);
    ctx.fillStyle = i%2 ? "#67acc2" : "#ca5450";
    ctx.fill();
    ctx.stroke();
  }
  disk(41,gold);
  disk(27,"#fff0af");
  ctx.restore();
  for (const [width,color] of [[24,lead],[12,gold],[6,"#5d3727"]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(arch);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new PlaneGeometry(1.4,2.43);
  const material = new MeshBasicMaterial({ map, alphaTest:.5 });
  for (const offset of [-1.72,0,1.72]) {
    const pane = new Mesh(geometry,material);
    pane.rotation.y = Math.PI/2;
    pane.position.set(-chapelEnd+.18,2.09,aisle+offset);
    group.add(pane);
  }
  return () => { map.dispose(); material.dispose(); geometry.dispose(); };
}
