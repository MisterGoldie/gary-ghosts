import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { BufferGeometry, DoubleSide, InstancedMesh, Mesh, type Material, type Object3D } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { createPlayerGhost } from "./player";
import { createGlb } from "./glb";
import rarity from "@/data/v2-rarity.json";

// Only the generator supplies layer names. Never fetch URLs or accept user paths.
async function artwork(url: string) {
  if (url.startsWith("data:image/svg+xml;charset=utf-8,")) {
    return Buffer.from(decodeURIComponent(url.slice(url.indexOf(",")+1)));
  }
  const file = url.split("?")[0];
  if (!/^\/ghost-[a-z]+\/[a-z0-9-]+\.(webp|svg)$/.test(file)) throw new Error("Invalid ghost artwork.");
  return readFile(join(process.cwd(),"public",file));
}

type Avatar = ReturnType<typeof createPlayerGhost>;

// The WebGL face shader uses two different crops of the same 2000px frame.
// Composite them once and project them only on the outward side of the hood.
async function faceTexture({eyeUrl,mouthUrl}: Avatar["sheet"]) {
  const layers: {input:Buffer; left:number; top:number}[] = [];
  if (eyeUrl) layers.push({input:await artwork(eyeUrl),left:28,top:0});
  if (mouthUrl) layers.push({input:await artwork(mouthUrl),left:0,top:148});
  if (!layers.length) return;
  return sharp({create:{width:448,height:740,channels:4,background:"#00000000"}})
    .composite(layers).png().toBuffer();
}

// Artwork is painted over solid vertex colors in the viewer. A thin masked
// surface reproduces that layering in readers without the website shaders.
function projectedArt(source: BufferGeometry, face: boolean) {
  const {position,normal,uv} = source.attributes;
  const coords = uv.clone(), points = position.clone();
  for (let i=0;i<position.count;i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (face) {
      const u = .49+x/.32, v = (y-.035-.73)/.27;
      coords.setXY(i,(28+384*u)/448,1-416*(1-v)/740);
      points.setZ(i,z+.0008);
    } else {
      points.setXYZ(i,x+.00035*normal.getX(i),y+.00035*normal.getY(i),z+.00035*normal.getZ(i));
    }
  }
  const indices: number[] = [];
  const total = source.index?.count ?? position.count;
  for (let i=0;i<total;i+=3) {
    const a = source.index?.getX(i) ?? i;
    const b = source.index?.getX(i+1) ?? i+1;
    const c = source.index?.getX(i+2) ?? i+2;
    if (face) {
      if (Math.min(position.getZ(a),position.getZ(b),position.getZ(c))<0 ||
          Math.max(position.getY(a),position.getY(b),position.getY(c))<.5) continue;
    } else if (Math.max(uv.getX(a),uv.getX(b),uv.getX(c))<=0) continue;
    indices.push(a,b,c);
  }
  if (!indices.length) return;
  return new BufferGeometry().setAttribute("position",points).setAttribute("uv",coords)
    .setAttribute("normal",normal).setIndex(indices);
}

export async function exportGhost(tokenId: number, signal?: AbortSignal) {
  if (!rarity.ghosts.some(ghost=>ghost.id===tokenId)) throw new Error("Unknown V2 model.");
  const avatar = createPlayerGhost(tokenId,undefined,{floorShadow:false});
  try {
    avatar.update({x:0,z:0,yaw:Math.PI,pitch:0},0,0,true,1);
    avatar.group.updateMatrixWorld(true);
    const glb = createGlb();
    const maps = new Map<Material,number>();
    const face = await faceTexture(avatar.sheet);
    const faceMap = face && glb.texture(face,"Face");
    for (const {material,url} of avatar.layers) {
      if (!url) continue;
      signal?.throwIfAborted();
      const source = await artwork(url);
      const image = sharp(source);
      const name = url.startsWith("data:") ? "Boots" : url.split("/").pop()!;
      if (material===avatar.sheet.material && avatar.glitchMaterial) {
        maps.set(avatar.glitchMaterial,glb.texture(await image.clone().png().toBuffer(),"Glitch fragments"));
      }
      if (!material.alphaTest && (!material.vertexColors || material===avatar.sheet.material)) {
        image.flatten({background:"#"+material.color.getHexString()});
      }
      maps.set(material,glb.texture(await image.png().toBuffer(),name));
    }

    function visit(object: Object3D): number[] {
      if (!object.visible || object instanceof InstancedMesh) return [];
      const children = object.children.flatMap(visit);
      const primitives: ReturnType<typeof glb.primitive>[] = [];
      if (object instanceof Mesh) {
        const mat = object.material;
        const map = maps.get(mat);
        if (mat.visible || map!==undefined) {
          const source: BufferGeometry = object.geometry;
          const geo = !source.index && source.attributes.position.count>1200 ? mergeVertices(source,1e-6) : source;
          const painted = map!==undefined && mat.vertexColors && mat!==avatar.sheet.material;
          const base = painted ? undefined : map;
          const color = base===undefined ? mat.color.toArray() : [1,1,1];
          const material = glb.material(color,base,mat.alphaTest,mat.side===DoubleSide);
          primitives.push(glb.primitive(geo,material,base!==undefined,mat.vertexColors));
          const decal = object===avatar.sheet.mesh ? faceMap : painted ? map : undefined;
          if (decal!==undefined) {
            const overlay = projectedArt(geo,object===avatar.sheet.mesh);
            if (overlay) primitives.push(glb.primitive(overlay,glb.material([1,1,1],decal,.35),true,false));
          }
        }
      }
      if (!children.length && !primitives.length) return [];
      return [glb.node(object,children,primitives)];
    }
    const [root] = visit(avatar.group);
    return glb.finish(root);
  } finally {
    avatar.dispose();
  }
}
