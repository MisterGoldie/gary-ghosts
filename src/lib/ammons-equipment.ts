import {
  BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group,
  Mesh, MeshPhongMaterial, SphereGeometry, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyInkOutline } from "./ammons-ink";

type Point = [number, number, number];
type UV = (x: number, y: number, z: number) => [number, number];
const ink = "#221b24", brass = "#efb946", steel = "#a19c97";
const slug = (value: string) => value.toLowerCase().replaceAll(" ", "-");

// The generator paints only exposed parts. Use the artwork wherever it has
// coverage, and the sculpt's own colors for surfaces hidden in the original.
function paint(wobbleScale = 1) {
  const material = new MeshPhongMaterial({ vertexColors: true, side: DoubleSide, specular: "#202020" });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "")
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        #ifdef USE_MAP
          vec4 art = texture2D(map, vMapUv);
          if (vMapUv.x > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, art.rgb, art.a);
        #endif
      `).replace("#include <opaque_fragment>", `
        outgoingLight = outgoingLight * 0.8 + diffuseColor.rgb * 0.38;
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
  function add(shape: BufferGeometry, tint: string, project?: UV) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    const p = geo.attributes.position, rgb = new Color(tint);
    const colors: number[] = [], uv: number[] = [];
    for (let i = 0; i < p.count; i++) {
      colors.push(rgb.r, rgb.g, rgb.b);
      const [u,v] = project ? project(p.getX(i), p.getY(i), p.getZ(i)) : [0,0];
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
  function loft(color: string, rows: number, sample: (row: number, x: number, z: number) => Point, uv?: UV) {
    const vertices: number[] = [], indices: number[] = [];
    const sides = 36;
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
    add(geo,color,uv);
  }
  return { box, ball, rod, loft, mesh: (mat: MeshPhongMaterial) => new Mesh(mergeGeometries(parts),mat) };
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
    return mesh(material);
  }
  return { material, url, leg };
}

function boot(side: number, name: string, color: string, material: MeshPhongMaterial) {
  const { box, rod, loft, mesh } = builder();
  const lights = name === "Light Ups";
  const dark = name === "Bred" || name === "Army";
  const sole = lights ? "#87ffee" : name === "Bred" ? "#871322" : name === "Outside Clothes" ? "#568fc0" :
    name === "White N Grey" ? "#aba7a5" : new Color(color).multiplyScalar(0.39).getStyle();
  // Rows run up from the sole. The elongated toe tapers into the ankle.
  const rows = [
    [-0.361,0,0.05,0],[-0.36,0.082,0.054,0.131],[-0.348,0.091,0.057,0.144],
    [-0.32,0.092,0.056,0.145],[-0.313,0.087,0.057,0.14],[-0.29,0.086,0.054,0.136],
    [-0.271,0.081,0.047,0.126],[-0.26,0.076,0.022,0.101],[-0.237,0.071,0.005,0.082],
    [-0.205,0.07,0,0.076],[-0.176,0.074,0,0.076],[-0.172,0.054,0,0.055],[-0.21,0.041,0,0.041],
  ];
  const project: UV = (x,y,z) => {
    const height = (y+0.36)/0.19;
    const toe = (z+0.087)/0.29;
    const along = 0.05 + toe*0.89 + side*x*0.65;
    const px = lights ? (side<0 ? 297-265*along : 376+265*along) : (side<0 ? 277-240*along : 345+240*along);
    const py = (lights ? 203 : 196) + 55*toe - height*(lights ? 171 : 184);
    return [px/(lights ? 690 : 630),py/300];
  };
  function section(start: number, end: number, tint: string) {
    loft(tint,end-start+1,(j,x,z) => {
      const [y,w,center,length] = rows[j+start];
      return [x*w,y,center+z*length];
    },project);
  }
  section(0,3,sole);
  section(3,12,color);
  for (let i=0;i<6;i++) box(sole,[0,-0.362,-0.05+i*0.04],[i===0||i===5 ? 0.095 : 0.134,0.014,0.023]);
  if (!lights) for (const s of [-1,1]) {
    rod(ink,[s*0.041,-0.18,0.062],[s*0.045,-0.256,0.106],0.007);
    for (let j=0;j<4;j++) {
      const y=-0.19-j*0.018, z=0.069+j*0.01;
      rod(dark ? ink : "#e8ddc7",[s*0.037,y,z],[-s*0.037,y-0.015,z+0.01],lights ? 0.013 : 0.004);
    }
  }
  box(ink,[0,-0.183,-0.076],[0.023,0.047,0.009]);
  if (name==="All Hallows Eve") {
    rod(ink,[side*0.05,-0.18,0.026],[side*0.095,-0.234,0.055],0.004);
    box("#91caed",[side*0.093,-0.242,0.055],[0.053,0.025,0.006],side*0.4);
  }
  return mesh(material);
}

