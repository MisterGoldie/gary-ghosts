import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Quaternion, TubeGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  ExtrudeGeometry, LatheGeometry, MathUtils, Mesh, MeshPhongMaterial, PlaneGeometry, Shape, SphereGeometry, Vector2, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyInkOutline } from "./ink";
import { bootLeather } from "./boot-leather";

type Point = [number, number, number];
type UV = (x: number, y: number, z: number) => [number, number];
const ink = "#221b24", brass = "#efb946", steel = "#a19c97";
const slug = (value: string) => value.toLowerCase().replaceAll(" ", "-");

// The generator paints only exposed parts. Use the artwork wherever it has
// coverage, and the sculpt's own colors for surfaces hidden in the original.
function paint(wobbleScale = 1, gripTape = false) {
  const material = new MeshPhongMaterial({ vertexColors: true, side: DoubleSide, specular: "#202020" });
  if (gripTape) material.defines = { GRIP_TAPE: 1 };
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "")
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        #ifdef GRIP_TAPE
          // Continue the worn grit across the missing middle of the rear layer.
          vec2 p = vInkPosition.xy / 0.00079;
          float dust = inkNoise(p * 0.018);
          float grit = inkHash(floor(p * 0.46));
          float middle = 1.0 - smoothstep(320.0, 420.0, abs(p.y));
          float wear = middle * (1.0 - smoothstep(109.0, 115.0, abs(p.x)));
          diffuseColor.rgb *= 1.0 + wear * (0.36 * (dust - 0.5) + 0.38 * (grit - 0.5));
          diffuseColor.rgb += wear * smoothstep(0.94, 1.0, grit) * dust * vec3(0.18, 0.095, 0.04);
        #endif
        #ifdef USE_MAP
          vec4 art = texture2D(map, vMapUv);
          if (vMapUv.x > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, art.rgb, art.a);
        #endif
      `).replace("#include <opaque_fragment>", `
        outgoingLight = outgoingLight * 0.8 + diffuseColor.rgb * 0.38;
        #ifdef BOOT_ART
          // Keep the illustrated midtones stable across the gallery and house lights.
          outgoingLight = mix(diffuseColor.rgb, outgoingLight, 0.22);
        #endif
        outgoingLight *= mix(0.23, 1.0, smoothstep(0.02, 0.18, abs(dot(normal, normalize(vViewPosition)))));
        #include <opaque_fragment>
      `);
    applyInkOutline(shader, "handDrawn", wobbleScale);
  };
  return material;
}

// Batch the detailed parts of each rigid object into one draw call.
function builder() {
  const parts: BufferGeometry[] = [];
  function add(shape: BufferGeometry, tint: string, project?: (x:number,y:number,z:number,index:number) => [number,number]) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    const p = geo.attributes.position, rgb = new Color(tint);
    const colors: number[] = [], uv: number[] = [];
    for (let i = 0; i < p.count; i++) {
      colors.push(rgb.r, rgb.g, rgb.b);
      const [u,v] = project ? project(p.getX(i), p.getY(i), p.getZ(i), shape.index?.getX(i) ?? i) : [0,0];
      uv.push(u,1-v);
    }
    geo.setAttribute("color", new Float32BufferAttribute(colors,3));
    geo.setAttribute("uv", new Float32BufferAttribute(uv,2));
    parts.push(geo);
  }
  function box(color: string, at: Point, size: Point, angle = 0, uv?: UV) {
    add(new BoxGeometry(...size).rotateZ(angle).translate(...at), color, uv);
  }
  function ball(color: string, at: Point, size: Point, uv?: UV) {
    add(new SphereGeometry(1,16,10).scale(...size).translate(...at), color, uv);
  }
  function rod(color: string, a: Point, b: Point, width: number, uv?: UV) {
    const start = new Vector3(...a), end = new Vector3(...b);
    const center = start.clone().lerp(end,0.5);
    const geo = new BoxGeometry(width,width,start.distanceTo(end));
    geo.lookAt(end.sub(start));
    add(geo.translate(center.x,center.y,center.z), color, uv);
  }
  function loft(color: string, rows: number, sample: (row: number, x: number, z: number) => Point,
    uv?: (x:number,y:number,z:number,row:number) => [number,number], sides = 36, frontOnly = false,
    sideUV?: (z:number,row:number,face:number) => [number,number]) {
    const vertices: number[] = [], indices: number[] = [];

    for (let j=0; j<rows; j++) for (let i=0; i<sides; i++) {
      const a = 2*Math.PI*i/sides;
      vertices.push(...sample(j,Math.sin(a),Math.cos(a)));
      if (!j) continue;
      const k = j*sides+i, next = j*sides+(i+1)%sides;
      indices.push(k-sides,next-sides,k,k,next-sides,next);
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position",new Float32BufferAttribute(vertices,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    if (sideUV) {
      // Split at the heel and toe without changing the shared lighting normals.
      add(geo.toNonIndexed(),color,(_x,_y,z,index) =>
        sideUV(z,Math.floor(indices[index]/sides),Math.floor(index/6)%sides < sides/2 ? 1 : -1));
    } else if (frontOnly && uv) {
      // Split the UV seam per triangle, including the coincident vertices at each tip.
      add(geo.toNonIndexed(),color,(x,y,z,index) => {
        const sector = Math.floor(index/6)%sides;
        return sector>=sides/4 && sector<3*sides/4 ? [0,0] : uv(x,y,z,Math.floor(indices[index]/sides));
      });
    } else add(geo,color,uv && ((x,y,z,index) => uv(x,y,z,Math.floor(index/sides))));
  }
  return { add, box, ball, rod, loft, mesh: (mat: MeshPhongMaterial) => new Mesh(mergeGeometries(parts),mat) };
}

export function createPants(name: string | undefined, color: string) {
  const material = paint();
  const url = name ? "/ghost-pants/" + slug(name) + ".webp" : undefined;
  // From inside the boot to under the sheet. The wider rings bunch at the
  // ankles and knees. Last three columns locate each leg in the 280x310 crop.
  const rows = [
    // height, radius, source Y, left center, right center, half width
    [-0.216, 0.041, 268, 53, 226, 25],
    [-0.175, 0.046, 254, 52, 225, 26],
    [-0.164, 0.053, 242, 51, 224, 28],
    [-0.149, 0.049, 227, 50, 223, 27],
    [-0.107, 0.047, 190, 50, 218, 27],
    [-0.095, 0.052, 178, 50, 218, 26],
    [-0.081, 0.046, 165, 49, 221, 24],
    [-0.055, 0.044, 138, 47, 225, 21],
    [-0.038, 0.049, 121, 47, 229, 24],
    [0.003, 0.051, 83, 53, 222, 22],
    [0.065, 0.053, 65, 54, 218, 19],
    [0.16, 0.053, 56, 54, 218, 19],
  ];
  // Match the precision of the geometry's Float32 position attribute.
  const byHeight = new Map(rows.map(row => [Math.fround(row[0]), row]));
  function leg(side: number) {
    const { loft, mesh } = builder();
    loft(color, rows.length, (j, x, z) => {
      const [y, radius] = rows[j];
      const fold = Math.sin(5 * Math.atan2(x, z) + j * 0.45) * 0.002;
      return [x * (radius + fold), y, z * (radius + fold) * 1.06];
    }, (x, y) => {
      // Project through the leg so the same design wraps around the rear.
      const [, radius, py, left, right, width] = byHeight.get(y)!;
      return [((side < 0 ? left : right) + width * x / radius) / 280, py / 310];
    });
    // Narrow the silhouette after mapping so the full illustrated folds stay visible.
    const trouser = mesh(material);
    trouser.scale.set(0.78, 1, 0.78);
    return trouser;
  }
  return { material, url, leg };
}

// Standard work boots use the same mesh on both feet. The asymmetric
// editions require separate UVs per side. Bound the templates on mobile.
const bootShapes = new Map<string,{upper:BufferGeometry; sole?:BufferGeometry}>();
function boot(side: number, name: string, color: string, material: MeshPhongMaterial,
  leather: ReturnType<typeof bootLeather>, tread?: MeshPhongMaterial) {
  const key = name+":"+color+(leather && name!=="Light Ups" ? "" : ":"+side);
  const cached = bootShapes.get(key);
  if (cached) {
    bootShapes.delete(key);
    bootShapes.set(key,cached);
    const shoe = new Mesh(cached.upper.clone(),material);
    if (tread && cached.sole) shoe.add(new Mesh(cached.sole.clone(),tread));
    return shoe;
  }
  const shoe = buildBoot(side,name,color,material,leather,tread);
  const sole = shoe.children[0];
  bootShapes.set(key,{upper:shoe.geometry.clone(),sole:sole instanceof Mesh ? sole.geometry.clone() : undefined});
  if (bootShapes.size>4) bootShapes.delete(bootShapes.keys().next().value!);
  return shoe;
}

function buildBoot(side: number, name: string, color: string, material: MeshPhongMaterial,
  leather: ReturnType<typeof bootLeather>, tread?: MeshPhongMaterial) {
  const { add, ball, box, loft, mesh } = builder();
  const lights = name === "Light Ups";
  const outside = name === "Outside Clothes";
  const hallows = name === "All Hallows Eve";
  const dark = name === "Bred" || name === "Army";
  const sole = leather?.rubber ?? (outside ? "#ad6047" : "#f3dfb5");
  // Trace the outsole, welt, toe box, instep and rolled collar in that order.
  // Each ring gives height, half width, heel, toe, then the two image rows
  // at the heel and toe. The toe recedes sharply above the instep.
  const rows = [
    [-0.377,0,0.08,0.08,180,240],
    [-0.377,0.084,-0.072,0.239,183,239],
    [-0.370,0.089,-0.076,0.244,180,232],
    [-0.348,0.09,-0.076,0.245,166,221],
    [-0.340,0.089,-0.075,0.242,158,212],
    [-0.336,0.084,-0.07,0.235,156,206],
    [-0.320,0.083,-0.069,0.234,147,194],
    [-0.298,0.081,-0.067,0.225,130,178],
    [-0.283,0.078,-0.065,0.207,119,164],
    [-0.274,0.075,-0.064,0.176,112,154],
    [-0.266,0.071,-0.063,0.135,105,143],
    [-0.252,0.067,-0.063,0.105,97,131],
    [-0.230,0.064,-0.064,0.084,84,110],
    [-0.196,0.063,-0.065,0.070,67,84],
    [-0.164,0.067,-0.068,0.073,51,61],
    [-0.148,0.072,-0.072,0.078,40,48],
    [-0.144,0.065,-0.065,0.070,39,48],
    [-0.153,0.057,-0.057,0.060,46,54],
    [-0.206,0.049,-0.049,0.051,64,84],
  ];
  if (outside) {
    // Wider forefoot, low rounded toe and a longer slope up into the high shaft.
    rows[6] = [-0.323,0.085,-0.069,0.238];
    rows[7] = [-0.307,0.084,-0.068,0.229];
    rows[8] = [-0.295,0.082,-0.066,0.205];
    rows[9] = [-0.287,0.079,-0.065,0.171];
    rows[10] = [-0.274,0.075,-0.064,0.137];
    rows[11] = [-0.254,0.071,-0.064,0.109];
    rows[12] = [-0.23,0.068,-0.064,0.087];
  }
  if (hallows) {
    // Flat vulcanized sidewall and shallow toe, rising into a straight canvas shaft.
    rows[5] = [-0.332,0.085,-0.071,0.237];
    rows[6] = [-0.322,0.082,-0.069,0.224];
    rows[7] = [-0.314,0.079,-0.067,0.203];
    rows[8] = [-0.308,0.076,-0.066,0.178];
    rows[9] = [-0.298,0.072,-0.065,0.153];
    rows[10] = [-0.281,0.069,-0.065,0.121];
    rows[11] = [-0.255,0.067,-0.065,0.096];
    rows[12] = [-0.226,0.066,-0.066,0.077];
  }
  const round = (n: number, power: number) => Math.sign(n)*Math.abs(n)**power;
  const arch = (z: number) => (hallows ? 0.003 : 0.016)*Math.exp(-(((z-0.054)/0.037)**2));
  function profile(j:number, x:number, z:number): Point {
    const [height,width,heel,toe] = rows[j];
    const foot = 1-MathUtils.smoothstep(j,8,13);
    const v = (1+round(z,1-0.30*foot))/2;
    const depth = MathUtils.lerp(heel,toe,v);
    const taper = 1-foot*(0.19*(1-v) + 0.09*Math.exp(-(((depth-0.05)/0.045)**2)));
    const across = width*round(x,1-(outside ? 0.25 : 0.34)*foot)*taper;
    const cuff = MathUtils.smoothstep(j,12,15);
    const rise = foot*(arch(depth) + 0.015*MathUtils.smoothstep(depth,0.18,0.245));
    const y = height + rise + cuff*(0.009*z*z - 0.006*z + (lights ? -0.041 : 0));
    return [across,y,depth];
  }
  function section(start: number, end: number, tint: string) {
    if (leather) {
      const levels = [634,623,593,533,500,476,435,389,345,316,286,249,197,132,73,32,14];
      loft(tint,end-start+1,(j,x,z)=>profile(j+start,x,z),(_x,_y,z,row)=>{
        const v = levels[start+row]/640;
        return [MathUtils.clamp((z+0.076)/0.321,0.006,0.994),lights ? (v+(side>0 ? 1 : 0))/2 : v];
      },48);
      return;
    }
    if (hallows) {
      const levels = [597,579,561,493,468,447,427,401,385,367,338,286,211,134,62,30,16];
      loft("#f3dfb5",end-start+1,(j,x,z)=>profile(j+start,x,z),undefined,64,false,(z,row,face)=>{
        const panel = (side===face ? 0 : 2) + (face>0 ? 1 : 0);
        return [MathUtils.clamp((z+0.076)/0.321,0.005,0.995),(panel+levels[start+row]/600)/4];
      });
      return;
    }
    if (outside) {
      // Keep the stitching aligned across the upper and the sole as the toe lifts.
      const levels = [639,632,599,530,500,480,437,392,348,314,282,242,195,127,65,28,16];
      loft(tint,end-start+1,(j,x,z)=>profile(j+start,x,z),(x,_y,z,row)=>{
        const u = MathUtils.clamp((z+0.076)/0.321,0.004,0.996);
        const v = levels[start+row];
        // The cream medial wedge extends lower than the blue lateral insert.
        const medial = MathUtils.smoothstep(-side*x,0,0.04);
        return [u,(v - medial*Math.max(0,v-500)*0.64)/640];
      },64);
      return;
    }
    // Anchor each row to the painted heel and toe, including the raised arch.
    loft(tint,end-start+1,(j,x,z) => profile(j+start,x,z),(x,_y,z,row) => {
      const [,,heel,toe,backRow,frontRow] = rows[start+row];
      const v = toe === heel ? 0.5 : MathUtils.clamp((z-heel)/(toe-heel),0,1);
      const along = MathUtils.clamp((z+0.076)/0.321 + side*x*0.72,0,1);
      const px = lights ? (side<0 ? 286-239*along : 391+241*along)
        : (side<0 ? 260-220*along : 348+222*along);
      const py = MathUtils.lerp(backRow,frontRow,v) + (lights ? 13 : 0);
      return [px/(lights ? 690 : 630),py/300];
    });
  }
  section(tread || leather ? 1 : 0,4,sole);
  section(4,outside ? 14 : hallows ? 15 : 16,leather?.upper ?? color);
  if (outside) {
    loft("#62b1de",3,(i,x,z)=>profile(14+i,x,z));
    // Soft padded tongue sits just above the collar, behind the crossed cords.
    ball("#efb89e",[0,-0.169,0.071],[0.045,0.038,0.016]);
    for (const s of [-1,1]) {
      const [x,y,z] = profile(14,s*0.49,Math.sqrt(1-0.49**2));
      ball("#36b77d",[x,y,z+0.006],[0.015,0.009,0.005]);
    }
  }
  loft(ink,3,(j,x,z) => profile(j+16,x,z));
  if (leather) {
    // Keep the tread clear of the side artwork and follow the raised arch.
    const lift = (z:number) => arch(z)+0.015*MathUtils.smoothstep(z,0.18,0.245);
    loft(sole,7,(i,x,z)=>{
      const [edge,,end] = profile(1,x,z);
      const depth = MathUtils.lerp(0.0835,end,i/6);
      return [edge*i/6,-0.377+lift(depth),depth];
    },undefined,48);
    if (!lights) {
      const tread = [[-0.049,0.085],[-0.015,0.112],[0.018,0.106],[0.091,0.12],
        [0.125,0.14],[0.159,0.142],[0.192,0.115],[0.22,0.074]];
      for (const [z,w] of tread) for (const s of [-1,1]) {
        const angle = s*(z<0.05 ? -0.24 : 0.24);
        add(new BoxGeometry(w*0.46,0.02,0.022).rotateY(angle)
          .translate(s*w*0.26,-0.3825+lift(z),z),sole);
      }
      box(leather.inset,[0,-0.364,0.055],[0.055,0.009,0.041]);
    }
    const drop = lights ? 0.041 : 0;
    loft(leather.toe,5,(i,x,z)=>[x*[0.031,0.045,0.044,0.038,0][i],
      [-0.217,-0.163,-0.137,-0.129,-0.127][i]-drop,0.068+0.013*z]);
    cord(leather.piping,0.003,[[-0.038,-0.15-drop,0.074],[0,-0.147-drop,0.081],[0.038,-0.15-drop,0.074]]);
    if (!lights) {
      // Folded heel tab and contrasting edge on the padded collar.
      cord(leather.inset,0.008,[[0,-0.189,-0.062],[0,-0.132,-0.085],[0,-0.123,-0.064],[0,-0.158,-0.052]]);
      const rim = Array.from({length:33},(_,i)=>profile(15,Math.sin(i*Math.PI/16),Math.cos(i*Math.PI/16)));
      add(new TubeGeometry(new CatmullRomCurve3(rim.slice(0,-1).map(p=>new Vector3(...p)),true),40,0.004,6,true),leather.piping);
    }
  }
  function cord(tint:string, radius:number, points:Point[]) {
    add(new TubeGeometry(new CatmullRomCurve3(points.map(p=>new Vector3(...p))),12,radius,6),tint);
  }
  if (lights) {
    for (const [y,z] of [[-0.216,0.081],[-0.256,0.119]]) {
      const strap: Point[] = [[-0.054,y-0.009,z-0.033],[0,y,z],[0.054,y-0.009,z-0.033]];
      cord(ink,0.016,strap);
      cord(leather?.lace ?? "#c7c3b4",0.013,strap.map(([x,h,d])=>[x,h+0.004,d+0.005]));
      box("#534f48",[side*0.05,y-0.008,z-0.021],[0.018,0.036,0.014]);
    }
  } else {
    const lace = leather?.lace ?? (hallows ? "#fff1cf" : outside ? "#ffd0c3" : dark ? "#49404a" : ink);
    // Sit the eyelets on the actual instep and bow the laces over its center.
    const eyelets = (hallows ? [14,13,12,11,10,9,8] : [14,13,12,11,10,9]).map(row => profile(row,0.49,Math.sqrt(1-0.49**2)));
    for (const s of [-1,1]) {
      for (const [x,y,z] of eyelets) {
        if (leather) ball(leather.piping,[s*x,y,z+0.004],[0.009,0.009,0.007]);
        ball(ink,[s*x,y,z+(outside || leather ? 0.008 : 0)],[0.0055,0.0055,0.0055]);
      }
      for (let i=0;i<eyelets.length-1;i++) {
        const [x,y,z] = eyelets[i], [nx,ny,nz] = eyelets[i+1];
        const middle = (rows[14-i][3]+rows[13-i][3])/2;
        if (outside || hallows || leather) {
          cord(lace,0.0047,[[s*x,y,z+0.01],[0,(y+ny)/2+0.008,middle+0.012+s*0.004],
            [-s*nx,ny,nz+0.01]]);
        } else cord(lace,0.0033,[[s*x,y,z],[0,(y+ny)/2+0.005,middle+0.004+s*0.002],
          [-s*nx,ny,nz]]);
      }
    }
  }
  if (hallows) {
    loft("#f1deb3",5,(i,x,z)=>[x*[0.033,0.045,0.045,0.04,0][i],
      [-0.206,-0.156,-0.119,-0.111,-0.109][i],0.072+0.011*z-0.002*i]);
    cord("#ff9034",0.0018,[[-0.038,-0.135,0.073],[0,-0.133,0.08],[0.038,-0.135,0.073]]);
    loft("#fff1cc",2,(i,x,z)=>profile(15+i,x,z));
  }
  const shoe = mesh(material);
  // Lower the whole cuff together, blending through the shaft above the instep.
  // Work on the merged mesh so the laces, tongue and heel tab stay attached.
  const { position, normal } = shoe.geometry.attributes;
  const drop = lights ? 0.015 : 0.02;
  const shaft = lights ? 0.078 : 0.1;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y <= -0.25) continue;
    const t = Math.min(1, (y + 0.25) / shaft);
    position.setY(i, y - drop * t * t * (3 - 2*t));
    // Inverse slope preserves the smooth normals on the curved leather.
    normal.setY(i, normal.getY(i) / (1 - 6*t*(1-t)*drop/shaft));
  }
  shoe.geometry.normalizeNormals();
  if (tread) {
    const underside = builder();
    // Inset the photo's white perimeter. Each station runs from outer to inner
    // rubber in each reference, narrowing at the instep.
    const edges = hallows ? [
      [24,193,242],[54,146,281],[102,119,298],[211,101,285],[315,88,266],
      [416,68,250],[526,34,266],[631,23,295],[738,30,283],[825,70,247],
      [860,112,203],[873,144,173],
    ] : [
      [32,251,270],[75,193,344],[142,142,401],[236,111,437],[388,111,426],
      [515,132,383],[604,113,377],[730,76,414],[844,39,441],[988,50,418],
      [1100,108,380],[1160,151,345],[1202,208,305],[1216,246,270],
    ];
    // Concentric rings close the exact same 64-point welt as the upper.
    underside.loft(hallows ? "#caa570" : "#c77551",19,(i,x,z)=>{
      const [edgeX,,edgeZ] = profile(1,x,z);
      const r = i===18 ? 1 : i/17*0.967;
      const depth = MathUtils.lerp(0.0835,edgeZ,r);
      const lift = arch(depth)+0.015*MathUtils.smoothstep(depth,0.18,0.245);
      return [edgeX*r,(i===18 ? -0.377 : i===17 ? -0.390 : -0.3925)+lift,depth];
    },(x,_y,z)=>{
      const t = MathUtils.clamp((z+0.072)/0.311,0,1);
      const px = MathUtils.lerp(edges[0][0],edges[edges.length-1][0],t);
      const j = Math.max(1,edges.findIndex(e=>e[0]>=px));
      const a=edges[j-1], b=edges[j], f=(px-a[0])/(b[0]-a[0]);
      const limit = Math.sqrt(Math.max(0,1-Math.abs(2*t-1)**(2/0.7)));
      const width = Math.max(0.001,profile(1,limit,round(2*t-1,1/0.7))[0]);
      const across = MathUtils.clamp(0.5-side*x/(2*width),0,1);
      const py = MathUtils.lerp(MathUtils.lerp(a[1],b[1],f),MathUtils.lerp(a[2],b[2],f),across);
      return hallows ? [px/900,py/337] : [px/1250,py/487];
    },64);
    shoe.add(underside.mesh(tread));
  }
  return shoe;
}

// Local units follow the illustration. +Y points up the deck and +Z faces
// the ghost. The reference shows only the two ends of the grip tape.
function skateboard(front: MeshPhongMaterial, back: MeshPhongMaterial) {
  const { add, box, mesh } = builder();
  const group = new Group();
  group.name = "Skateboard";
  group.position.set(0.011, 0.65, -0.28);
  group.rotation.z = Math.atan2(0.65, 0.76);
  group.scale.setScalar(0.00079);

  const rows = [
    [0, 121], [360, 121], [510, 120], [575, 119], [610, 116], [640, 110],
    [663, 100], [683, 86], [699, 67], [710, 43], [716, 20], [718, 0],
  ];
  const outline = [...rows.slice(1).reverse().map(([y,w]) => [-y,w]), ...rows];
  const kick = (y: number) => -38 * (Math.max(0, Math.abs(y)-535)/183) ** 2;
  const wood = "#b78a5d";
  const grip = new Color("#414042");
  const edge = new Color(wood);
  const columns = [-1,-0.94,-0.93,-0.5,0,0.5,0.93,0.94,1];
  const frontUV: UV = (x,y) => [(783 + 0.76*x - 0.65*y)/1500, (728 - 0.65*x - 0.76*y)/1400];
  // Source rows in deck coordinates, one per cross-section past the trucks.
  // The drawings already include the worn rim. Stop inside its ink line so
  // transparent pixels beyond it cannot expose a second rim on the mesh.
  // [row, left, right, grip row, grip left, grip right]
  const tail = [
    [560,-116,111,560,-115,112], [600,-113,103,600,-112,104],
    [625,-109,91,625,-108,93], [645,-100,82,645,-99,82],
    [662,-86,67,662,-84,67], [676,-65,50,676,-65,50],
    [685,-46,34,685,-46,34], [690,-24,16,690,-24,16],
    [692,-3,-3,692,-3,-3],
  ];
  const nose = [
    [560,-112,116,560,-112,118], [600,-107,115,600,-106,116],
    [625,-99,111,625,-99,113], [645,-87,104,645,-88,107],
    [662,-75,96,662,-77,98], [676,-60,82,676,-63,87],
    [689,-38,60,692,-39,63], [695,-12,32,698,-10,32],
    [697,10,10,700,10,10],
  ];
  function deckPoint(row: number, fraction: number, rear: boolean) {
    const [y, width] = outline[row];
    const section = Math.abs(row - (rows.length - 1)) - (rows.length - nose.length);
    if (section < 0) return [width*fraction, y];
    const sample = (y < 0 ? tail : nose)[section];
    const i = rear ? 3 : 0;
    return [MathUtils.lerp(sample[i+1],sample[i+2],(1+fraction)/2), Math.sign(y)*sample[i]];
  }
  function face(rear: boolean) {
    const vertices: number[] = [], uv: number[] = [], colors: number[] = [], indices: number[] = [];
    const stride = columns.length;
    outline.forEach(([y, width], row) => {
      columns.forEach((fraction, col) => {
        const x = width * fraction;
        vertices.push(x, y, kick(y) + (rear ? -9 : 9));
        if (rear) {
          const rim = Math.abs(fraction) >= 0.94 || Math.abs(y) >= 710;
          colors.push(...(rim ? edge : grip).toArray());
          // The rear camera reverses X on the 2048px reference.
          const [sx,sy] = deckPoint(row,fraction,true);
          const dx = 0.76*sx - 0.65*sy, dy = 0.65*sx + 0.76*sy;
          uv.push((1041 - dx*1.02)/2048, 1-(1054 - dy*1.02)/2048);
        }
        if (!row || !col) return;
        const i = row*stride + col;
        indices.push(i-stride-1, i-stride, i, i-stride-1, i, i-1);
      });
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(vertices,3));
    if (rear) {
      geo.setAttribute("uv", new Float32BufferAttribute(uv,2));
      geo.setAttribute("color", new Float32BufferAttribute(colors,3));
    }
    geo.setIndex(rear ? indices.reverse() : indices);
    geo.computeVertexNormals();
    return geo;
  }
  const tape = new Mesh(face(true), back);
  tape.name = "Skateboard Back Artwork";
  group.add(tape);
  const sides: number[] = [];
  for (const side of [-1,1]) {
    for (let i=1; i<outline.length; i++) {
      const [a,wa] = outline[i-1], [b,wb] = outline[i];
      const start = [side*wa,a,kick(a)], end = [side*wb,b,kick(b)];
      for (const [x,y,z] of [start,end]) sides.push(x,y,z-9,x,y,z+9);
    }
  }
  const wall = new BufferGeometry();
  const triangles: number[] = [];
  for (let i=0; i<sides.length/3; i+=4) triangles.push(i,i+1,i+2,i+2,i+1,i+3);
  wall.setAttribute("position", new Float32BufferAttribute(sides,3));
  wall.setIndex(triangles);
  wall.computeVertexNormals();
  const deck = builder();
  deck.add(wall, wood);
  deck.add(face(false), wood, (_x,_y,z,index) => {
    const [x,y] = deckPoint(Math.floor(index/columns.length),columns[index%columns.length],false);
    return frontUV(x,y,z);
  });
  const underside = deck.mesh(front);
  underside.name = "Skateboard underside";
  group.add(underside);

  function cylinder(x: number, y: number, radius: number, length: number, color: string, uv?: UV) {
    add(new CylinderGeometry(radius,radius,length,24).rotateZ(Math.PI/2).translate(x,y,65), color, uv);
  }
  const tire = [[0,-28],[30,-28],[37,-24],[40,-17],[40,17],[37,24],[30,28],[0,28]]
    .map(([radius,offset]) => new Vector2(radius,offset));
  for (const end of [-1,1]) {
    const y = end*504;
    box(ink,[0,y,14],[74,92,10],0,frontUV);
    box(steel,[0,y,38],[38,43,46],0,frontUV);
    cylinder(0,y,12,218,steel,frontUV);
    for (const side of [-1,1]) {
      const rubber = side===end ? "#61988b" : end>0 ? "#e4ac44" : "#efdcb4";
      add(new LatheGeometry(tire,24).rotateZ(Math.PI/2).translate(side*119,y,65),rubber);
      cylinder(side*148,y,15,5,ink);
      cylinder(side*151,y,8,5,steel);
    }
  }
  const hardware = mesh(front);
  hardware.name = "Skateboard trucks and wheels";
  group.add(hardware);
  return group;
}

function backItem(name: string, material: MeshPhongMaterial) {
  const { add, ball, rod, loft, mesh } = builder();
  // Convert coordinates in the original generator frame into body space.
  const pos = (x: number, y: number, z: number): Point => [(x-970)*0.00082,1.127-(y-280)*0.00065,z];
  const art: UV = (x,y) => [(x/0.00082+770)/1500,((1.127-y)/0.00065-20)/1400];
  if (name==="Wings") {
    // Draw in the generator's frame, measuring outwards from the spine.
    // Primaries sweep out to points. The two rows of coverts end in soft lobes.
    for (const side of [-1,1]) {
      const scale = side < 0 ? 1 : 0.91;
      const depth = (x:number) => -0.216 - x*0.00012;
      function feather(layer:number, order:number, tint:string,
        root:number, top:number, bow:number, tip:number, bottom:number, width:number) {
        const long = layer===0;
        const steps = long ? 22 : 15;
        const offset = layer*0.032 + order*0.004;
        const surface = (t:number,u:number,d:number):Point => {
          const a = 1-t;
          const span = long ? Math.sqrt(t)*a*2.6 : Math.sqrt(t*a)*2;
          const center = a*a*root + 2*a*t*bow + t*t*tip;
          const x = scale*(center + span*(width*u + 2*Math.sin(13*t+order)));
          const y = top + (bottom-top)*t + (side>0 ? 34*t-19 : 0);
          return pos(970+side*x,y,depth(x)-offset + d*span*(long ? 0.018 : 0.024));
        };
        // Only the forward half samples the NFT. The back has its own relief and ink.
        loft(tint,steps+1,(i,u,d)=>surface((1+Math.cos(Math.PI*i/steps))/2,side*u,d),
          art,16,true);

        // Taper the pen marks along the curved surface so they follow the feather in profile.
        function stroke(from:number,to:number,u0:number,u1:number,size:number,color:string) {
          const vertices:number[]=[], indices:number[]=[];
          const count = Math.ceil((to-from)*steps)+2;
          for (let i=0;i<=count;i++) {
            const f=i/count, t=from+(to-from)*f;
            const u=u0+(u1-u0)*f;
            const [x,y,z]=surface(t,u,-Math.sqrt(1-u*u));
            const w=size*(0.15+Math.sin(f*Math.PI))*0.00041;
            vertices.push(x-w,y,z-0.0016,x+w,y,z-0.0016);
            const k=2*i;
            if (i) indices.push(k-2,k-1,k,k,k-1,k+1);
          }
          const line=new BufferGeometry();
          line.setAttribute("position",new Float32BufferAttribute(vertices,3));
          line.setIndex(indices);
          line.computeVertexNormals();
          add(line,color);
        }
        const variation = Math.sin(order*7.9+side+layer);
        stroke(0.19,0.99,0.94,0.95,6,ink);
        stroke(0.59+0.1*variation,0.99,-0.92,-0.95,5,ink);
        stroke((long ? 0.38 : 0.22)+0.14*variation,0.87,0.13,-0.12,5,"#b78d42");
        for (let i=0;i<2+variation;i++) {
          const t=0.68+i*0.046;
          stroke(t,t+0.105,0.76,0.42,2.4,ink);
        }
      }

      feather(0,0,"#f7df88",425,507,445,692,1418,110);
      feather(0,1,"#edce75",378,543,401,604,1380,108);
      feather(0,2,"#f9e28c",326,575,341,524,1321,105);
      feather(0,3,"#f1d47b",264,621,278,436,1244,102);
      feather(0,4,"#ffe797",184,672,230,351,1150,99);
      feather(0,5,"#e9cb70",86,726,146,258,1060,94);
      feather(1,0,"#f2d37b",424,501,555,505,947,77);
      feather(1,1,"#ffe693",405,519,465,436,988,82);
      feather(1,2,"#f5d981",360,545,377,354,1008,82);
      feather(1,3,"#ffe693",303,582,284,271,1002,81);
      feather(1,4,"#f1d17a",221,641,198,184,982,79);
      feather(1,5,"#fae18b",146,698,100,99,948,77);
      feather(2,0,"#ffe899",414,488,508,459,768,93);
      feather(2,1,"#f9df89",401,503,397,374,819,102);
      feather(2,2,"#ffe899",350,532,295,287,847,93);
      feather(2,3,"#f8dc81",277,589,190,201,877,88);
      feather(2,4,"#ffe693",194,650,93,113,904,84);
      feather(2,5,"#f5d77d",109,710,24,40,900,63);
    }
  } else {
    ball(ink,[0,0.68,-0.196],[0.052,0.05,0.047]);
  }
  if (name==="Swords") {
    for (const s of [-1,1]) {
      const z = s===1 ? -0.278 : -0.237;
      const point = (x:number,y:number) => pos(967+s*x,y,z);
      rod("#302b2d",point(-364,1442),point(234,640),0.032,art);
      rod("#b2a38b",point(-354,1433),point(-330,1402),0.036,art);
      rod("#252941",point(232,645),point(380,425),0.033,art);
      rod(steel,point(185,596),point(286,675),0.022,art);
      for(let i=0;i<6;i++) ball(brass,point(258+20*i,606-30*i),[0.006,0.007,0.019],art);
    }
    ball("#824c31",[0,0.638,-0.259],[0.053,0.057,0.038]);
    ball(brass,[0,0.638,-0.298],[0.021,0.021,0.007]);
  }
  return mesh(material);
}

function guitar(front: MeshPhongMaterial, rear: MeshPhongMaterial) {
  const face = builder(), back = builder();
  const frontUV: UV = (x,y) => [(x-200)/1500,(-y-300)/1400];
  const rearUV: UV = (x,y) => [1-x/2000,-y/2000];
  // Work in the generator frame, with up along positive Y. Each carved
  // piece has two independent painted caps and a continuous bevelled rim.
  function carve(shape: Shape, color: string, depth: number, bevel: number, reverse = rearUV) {
    const solid = new ExtrudeGeometry(shape, {
      depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 12,
    }).translate(0,0,-depth/2);
    const { position, normal } = solid.attributes;
    const caps = [[],[]] as number[][];
    for (let i=0; i<position.count; i+=3) {
      const cap = caps[position.getZ(i)+position.getZ(i+1)+position.getZ(i+2)<0 ? 1 : 0];
      cap.push(i,i+1,i+2);
    }
    for (const side of [0,1]) {
      const surface = new BufferGeometry();
      surface.setAttribute("position",position);
      surface.setAttribute("normal",normal);
      surface.setIndex(caps[side]);
      (side ? back : face).add(surface,color,side ? reverse : frontUV);
      surface.dispose();
    }
    solid.dispose();
  }

  const body = new Shape();
  body.moveTo(1050,-1092);
  body.bezierCurveTo(1070,-1050,1162,-1148,1231,-1142);
  body.bezierCurveTo(1296,-1137,1308,-1087,1342,-1097);
  body.bezierCurveTo(1376,-1110,1319,-1191,1372,-1254);
  body.bezierCurveTo(1470,-1302,1551,-1342,1511,-1450);
  body.bezierCurveTo(1480,-1546,1351,-1630,1287,-1603);
  body.bezierCurveTo(1188,-1572,1187,-1455,1142,-1400);
  body.bezierCurveTo(1103,-1354,1037,-1363,1019,-1315);
  body.bezierCurveTo(1002,-1274,1099,-1320,1111,-1254);
  body.bezierCurveTo(1124,-1199,1025,-1131,1050,-1092);
  carve(body,"#a73a35",58,7);

  const neck = new Shape();
  neck.moveTo(592,-613);
  neck.lineTo(640,-575);
  neck.lineTo(1196,-1200);
  neck.lineTo(1123,-1260);
  neck.closePath();
  carve(neck,"#c28949",33,3);

  const head = new Shape();
  head.moveTo(598,-620);
  head.bezierCurveTo(580,-610,568,-620,560,-595);
  head.lineTo(503,-432);
  head.bezierCurveTo(483,-371,577,-363,562,-431);
  head.bezierCurveTo(551,-464,633,-491,635,-519);
  head.quadraticCurveTo(630,-556,645,-580);
  head.closePath();
  // The reverse drawing angles the row of tuners toward the upper edge.
  // Register it at the rounded tip, the nut and the first tuning post.
  carve(head,"#ce934e",26,3,(x,y) => {
    const dx=x-532, dy=-y-414;
    return [(1530-0.86*dy-0.08*dx)/2000,(467+0.69*dx+0.36*dy)/2000];
  });
  for(let i=0;i<6;i++) {
    const x=518+i*11, y=-437-i*29;
    face.rod(steel,[x,y,0],[x-30,y-10,0],7);
    face.ball("#899197",[x-32,y-10,0],[10,12,8],frontUV);
    face.ball(brass,[x,y,17],[7,7,3],frontUV);
  }

  // Complete the neck hidden by the sheet in both source layers.
  const at = (t:number, lateral:number, z:number):Point =>
    [616+544*t+0.77*lateral,-594-636*t+0.64*lateral,z];
  face.add(new ExtrudeGeometry(neck,{depth:3,bevelEnabled:false}).translate(0,0,17),
    "#56402d",frontUV);
  for(let i=0;i<21;i++) {
    const t=i/22;
    const half=30+15*t;
    face.rod(steel,at(t,-half,21),at(t,half,21),2.5,frontUV);
  }
  for(let i=0;i<6;i++) {
    const lane=i-2.5;
    face.rod("#ebd8ad",at(0,lane*8,23),at(1,lane*12,23),1.4,frontUV);
  }
  back.rod("#663c24",at(0.16,0,-18),at(0.91,0,-18),8,rearUV);
  back.box("#c4b18e",[1120,-1184,-38],[89,102,6],0.71);
  for(const x of [-1,1]) for(const y of [-1,1]) {
    back.ball(ink,[1120+x*25-y*26,-1184+x*21+y*30,-42],[4,4,2]);
  }
  const group = new Group();
  group.name = "Guitar";
  group.scale.set(0.00082,0.00065,0.00082);
  group.position.set(-970*0.00082,1.127+280*0.00065,-0.265);
  const strings = face.mesh(front), shell = back.mesh(rear);
  strings.name = "Guitar front";
  shell.name = "Guitar rear";
  group.add(strings,shell);
  return group;
}

function backpackArt() {
  // The two drawings have different silhouettes. Only show each from its own side.
  const material = new MeshPhongMaterial({
    alphaTest: 0.36, visible: false, emissive: "#ffffff", emissiveIntensity: 0.35,
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>",
      "totalEmissiveRadiance *= diffuseColor.rgb;");
  };
  return material;
}

function backpack(front: MeshPhongMaterial, rear: MeshPhongMaterial) {
  const group = new Group();
  group.name = "Backpack";
  // Keep the aerials clear of the wider hood, scaling around the mounting point.
  group.scale.set(1.16,1.16,1);
  group.position.y = 0.68*(1-group.scale.y);
  // In the rear view, screen right points toward negative local X.
  const point = (u: number, v: number, z: number): Point =>
    [(990-u)*0.00078, 1.127-(v-280)*0.00065, z];
  const { box, loft, mesh, ball, rod, add } = builder();
  box("#233980", point(990,1010,-0.244), [0.227,0.272,0.118]);
  ball("#273c85",point(993,858,-0.298),[0.064,0.056,0.04]);
  const tanks = [[768,-0.072],[1202,0.099]];
  // The generator front layer is cropped at (200,300). Project it on the
  // solid tanks, with blue paint filling the areas hidden by the 2D sheet.
  const frontUV: UV = (x,y) => [(x/0.00082+770)/1500,((1.127-y)/0.00065-20)/1400];
  for (const [cx, tilt] of tanks) {
    const s = Math.sign(990-cx);
    const ring = (v: number, radius: number, depth: number, x: number, z: number) =>
      point(cx + (v-940)*tilt + radius*x, v, -0.24 + depth*z);
    const rows = [[1390,0,0],[1385,72,0.049],[1300,58,0.045],[1260,81,0.059],
      [1200,107,0.07],[760,95,0.07],[690,81,0.06],[653,52,0.04],[645,0,0]];
    loft("#293e91",rows.length,(i,x,z) => ring(rows[i][0],rows[i][1],rows[i][2],x,z),frontUV);
    for (const v of [940,1090,1280]) {
      const r = v===1280 ? 73 : 108;
      loft("#78777e",4,(i,x,z) => ring(v+[25,20,-20,-25][i],i===0||i===3?r-14:r,
        (i===0||i===3?0.064:0.074)*r/108,x,z));
    }

    // Connect the aerial, coiled tubing and sparks to the same tank in every view.
    const at = (x:number,v:number,z=-0.24):Point => [s*x,point(990,v,z)[1],z];
    const base = s>0 ? 0.168 : 0.19;
    const top = s>0 ? 470 : 510;
    box("#243981",at(base,661),[0.066,0.048,0.062]);
    const wire = [at(base,646),at(base+0.008,604),at(base-0.005,587),
      at(base+0.014,566),at(base+0.022,top)];
    for(let i=1;i<wire.length;i++) rod("#525865",wire[i-1],wire[i],0.009);
    ball("#626977",wire[4],[0.014,0.017,0.014]);
    const bolt = (path:Point[]) => {
      for(let i=1;i<path.length;i++) rod("#ffe52d",path[i-1],path[i],0.0045);
    };
    bolt([wire[4],at(base+0.001,top-12),at(base-0.009,top-66),
      at(base-0.025,top-25),at(base-0.039,top-79),at(base-0.059,top-56),at(base-0.078,top-82)]);
    bolt([at(0.225,748),at(0.262,689),at(0.269,721),at(0.3,658)]);
    const hose = new CatmullRomCurve3([at(0.203,758),at(0.268,795,-0.225),
      at(0.286,879,-0.23),at(0.273,969,-0.251),at(0.216,1000,-0.25)].map(p => new Vector3(...p)));
    add(new TubeGeometry(hose,24,0.011,8,false),"#535563");
    for(let i=1;i<14;i++){
      const t=i/14;
      const rib = new CylinderGeometry(0.0118,0.0118,0.0025,8);
      rib.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,1,0),hose.getTangentAt(t)));
      add(rib.translate(...hose.getPointAt(t).toArray()),ink);
    }

    // Ribbed nozzles and tapered, swept jets stay attached in profile.
    const start = Math.abs(ring(1380,0,0,0,0)[0]);
    const nozzle = [[1450,0],[1445,0.051],[1429,0.055],[1380,0.057],[1340,0.041],[1338,0]];
    loft("#253d8d",nozzle.length,(i,x,z)=>{
      const [v,r]=nozzle[i];
      return at(start+(v-1340)*0.00031+r*x,v,-0.24+r*z);
    });
    for(let i=0;i<14;i++){
      const a=i*Math.PI/7;
      rod(ink,at(start+0.014+0.057*Math.cos(a),1384,-0.24+0.057*Math.sin(a)),
        at(start+0.03+0.054*Math.cos(a),1437,-0.24+0.054*Math.sin(a)),0.0028);
    }
    const tip = s<0 ? 1750 : 1650;
    const jet = [[1,0],[0.56,0.02],[0.34,0.033],[0,0.039],[-0.08,0]];
    loft("#ff881f",jet.length,(i,x,z)=>{
      const [t,r]=jet[i];
      return at(start+0.03+0.078*t+r*x,1440+t*(tip-1440),-0.24+r*z);
    },(x,y)=>{
      const t=((1.127-y)/0.00065+280-1440)/(tip-1440);
      const dx=(Math.abs(x)-start-0.03-0.078*t)*1150;
      return [((s<0 ? 695-59*t : 1313+71*t)+s*dx-200)/1500,(1100+t*(s<0?214:120))/1400];
    });
    bolt([at(start+0.076,1460),at(start+0.096,1488),at(start+0.08,1500),
      at(start+0.105,1532),at(start+0.117,1600),at(start+0.099,1585),
      at(start+0.128,1640),at(start+0.115,1628)]);
  }
  group.add(mesh(front));

  // Fit the illustration over both cylinders and the raised pressure dial.
  const wrap = new PlaneGeometry(1,1,80,96);
  const { position, uv } = wrap.attributes;
  for (let i=0; i<position.count; i++) {
    const u = 640 + uv.getX(i)*690, v = 1370 - uv.getY(i)*735;
    const dial = Math.hypot(u-993,v-858);
    let depth = (0.065 + 0.035 * (1-MathUtils.smoothstep(dial,50,65)))
      * (1-MathUtils.smoothstep(Math.abs(u-990),114,180));
    for (const [cx, tilt] of tanks) {
      const dx = (u-cx-(v-940)*tilt)/116;
      depth = Math.max(depth, 0.084*Math.sqrt(Math.max(0,1-dx*dx)));
    }
    const edge = Math.min(v-615,1390-v,u-640,1330-u);
    position.setXYZ(i,...point(u,v,-0.24-depth*MathUtils.smoothstep(edge,0,75)));
    uv.setXY(i,u/2000,1-v/2000);
  }
  wrap.computeVertexNormals();
  const cover = new Mesh(wrap,rear);
  cover.name = "Backpack rear artwork";
  group.add(cover);
  return group;
}

export function createEquipment(shoe: string, color: string, back?: string) {
  const footwear = paint(0.65);
  const detailed = shoe === "Outside Clothes" || shoe === "All Hallows Eve";
  const leather = bootLeather(shoe);
  if (leather) footwear.defines = { BOOT_ART: 1 };
  const base = "/ghost-shoes/"+slug(shoe);
  const layers = [{ material: footwear, url: leather?.url ?? base+(detailed ? "-boot.svg" : ".webp") }];
  const tread = detailed ? paint(0.35) : undefined;
  if (tread) layers.push({ material: tread, url: base+"-tread.webp" });
  const group = new Group();
  if (back) {
    const material = paint();
    layers.push({ material, url: "/ghost-backs/"+slug(back)+".webp" });
    if (back === "Skateboard") {
      const grip = paint(1, true);
      layers.push({ material: grip, url: "/ghost-backs/skateboard-back.webp" });
      group.add(skateboard(material, grip));
    } else if (back === "Backpack") {
      const rear = backpackArt();
      layers.push({ material: rear, url: "/ghost-backs/backpack-back.webp" });
      group.add(backpack(material, rear));
    } else if (back === "Guitar") {
      const rear = paint();
      layers.push({ material: rear, url: "/ghost-backs/guitar-back.webp" });
      group.add(guitar(material,rear));
    } else group.add(backItem(back, material));
  }
  return { group, layers, boot: (side:number) => boot(side,shoe,color,footwear,leather,tread) };
}
