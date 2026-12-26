import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Quaternion, TubeGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  LatheGeometry, MathUtils, Mesh, MeshPhongMaterial, PlaneGeometry, SphereGeometry, Vector2, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyInkOutline } from "./ammons-ink";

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
          const dx = 0.76*x - 0.65*y, dy = 0.65*x + 0.76*y;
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
  deck.add(face(false), wood, frontUV);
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
  const { box, ball, rod, loft, mesh } = builder();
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
  return mesh(material);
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
  const layers = [{ material: footwear, url: "/ghost-shoes/"+slug(shoe)+".webp" }];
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
    } else group.add(backItem(back, material));
  }
  return { group, layers, boot: (side:number) => boot(side,shoe,color,footwear) };
}