function backItem(name: string, material: MeshPhongMaterial, skateboardBackMaterial?: MeshPhongMaterial) {
  const { box, ball, rod, loft, mesh } = builder();
  let skateboardBack: Mesh | undefined;
  // Convert coordinates in the original generator frame into body space.
  const pos = (x: number, y: number, z: number): Point => [(x-970)*0.00082,1.127-(y-280)*0.00065,z];
  const art: UV = (x,y) => [(x/0.00082+770)/1500,((1.127-y)/0.00065-20)/1400];
  ball(name==="Wings" ? "#d9ac54" : ink,[0,0.68,-0.196],[0.052,0.05,0.047]);
  function profile(color: string, z: number, rows: number[][], bend=0) {
    loft(color,rows.length,(i,x,d) => {
      const [y,l,r,depth] = rows[rows.length-1-i];
      const px = (l+r+(r-l)*x)/2;
      return pos(px,y,z+d*depth+bend*Math.abs(px-970)/680);
    },art);
  }
  if (name==="Wings") {
    const feather = "#edcf79";
    profile(feather,-0.21,[[490,536,536,0],[516,445,630,0.044],[602,414,766,0.071],
      [710,395,860,0.083],[870,393,892,0.078],[1000,382,747,0.06],[1130,370,671,0.046],
      [1250,344,537,0.033],[1360,301,408,0.017],[1420,275,275,0]],-0.085);
    profile(feather,-0.21,[[465,1310,1310,0],[510,1228,1370,0.041],[611,1115,1417,0.062],
      [760,1025,1428,0.072],[898,1030,1436,0.065],[1060,1141,1463,0.05],[1210,1293,1509,0.03],
      [1366,1465,1550,0.014],[1440,1600,1600,0]],-0.085);
    for(const s of [-1,1]) {
      rod("#be903f",[0,0.74,-0.204],[s*0.245,0.873,-0.239],0.063);
      for(let j=0;j<7;j++) {
        const x=s*(0.039+j*0.043);
        ball("#fadc89",[x,0.702+0.04*Math.sin(j*0.56),-0.264-j*0.008],[0.043,0.071+j*0.008,0.025],art);
      }
    }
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
  if (name==="Guitar") {
    profile("#ac3d38",-0.247,[[1070,1095,1095,0],[1106,1042,1153,0.018],[1140,1032,1358,0.041],
      [1210,1048,1470,0.045],[1300,1011,1522,0.048],[1390,1134,1512,0.048],[1490,1190,1452,0.04],
      [1580,1248,1382,0.025],[1610,1311,1311,0]]);
    rod("#654126",pos(566,463,-0.255),pos(1315,1330,-0.255),0.051,art);
    profile("#bc813b",-0.257,[[384,558,558,0],[413,521,572,0.018],[500,526,630,0.023],
      [583,552,644,0.025],[623,583,660,0.019],[640,627,627,0]]);
    for(let i=0;i<6;i++) ball(steel,pos(495+i*10,447+i*31,-0.26),[0.013,0.013,0.016],art);
    for(let i=0;i<15;i++) rod(steel,pos(638+i*36,612+i*42,-0.282),pos(676+i*36,570+i*42,-0.282),0.003);
    for(let i=-2;i<=2;i++) rod("#eed49c",pos(581+i*8,502,-0.295),pos(1321+i*8,1350,-0.295),0.0016);
  }
  if (name==="Skateboard") {
    const deck = "#b37a3e";
    const rows = [[458,597,597,0],[480,543,655,0.015],[565,499,739,0.027],[658,522,798,0.029],
      [785,597,889,0.028],[1100,889,1162,0.028],[1340,1094,1399,0.028],[1462,1188,1468,0.035],
      [1551,1259,1421,0.026],[1588,1340,1340,0]];
    profile(deck,-0.248,rows);
    if (skateboardBackMaterial) {
      const across = 32, stride = across + 1;
      const vertices: number[] = [], uvs: number[] = [], indices: number[] = [];
      rows.forEach(([y,left,right,depth], row) => {
        for (let column=0; column<=across; column++) {
          const acrossDeck = 2*column/across-1;
          const backCurve = -Math.sqrt(Math.max(0,1-acrossDeck*acrossDeck));
          const x = (left+right+(right-left)*acrossDeck)/2;
          const [px,py,pz] = pos(x,y,-0.248+depth*backCurve-0.0006);
          vertices.push(px,py,pz);
          uvs.push(column/across,1-row/(rows.length-1));
          if (!row || column===across) continue;
          const a = (row-1)*stride+column, b = row*stride+column;
          indices.push(a,b,a+1,b,b+1,a+1);
        }
      });
      const geometry = new BufferGeometry();
      geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
      geometry.setAttribute("uv",new Float32BufferAttribute(uvs,2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      skateboardBack = new Mesh(geometry,skateboardBackMaterial);
      skateboardBack.name = "Skateboard Back Artwork";
    }
    for(const [x,y] of [[651,656],[1321,1380]]) {
      rod(steel,pos(x-92,y+68,-0.294),pos(x+92,y-68,-0.294),0.026,art);
      for(const side of [-1,1]) ball(side===1 ? "#318877" : brass,pos(x+side*96,y-side*68,-0.296),[0.033,0.034,0.038],art);
    }
    for(const dy of [-0.046,0,0.046]) box("#6f3925",[0,0.65+dy,-0.278],[0.164,0.011,0.005],0.76);
  }
  if (name==="Backpack") {
    box("#2c4485",[0,0.638,-0.236],[0.384,0.424,0.123]);
    box("#18204d",[0,0.63,-0.308],[0.216,0.282,0.035]);
    for (const x of [-0.088,0.088]) for (const y of [0.508,0.754]) {
      ball(steel,[x,y,-0.327],[0.008,0.008,0.004]);
    }
    for(let i=0;i<6;i++) box(steel,[0,0.544+i*0.031,-0.328],[0.146,0.011,0.006]);
    for(const s of [-1,1]) {
      const x=s<0 ? 710 : 1217;
      box("#354fac",pos(x,975,-0.231),[0.09,0.49,0.15],0,art);
      for(const y of [645,1322]) box("#182652",pos(x,y,-0.232),[0.098,0.039,0.16],0,art);
      rod(steel,pos(x,634,-0.25),pos(x-s*15,493,-0.25),0.012,art);
      ball(steel,pos(x-s*15,493,-0.25),[0.017,0.022,0.017],art);
      profile("#ff931c",-0.272,[[1320,x-45,x+45,0.039],[1390,x-39,x+32,0.029],
        [1460,x+s*26-21,x+s*26+21,0.018],[s<0 ? 1618 : 1512,x+s*71,x+s*71,0]]);
      const hose=pos(x+s*88,932,-0.237);
      rod(ink,pos(x,719,-0.237),hose,0.03,art);
      rod(ink,hose,pos(x,1174,-0.237),0.03,art);
    }
  }
  const item = mesh(material);
  if (!skateboardBack) return item;
  const combined = new Group();
  combined.add(item,skateboardBack);
  return combined;
}

export function createEquipment(shoe: string, color: string, back?: string) {
  const footwear = paint(0.65);
  const layers = [{ material: footwear, url: "/ghost-shoes/"+slug(shoe)+".webp" }];
  const group = new Group();
  if (back) {
    const material = paint();
    const skateboardBackMaterial = back==="Skateboard" ? paint() : undefined;
    layers.push({ material, url: "/ghost-backs/"+slug(back)+".webp" });
    if (skateboardBackMaterial) {
      skateboardBackMaterial.visible = false;
      layers.push({ material: skateboardBackMaterial, url: "/ghost-backs/skateboard-back.webp" });
    }
    group.add(backItem(back,material,skateboardBackMaterial));
  }
  return { group, layers, boot: (side:number) => boot(side,shoe,color,footwear) };
}
