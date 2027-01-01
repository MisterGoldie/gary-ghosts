import { BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Float32BufferAttribute, Group, MathUtils, Mesh, MeshPhongMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from "three";

import { crownOffsetAt, crownRadiusAt } from "./sheet";
import { applyInkOutline } from "./ink";
import { spring } from "./motion";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Point = [number, number, number];
type Vertex = [x: number, y: number, z: number, u: number, v: number];
type Section = [row: number, left: number, right: number, radius: number];

// Grow locks from the fitted surface. The cuff follows the sloped band,
// while the pom uses radial normals to preserve its round silhouette.
function santaFur(core: BufferGeometry, sides: number, part: "cuff" | "pom") {
  const cuff = part==="cuff";
  const surface = core.attributes.position;
  const rows = surface.count/(sides+1)-1;
  const center = new Vector3();
  core.computeBoundingBox();
  core.boundingBox!.getCenter(center);
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const root = new Vector3(), n = new Vector3(), tangent = new Vector3(), across = new Vector3();
  const up = new Vector3(0,1,0), v = new Vector3();
  const shadow = new Color("#bca68c"), cream = new Color("#f4e5cd"), tint = new Color();
  let seed = 144;
  const random = () => (seed=seed*16807%2147483647)/2147483647;
  for (let row=1;row<rows;row++) {
    const edge = cuff && (row===1 || row===rows-1);
    const count = cuff ? (edge ? 104 : 42) : Math.ceil(27*Math.sin(Math.PI*row/rows));
    for (let j=0;j<count;j++) {
      const sample = (j+random())*sides/count;
      const i = row*(sides+1)+Math.floor(sample);
      root.fromBufferAttribute(surface,i);
      if (cuff) {
        root.lerp(v.fromBufferAttribute(surface,i+1),sample%1);
        // Fan the top seam up and the bottom seam down, keeping the
        // illustrated center of the trim sparsely covered.
        n.set(root.x,edge ? (row===1 ? .22 : -.18) : 0,root.z/(.88*.88)).normalize();
      } else {
        n.subVectors(root,center).normalize();
        if (n.y>.67 && n.x<.05 || Math.abs(n.z)>.8 && random()<.78) continue;
      }
      tangent.crossVectors(n,up).normalize();
      across.crossVectors(n,tangent);
      const fine = random()<.36;
      const width = fine ? .0011 : .0024+random()*.0026;
      const length = .004+random()*(fine ? .009 : .006);
      const sweep = (random()-.5)*.012;
      const fall = (.003+random()*.008)*(edge && row===1 ? -.65 : 1);
      const shade = random()*.28;
      const base = positions.length/3;
      // Two oval rings taper to a swept tip. Sink the first into the coat.
      for (let k=0;k<9;k++) {
        const t = k<4 ? 0 : k<8 ? .55 : 1;
        const a = k*Math.PI/2;
        const r = width*(1-t*t);
        v.copy(root).addScaledVector(n,t*length-.002*(1-t))
          .addScaledVector(tangent,sweep*t*t+r*Math.cos(a))
          .addScaledVector(across,fall*t+.65*r*Math.sin(a));
        positions.push(v.x,v.y,v.z);
        if (cuff) v.copy(n);
        else v.sub(center).normalize();
        normals.push(v.x,v.y,v.z);
        tint.copy(shadow).lerp(cream,.12+shade+.56*t);
        colors.push(tint.r,tint.g,tint.b);
      }
      for (let k=0;k<4;k++) {
        const a=base+k,b=base+(k+1)%4;
        indices.push(a,b,a+4,b,b+4,a+4,a+4,b+4,base+8);
      }
    }
  }
  const fur = new BufferGeometry();
  fur.setAttribute("position",new Float32BufferAttribute(positions,3));
  fur.setAttribute("normal",new Float32BufferAttribute(normals,3));
  fur.setAttribute("color",new Float32BufferAttribute(colors,3));
  fur.setIndex(indices);
  return fur;
}

// A tapered ink stroke with a round cross-section stays visible from either side.
function fineStrands(paths: Point[][], radius: number) {
  const tubes = paths.map(points => {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
    const segments = 12, sides = 5;
    const tube = new TubeGeometry(curve,segments,radius,sides);
    const pos = tube.attributes.position;
    const center = new Vector3(), vertex = new Vector3();
    for (let row=0;row<=segments;row++) {
      const t = row/segments;
      curve.getPointAt(t,center);
      for (let j=0;j<=sides;j++) {
        const i = row*(sides+1)+j;
        vertex.fromBufferAttribute(pos,i).lerp(center,.9*t*t);
        pos.setXYZ(i,vertex.x,vertex.y,vertex.z);
      }
    }
    return tube;
  });
  const geometry = mergeGeometries(tubes);
  tubes.forEach(tube => tube.dispose());
  return geometry;
}

// Round the traced contours between samples without moving the original landmarks.
function contour(rows: number[][], j: number) {
  const i = Math.floor(j / 3), t = (j % 3) / 3;
  if (!t) return rows[i];
  return rows[i].map((b, k) => {
    const a = rows[Math.max(0, i - 1)][k], c = rows[i + 1][k];
    const d = rows[Math.min(rows.length - 1, i + 2)][k];
    return b + 0.5*t*(c-a + t*(2*a-5*b+4*c-d + t*(3*(b-c)+d-a)));
  });
}

// Keep distinct UVs on either side of a join, but share the lighting normal.
// The texture fades into the local pigment where projection stretches the ink.
function rounded(geometry: BufferGeometry, sides: number, pigment: string,
  half = false, mate?: BufferGeometry) {
  const tint = new Color(pigment);
  const stride = sides + 1;
  const normals = geometry.attributes.normal;
  const profile = new Float32BufferAttribute(new Float32Array(normals.count * 4), 4);
  const sum = new Vector3(), v = new Vector3();
  for (let i = 0; i < normals.count; i++) {
    const angle = (i % stride) / sides * Math.PI * (half ? 1 : 2);
    const facing = Math.abs(half ? Math.sin(angle) : Math.cos(angle));
    profile.setXYZW(i, 1 - MathUtils.smoothstep(facing, 0.05, 0.54), tint.r, tint.g, tint.b);
  }
  geometry.setAttribute("profile", profile);
  for (let start = 0; start < normals.count; start += stride) {
    const p = geometry.attributes.position;
    const pole = v.fromBufferAttribute(p, start).distanceToSquared(
      sum.fromBufferAttribute(p, start + sides / 2)) < 1e-14;
    // A collapsed ring is a single point. Avoid a pinwheel of alternating
    // artwork and side color across its triangles.
    if (pole) {
      for (let k = start; k < start + stride; k++) profile.setX(k, 1);
    }
    if (half && !mate) continue;
    const other = mate?.attributes.normal ?? normals;
    if (pole) {
      sum.set(0, 0, 0);
      for (let k = start; k < start + stride; k++) {
        sum.add(v.fromBufferAttribute(normals, k));
        if (mate) sum.add(v.fromBufferAttribute(other, k));
      }
      sum.normalize();
      for (let k = start; k < start + stride; k++) {
        normals.setXYZ(k, sum.x, sum.y, sum.z);
        other.setXYZ(k, sum.x, sum.y, sum.z);
      }
    } else {
      for (const offset of mate ? [0, sides] : [0]) {
        const a = start + offset, b = start + sides - offset;
        sum.fromBufferAttribute(normals, a).add(v.fromBufferAttribute(other, b)).normalize();
        normals.setXYZ(a, sum.x, sum.y, sum.z);
        other.setXYZ(b, sum.x, sum.y, sum.z);
      }
    }
  }
  return geometry;
}

function surface(rows: number, sides: number, sample: (row: number, t: number) => Vertex) {
  const vertices: number[] = [], uv: number[] = [], indices: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i <= sides; i++) {
      const [x, y, z, u, v] = sample(j, i / sides);
      vertices.push(x, y, z);
      uv.push(u, 1 - v);
      const k = vertices.length / 3 - 1;
      if (i && j) indices.push(k - sides - 2, k - 1, k, k - sides - 2, k, k - sides - 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// The source drawings cut each cloth patch off at the silhouette. Join
// the two halves inside the cloth, keeping the stitches on the outer edges.
function joinPatch(mesh: Mesh, sides: number, direction: number, width: number, height: number,
  top: number, bottom: number, center: (row: number) => number, span: number, fullWrap = false) {
  const { uv, profile } = mesh.geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    const angle = 2*Math.PI*((i % (sides+1))/sides - 0.5);
    if (direction*Math.sin(angle) < 0) continue;
    const row = (1-uv.getY(i))*height;
    const depth = Math.abs(Math.cos(angle));
    const blend = (1-MathUtils.smoothstep(depth,0.38,0.72))
      * MathUtils.smoothstep(row,top-15,top) * (1-MathUtils.smoothstep(row,bottom,bottom+15));
    // Start at the original centerline and advance continuously around
    // the tail. A fixed offset here folded the UVs back over the center.
    const x = fullWrap
      ? MathUtils.lerp(center(row), uv.getX(i-i%(sides+1)+sides/2)*width, depth)
      : center(row) - direction*span*depth;
    // Do not fold the sampled edge back over the stitches on the wide tail.
    const wrap = fullWrap ? MathUtils.smoothstep(row,top-25,top)
      * (1-MathUtils.smoothstep(row,bottom,bottom+25)) : blend;
    uv.setX(i,MathUtils.lerp(uv.getX(i),x/width,wrap));
    profile.setX(i,profile.getX(i)*(1-blend));
  }
}

export function createHeadwear(look: Record<string, string>) {
  const group = new Group();
  const layers: { url: string; material: MeshPhongMaterial }[] = [];
  const materials = new Map<string, MeshPhongMaterial>();
  const pi = Math.PI;
  const hairMotion: { pivot: Group; side: number; angle: Vector3; speed: Vector3 }[] = [];
  function hairPivot(side: number, at: Point) {
    const pivot = new Group();
    pivot.position.set(...at);
    group.add(pivot);
    hairMotion.push({ pivot, side, angle: new Vector3(), speed: new Vector3() });
    return (part: Mesh) => {
      part.position.sub(pivot.position);
      pivot.add(part);
    };
  }
  let santaHatFlop: Group | undefined;
  let flopX = 0, flopY = 0, flopZ = 0;
  let flopVelocityX = 0, flopVelocityY = 0, flopVelocityZ = 0;
  function finish(color: string, name?: string) {
    const key = name ?? color;
    const cached = materials.get(key);
    if (cached) return cached;
    const hair = key === "Afro Puffs" || key === "Pigtails";
    const metal = key === "Halo" || key === "Antennae" || key === "#4b4d51";
    const fabric = key === "Santa Hat" || key === "Ski Mask" || key === "Baseball Cap" || key.endsWith("Headband");
    const material = new MeshPhongMaterial({
      color, side: DoubleSide,
      specular: metal ? "#86847d" : hair ? "#463328" : fabric ? "#161311" : "#282422",
      shininess: metal ? 68 : hair ? 25 : fabric ? 7 : 18,
      alphaTest: name === "Santa Hat" ? 0.25 : 0,
    });
    if (hair) material.defines = { HAIR_FIBERS: 1 };
    if (fabric || key === "#fffaf2") material.defines = { SOFT_FABRIC: 1 };
    const curls = name === "Afro Puffs";
    const smooth = curls || ["Dumbo Ears", "Dumbo Ears Back", "Pigtails", "Santa Hat", "Baseball Cap"].includes(key);
    material.customProgramCacheKey = () => curls ? "curl-profile" : name === "Santa Hat" ? "santa-profile" : smooth ? "round-profile" : "headwear";
    material.onBeforeCompile = shader => {
      if (smooth) {
        shader.vertexShader = "attribute vec4 profile; varying vec4 vProfile;\n" + shader.vertexShader
          .replace("#include <begin_vertex>", "#include <begin_vertex>\n vProfile = profile;");
        shader.fragmentShader = "varying vec4 vProfile;\n" + shader.fragmentShader;
      }
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #ifdef USE_MAP
          vec4 art = texture2D(map, vMapUv);
          ${name === "Santa Hat"
            ? "diffuseColor.rgb = art.rgb;\n          diffuseColor.a *= art.a;"
            : "diffuseColor.rgb = mix(diffuseColor.rgb, art.rgb, art.a);"}
          ${curls ? `vec4 curl = texture2D(map, vProfile.yz);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuse, curl.rgb, curl.a), vProfile.x);`
          : smooth ? `diffuseColor.rgb = mix(diffuseColor.rgb, vProfile.yzw, vProfile.x);
          diffuseColor.a = mix(diffuseColor.a, opacity, vProfile.x);` : ""}
        #endif
      `).replace("#include <opaque_fragment>", `
        outgoingLight = outgoingLight * 0.76 + diffuseColor.rgb * 0.4;
        #ifdef HAIR_FIBERS
          // Break the sheen into locks along the original strand direction.
          vec2 flow = vec2(vInkPosition.x + .028*sin(19.0*vInkPosition.y), vInkPosition.z);
          float locks = inkNoise(flow * 83.0);
          outgoingLight += reflectedLight.directSpecular * locks * 0.65;
        #endif
        #ifdef SOFT_FABRIC
          float fuzz = 1.0 - abs(dot(normal,normalize(vViewPosition)));
          outgoingLight += diffuseColor.rgb * .16 * fuzz * fuzz;
        #endif
        outgoingLight *= mix(0.15, 1.0, smoothstep(0.03, 0.21, abs(dot(normal, normalize(vViewPosition)))));
        #include <opaque_fragment>
      `);
      applyInkOutline(shader, "wobble", 0.65);
    };
    materials.set(key, material);
    if (name) layers.push({ url: "/ghost-heads/" + name.toLowerCase().replaceAll(" ", "-") + ".webp", material });
    return material;
  }
  function add(geometry: BufferGeometry, material: MeshPhongMaterial, p: Point = [0, 0, 0]) {
    if (material === materials.get("Baseball Cap") && !geometry.hasAttribute("profile")) {
      geometry.setAttribute("profile", new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 4), 4));
    }
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...p);
    group.add(mesh);
    return mesh;
  }
  function line(color: string, radius: number, ...points: Point[]) {
    return add(new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p))), points.length * 4, radius, 7), finish(color));
  }
  // Trace horizontal sections of each cropped layer in source pixels.
  // The fourth value supplies depth independently of the illustrated width.
  function volume(mat: MeshPhongMaterial, width: number, height: number, origin: Point, scale: number,
    sections: Section[], ripple = 0, earBack?: [row: number, left: number, right: number][],
    verticalScale = scale, pigment = "#" + mat.color.getHexString()) {
    const smooth = head !== "Bull Horns";
    const rows = smooth ? (sections.length - 1) * 3 + 1 : sections.length;
    const outline = Array.from({ length: rows }, (_, j) => smooth ? contour(sections, j) : sections[j]);
    const back = earBack && Array.from({ length: rows }, (_, j) => contour(earBack, j));
    function sample(j: number, t: number, rear = false): Vertex {
      const [row, left, right, depth] = outline[j];
      const a = t * 2 * pi + pi;
      const fold = 1 + ripple * (Math.sin(7 * a + j * 0.7 / 3) + 0.55 * Math.cos(11 * a));
      const mid = (left + right) / 2;
      const dx = (right - left) / 2 * Math.sin(a);
      // Inset the profile UVs so the ink outline doesn't stretch into a
      // broad black stripe when looking straight across the character.
      const inset = 1 - (smooth ? 0.035 : 0.12) * Math.sin(a) ** 6;
      const x = (mid + dx * fold - origin[0]) * scale;
      const y = origin[1] - row * verticalScale;
      const z = origin[2] + depth * Math.cos(a) * scale * fold;
      if (rear && back) {
        // From behind, increasing model X runs left across the supplied artwork.
        const [v, l, r] = back[j];
        return [x, y, z, (l + r - (r - l) * Math.sin(a) * inset) / (2 * 640), v / 360];
      }
      return [x, y, z, (mid + dx * inset) / width, row / height];
    }
    if (!smooth) return add(surface(rows, 36, sample), mat);
    if (!earBack) return add(rounded(surface(rows, 56, sample), 56, pigment), mat);
    const rear = surface(rows, 24, (j, t) => sample(j, 0.75 + t / 2, true));
    const front = surface(rows, 24, (j, t) => sample(j, 0.25 + t / 2));
    add(rounded(rear, 24, pigment, true), finish("#e98a94", "Dumbo Ears Back"));
    return add(rounded(front, 24, pigment, true, rear), mat);
  }

  const head = look["Head Item"];
  if (head === "Bull Horns") {
    const horn = finish("#ddd6c7", head);
    const origin: Point = [196, 1.215, -0.01];
    volume(horn, 393, 223, origin, 0.00113, [
      [6,23,23,0],[42,9,30,12],[89,1,39,21],[122,3,52,27],[144,7,69,33],[157,13,85,38],[184,28,94,33],[210,55,91,15],[218,78,78,0]]);
    volume(horn, 393, 223, origin, 0.00113, [
      [3,369,369,0],[42,363,386,12],[89,352,391,21],[122,340,390,27],[144,328,386,33],[157,315,382,38],[184,295,368,33],[210,301,352,15],[220,320,320,0]]);
  }
  if (head === "Dumbo Ears") {
    const ear = finish("#e98a94", head);
    const origin: Point = [305, 1.09, -0.005];
    // Match the ear heights, then tuck the left root into the curved sheet.
    const rightScaleY = 0.00082;
    const leftScaleY = rightScaleY * (323 - 2) / (315 - 26);
    const leftOrigin: Point = [origin[0] - 10, origin[1] - 2*rightScaleY + 26*leftScaleY - 0.012, origin[2]];
    volume(ear, 611, 342, leftOrigin, 0.00099, [
      [26,53,53,0],[36,29,72,20],[64,7,102,31],[101,3,134,38],[127,8,141,42],[168,30,134,39],[209,48,122,29],[245,46,118,22],[282,35,103,27],[306,39,73,17],[315,51,51,0]],
      0, [[35,581,581],[44,550,611],[72,522,626],[110,493,629],[134,483,623],[175,494,603],
        [216,505,587],[253,508,584],[290,524,594],[312,546,592],[322,575,575]], leftScaleY);
    volume(ear, 611, 342, origin, 0.00099, [
      [2,565,565,0],[18,524,592,20],[52,491,602,31],[97,460,605,38],[126,457,603,42],[160,472,590,39],[207,480,557,29],[245,484,542,22],[286,496,553,27],[309,501,560,17],[323,533,533,0]],
      0, [[6,56,56],[22,23,95],[57,11,130],[103,5,159],[133,13,159],[168,28,148],
        [217,56,138],[256,70,133],[298,59,122],[321,56,115],[338,81,81]], rightScaleY);
    const metal = finish("#493726");
    add(new TorusGeometry(0.019,0.006,8,22), metal,[0.229,origin[1]-318*rightScaleY,0.008]).rotation.y = 0.56;
  }
  if (head === "Afro Puffs") {
    const hair = finish("#68432b", head);
    // The avatar stretches vertically. Keep the 624 x 440 hair layer in
    // proportion after that stretch, with its part centered on the crown.
    const xAt = (px: number) => (px - 312) * 0.00096;
    const yAt = (py: number) => 1.39 - py * 0.000815;
    const leftPuff = hairPivot(-1, [xAt(242), yAt(292), 0.014]);
    const rightPuff = hairPivot(1, [xAt(396), yAt(294), 0.014]);

    // Radii traced every five degrees from the two separate curl clusters,
    // starting at the right edge. Round off the tops cropped by the NFT frame.
    function puff(cx: number, cy: number, radii: number[]) {
      const steps = 40;
      const side = new Float32BufferAttribute(new Float32Array((steps+1)*(radii.length+1)*4), 4);
      let vertex = 0;
      const geometry = surface(steps + 1, radii.length, (j, t) => {
        const angle = 2 * pi * t;
        const latitude = pi * j / steps;
        const span = Math.sin(latitude);
        const rim = radii[Math.round(t * radii.length) % radii.length];
        // Fade the scallops toward the poles so the curls stay rounded in profile.
        const radius = span * MathUtils.lerp(142, rim, span ** 2);
        const px = cx + radius * Math.cos(angle);
        const py = cy - radius * Math.sin(angle);
        // Continue the lobes around the sides instead of extruding each ink
        // outline into a dark ring. Keep the front silhouette at latitude pi/2.
        const lobe = Math.sin(10*angle + 3*Math.cos(latitude) + cx) * span**2;
        const sideCurl = Math.cos(11*Math.atan2(py-cy, 135*Math.cos(latitude)) + cx);
        const depth = Math.cos(latitude) * (132 + 11*lobe
          + 9*sideCurl + 6*Math.sin(9*latitude + cx)*span);
        const blend = 1 - MathUtils.smoothstep(Math.abs(Math.cos(latitude)), 0.35, 0.78);
        side.setXYZW(vertex++, blend, (cx + depth*0.85)/624, 1-(cy + (py-cy)*0.81)/440, 0);
        return [xAt(px), yAt(py), -0.008 + depth * 0.00096,
          px / 624, Math.max(0.5, py) / 440];
      });
      rounded(geometry, radii.length, "#68432b");
      geometry.setAttribute("profile", side);
      const cluster = add(geometry, hair);
      cluster.name = "Afro Puff";
      (cx < 312 ? leftPuff : rightPuff)(cluster);
    }
    puff(152, 137, [
      119,124,126,127,121,113,123,131,140,146,150,150,152,150,146,151,155,151,
      143,148,156,160,155,148,154,164,170,166,155,141,146,146,144,140,138,134,
      119,126,132,136,137,134,119,114,127,133,133,128,119,146,155,157,144,158,
      175,176,170,150,161,164,165,159,157,161,154,139,144,148,145,142,132,121,
    ]);
    puff(463, 135, [
      151,156,158,153,146,137,149,155,159,161,157,144,132,140,147,147,139,130,
      123,120,138,149,152,149,155,151,147,150,136,146,143,139,134,127,120,129,
      138,148,152,153,152,148,144,139,133,148,159,160,162,164,161,166,170,168,
      153,167,171,169,162,151,160,158,152,144,130,150,159,161,154,144,132,143,
    ]);

    // Sweep the parted locks across the crown and sample the striped ties
    // separately so their small green highlights stay visible between curls.
    function lock(name: string, rows: Section[]) {
      const geometry = surface(rows.length, 32, (j, t) => {
        const [py, left, right, depth] = rows[j];
        const angle = 2 * pi * t;
        const px = MathUtils.lerp(left, right, (1 + Math.sin(angle)) / 2);
        const centerZ = name === "Parted Hair" ? 0 : 0.014;
        return [xAt(px), yAt(py), centerZ + depth * Math.cos(angle) * 0.00096, px / 624, py / 440];
      });
      rounded(geometry, 32, "#68432b");
      const profile = geometry.attributes.profile;
      for (let i = 0; i < profile.count; i++) {
        const [py, left, right] = rows[Math.floor(i/33)];
        const z = Math.cos(2*pi*(i%33)/32);
        profile.setXYZW(i, 1-MathUtils.smoothstep(Math.abs(z),0.25,0.68),
          ((left+right)/2 + (right-left)*z*0.39)/624, 1-py/440, 0);
      }
      add(geometry, hair).name = name;
    }
    // Use the same sweep on both sides of the crown. Only the shape is
    // reflected: each half still samples its own lines in the drawing.
    const sweep: Section[] = [
      [285,320,320,0],[292,317,353,55],[303,317,382,79],[315,317,397,91],
      [330,319,410,96],[345,329,417,90],[355,348,424,81],[365,393,430,68],
      [385,419,443,46],[403,448,448,0],
    ];
    lock("Parted Hair", sweep.map(([y,l,r,d]) => [y,624-r,624-l,d]));
    lock("Parted Hair", sweep);
    lock("Green Hair Tie", [
      [269,233,233,0],[278,225,246,15],[289,224,256,21],[300,231,262,20],
      [310,239,263,15],[322,254,254,0],
    ]);
    lock("Green Hair Tie", [
      [272,405,405,0],[282,389,414,16],[293,382,412,21],[304,376,405,20],
      [312,376,397,14],[320,384,384,0],
    ]);
    for (const curl of [
      [[43,55],[18,64],[1,81],[9,101]], [[46,137],[11,145],[0,171],[5,187]],
      [[253,81],[266,69],[280,70],[293,82]], [[343,55],[349,30],[336,33],[335,42]],
      [[577,76],[597,56],[606,23],[620,25]], [[588,156],[616,165],[622,193]],
      [[548,265],[571,251],[584,260],[582,283]], [[133,286],[122,300],[127,318],[141,325]],
    ]) {
      const strand = line("#100c09", 0.00145, ...curl.map(([x,y],i): Point =>
        [xAt(x), yAt(y), -0.008 + 0.036*Math.sin(i*1.2)]));
      (curl[0][0] < 312 ? leftPuff : rightPuff)(strand);
    }
  }
  if (head === "Pigtails") {
    const hair = finish("#f58610", head);
    // The bands sit at rows 115 and 109 of the generator crop. Compensate
    // for the tall body's stretch so the tips finish beside the cheeks.
    function pigtail(side: number, bandX: number, bandY: number, sections: Section[]) {
      const tie: Point = [side*0.146, 1.144-bandY*0.00079, -0.012];
      const band = add(new SphereGeometry(1,20,12), finish("#4a270e"), tie);
      band.scale.set(0.019,0.038,0.044);
      band.rotation.z = side*0.48;
      const tail = volume(hair,768,420,[bandX,0,0],0.00095,sections,0.023);
      tail.geometry.translate(0,bandY*0.00095,0);
      tail.geometry.scale(1,0.00079/0.00095,1);
      tail.position.set(...tie);
      tail.name = "Pigtail";
      // Trace wisps from the same crop as the hair, in the swinging tail's frame.
      const wisp = (row: number, depth: number, ...offsets: Point[]): Point[] => {
        const [y,left,right] = sections[row];
        const x = side<0 ? left : right;
        return [[-10,0,0] as Point,...offsets].map(([dx,dy,dz]): Point => [
          (x-bandX+side*dx)*.00095,(bandY-y-dy)*.00079,(depth+dz)*.00095,
        ]);
      };
      const hairs = new Mesh(fineStrands([
        wisp(1,3,[14,-22,4],[45,-25,9],[64,-11,7]),
        wisp(2,-11,[24,-17,-5],[42,-8,-8],[56,17,1]),
        wisp(4,14,[22,25,7],[17,60,12],[27,83,6]),
        wisp(6,-12,[15,35,-6],[17,71,-4],[42,96,5],[55,94,8]),
        wisp(9,9,[19,22,7],[45,36,1],[58,33,-4]),
        wisp(10,-6,[16,20,-6],[36,33,-2],[47,51,4]),
        ...(side<0 ? [wisp(5,8,[13,12,4],[8,39,6],[16,52,9])] :
          [wisp(3,-4,[28,4,-6],[40,20,0],[50,18,4])]),
      ],.00145),finish("#1b0d06"));
      hairs.name = "Pigtail flyaways";
      tail.add(hairs);
      hairPivot(side,tie)(tail);
    }
    pigtail(-1,240,115,[
      [40,192,192,0],[48,128,220,42],[69,98,243,67],[94,79,246,81],
      [125,56,224,83],[169,54,208,75],[215,60,208,69],[266,60,191,60],
      [304,47,167,49],[335,55,146,40],[363,39,115,30],[390,24,69,15],[398,26,26,0]]);
    pigtail(1,505,109,[
      [30,566,566,0],[41,524,623,42],[67,507,654,69],[96,507,675,82],
      [128,524,689,84],[170,536,692,77],[217,546,684,67],[265,557,684,59],
      [303,578,707,48],[334,603,693,37],[365,638,707,28],[389,686,722,12],[395,722,722,0]]);
  }
  if (head === "Santa Hat") {
    const hat = finish("#ae2924", head);
    // Trace the two curved fur seams independently. The right temple drops
    // well below the center of the brow in the original drawing.
    const cuff = [[0,0.144],[0.08,0.173],[0.26,0.186],[0.68,0.191],
      [0.91,0.188],[1,0.18],[0.96,0.133]];
    const band = add(rounded(surface(cuff.length,72,(j,t) => {
      const a = (t-0.5)*2*pi;
      const x = Math.sin(a), z = Math.cos(a);
      const [v,r] = cuff[j];
      const tuft = Math.sin(21*a) + 0.6*Math.sin(35*a);
      const y = 1.132 - 0.087*v - 0.028*x - 0.026*x*x
        + 0.004*tuft*Math.abs(2*v-1);
      const u = 0.92*x;
      const top = 222 + 36*u + 37*u*u + 12*u**8;
      const bottom = 304 + 37*u + 37*u*u;
      return [x*r,y,z*r*0.88,(247+209*u)/700,MathUtils.lerp(top,bottom,v)/642];
    }),72,"#e4d1b5"),hat);
    band.name = "Santa Hat Cuff";

    // Sink the red fabric into the rolled cuff along its entire slope.
    const crown = [[14,350,350,0],[22,305,396,49],[44,244,434,85],
      [73,185,461,114],[108,142,486,135],[153,113,471,151],[197,92,455,160],
      [225,82,450,163],[260,69,440,157]];
    const crownRows = Array.from({length:(crown.length-1)*3+1}, (_,j) => contour(crown,j));
    const fabric = add(rounded(surface(crownRows.length,64,(j,t) => {
      const [row,left,right,depth] = crownRows[j];
      const a = (t-0.5)*2*pi;
      const x = Math.sin(a), z = Math.cos(a);
      const blend = MathUtils.smoothstep(row,108,260);
      const px = (left+right)/2 + (right-left)*x/2;
      const y = 1.305 - row*0.00081 - blend*(0.028*x+0.026*x*x);
      return [(px-246)*0.00094,y,depth*z*0.00092,
        (px-7*x**7)/700,Math.min(row,191+31*x+35*x*x)/642];
    }),64,"#ae2924"),hat);
    fabric.name = "Santa Hat Crown";
    const origin: Point = [246,1.305,0];
    const tail = volume(hat,700,642,origin,0.00094,[
      [76,417,417,0],[101,396,481,61],[125,389,513,78],[155,395,541,91],[186,410,561,94],
      [223,437,576,82],[249,455,577,66],[278,486,577,51],[327,506,578,40],
      [383,529,581,30],[411,536,584,27],[447,563,600,21],[482,587,610,13],[493,601,601,0]]);
    tail.name = "Santa Hat Tail";
    joinPatch(tail,56,1,700,642,149,233,y => 547 + (y-160)*0.37, 68, true);
    const pom = volume(hat,700,642,origin,0.00094,[
      [467,624,624,0],[485,564,649,46],[515,544,669,68],[549,542,675,72],
      [580,558,660,55],[601,574,641,33],[612,607,607,0]],0.04,undefined,0.00094,"#e4d1b5");
    pom.name = "Santa Hat Pom-Pom";
    for (const part of [tail,pom]) {
      // Compensate for the player's vertical stretch around the hat tip.
      part.geometry.translate(0,-origin[1],0);
      part.geometry.scale(1,0.00081/0.00094,1);
      part.geometry.translate(0,origin[1],0);
    }
    const wool = finish("#fffaf2");
    wool.vertexColors = true;
    wool.specular.setScalar(0);
    const trim = new Mesh(santaFur(band.geometry,72,"cuff"),wool);
    trim.name = "Santa Hat Cuff Fur";
    band.add(trim);
    const fur = new Mesh(santaFur(pom.geometry,56,"pom"),wool);
    fur.name = "Santa Hat Pom-Pom Fur";
    pom.add(fur);
    // Give the two independently moving sections one continuous lighting
    // surface through the shoulder so the ink shader doesn't outline the join.
    const n = new Vector3(), shoulder = new Vector3();
    for (const part of [fabric, tail]) {
      const { position, normal } = part.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        const weight = MathUtils.smoothstep(x,0.11,0.175) * MathUtils.smoothstep(y,1.13,1.185)
          * (1-MathUtils.smoothstep(y,1.218,1.26)) * (1-MathUtils.smoothstep(x,0.212,0.26));
        if (!weight) continue;
        shoulder.set((x-0.085)*0.64, (y-1.13)*0.93, z).normalize();
        n.fromBufferAttribute(normal,i).lerp(shoulder,weight).normalize();
        normal.setXYZ(i,n.x,n.y,n.z);
      }
    }
    // Anchor the frays to the finished contours, including the tail's stretch
    // correction. Batch them separately on either side of the moving seam.
    function frays(mesh: Mesh, sides: number, anchors: [number,number][]) {
      const {position,normal} = mesh.geometry.attributes;
      return anchors.map(([row,col]) => {
        const i = row*(sides+1)+col;
        const root = new Vector3().fromBufferAttribute(position,i);
        const outward = new Vector3().fromBufferAttribute(normal,i).normalize();
        const along = new Vector3().fromBufferAttribute(position,i+1).sub(root).normalize();
        const curl = (i%2 ? -1 : 1)*(.003+.001*(i%4));
        const length = .009+.001*(i%7);
        const point = (out:number, offset:number, drop:number): Point => {
          const v = root.clone().addScaledVector(outward,out).addScaledVector(along,offset);
          return [v.x,v.y-drop,v.z];
        };
        return [point(-.002,0,0),point(length*.55,curl,-.002),
          point(length,curl*.35,.003),point(length*.92,curl*1.3,.006+.001*(i%5))];
      });
    }
    const threadInk = finish("#1c1010");
    const fixedThreads = new Mesh(fineStrands([
      ...frays(fabric,64,[[4,23],[7,14],[8,16],[12,33],[15,5],[18,52],[20,18],[21,41]]),
      ...frays(band,72,[[1,20],[2,48],[4,6],[5,17],[5,31],[5,55],[4,66]]),
    ],.00086),threadInk);
    fixedThreads.name = "Santa Hat Crown and Cuff Threads";
    fabric.add(fixedThreads);
    const movingThreads = new Mesh(fineStrands([
      ...frays(tail,56,[[6,42],[10,39],[11,42],[16,27],[19,4],[24,44],[29,14],[34,37]]),
      ...frays(pom,56,[[6,43],[10,15],[14,25],[15,51]]),
    ],.00086),threadInk);
    movingThreads.name = "Santa Hat Tail and Pom Threads";
    tail.add(movingThreads);
    const pivot = new Vector3(0.2, 1.177, 0);
    santaHatFlop = new Group();
    santaHatFlop.name = "Santa Hat Flop";
    santaHatFlop.position.copy(pivot);
    for (const part of [tail, pom]) {
      group.remove(part);
      part.position.copy(pivot).negate();
      santaHatFlop.add(part);
    }
    // Seat the cuff lower on the brow, moving the swing pivot with the crown.
    const santaHat = new Group();
    santaHat.name = "Santa Hat";
    santaHat.position.y = -0.029;
    santaHat.add(band, fabric, santaHatFlop);
    group.add(santaHat);
  }
  if (head === "Baseball Cap") {
    const cap = finish("#315d85", head);
    // Fit the lower band around the temples, lifting it over the brow.
    const rim = (z: number) => 1.002 + 0.0225 * (z + Math.sqrt(z*z + 0.012));
    const turn = 0.32;
    const dome = add(rounded(surface(25, 72, (j, t) => {
      const a = (t - 0.5) * 2 * pi;
      const x = Math.sin(a), z = Math.cos(a);
      const latitude = j * pi / 48;
      const drop = 1 - Math.cos(latitude);
      const r = Math.sin(latitude) * (1 - 0.015 * Math.cos(6 * a) * Math.sin(2 * latitude));
      const px = 155 + 133 * r * x;
      // Follow the drawn seam above the bill instead of painting the bill onto the dome.
      const edge = 134 + 66 * Math.max(0, (211 - px) / 192) ** 1.8 + 11 * Math.max(0, (px - 211) / 77);
      return [0.174*x*r, MathUtils.lerp(1.205, rim(z), drop), 0.154*z*r,
        px / 365, MathUtils.lerp(16, edge, drop) / 239];
    }),72,"#315d85"), cap);
    dome.name = "Cap Crown";
    joinPatch(dome,72,1,365,239,65,112,y => 270 + (y-75)*0.31, 40);
    joinPatch(dome,72,-1,365,239,127,184,y => 25 - (y-145)*0.08, 46);
    // Turn the fabric inward until it meets the sheet along the open rim.
    add(surface(2,72,(j,t) => {
      const a = (t - 0.5) * 2 * pi;
      const x = Math.sin(a), z = Math.cos(a);
      const y = rim(z) - j * 0.005;
      const inner = crownRadiusAt(y) - 0.003;
      return [j ? x * inner + crownOffsetAt(y) : x * 0.174, y, z * (j ? inner * 0.87 : 0.154), t, j];
    }), finish("#203a54"));
    add(new SphereGeometry(0.017, 20, 12), finish("#345b7c"), [0,1.206,0]).scale.y = 0.47;

    // Both faces and the rolled edge share one curved outline. Sample only
    // the blue strip of the illustration on top and the green hatching below.
    const billRows = [[129,154,157],[156,144,175],[187,138,187],[218,136,182],
      [250,140,169],[280,145,161],[308,155,162],[336,168,173],[354,187,194]];
    function bill(t: number, v: number, lower: number): Vertex {
      const u = 2*t - 1, angle = 1.09*u;
      const arc = Math.cos(angle + turn);
      const reach = Math.sqrt(Math.max(0, 1-u*u)) * v;
      const i = Math.min(7, Math.floor(t*8));
      const [px, top, bottom] = billRows[i].map((n,k) => MathUtils.lerp(n,billRows[i+1][k],t*8-i));
      const flare = 0.016*Math.sin(angle);
      return [0.17*Math.sin(angle + turn) + reach*(flare*Math.cos(turn) + 0.145*Math.sin(turn)),
        rim(arc) + 0.006 - reach*(0.018 + 0.047*u*u) - lower*0.007,
        0.15*arc + reach*(0.145*Math.cos(turn) - flare*Math.sin(turn)), px/365, MathUtils.lerp(top,bottom,v)/239];
    }
    const top = add(surface(13,48,(j,t) => bill(t,j/12,0)),cap);
    top.name = "Cap Bill";
    const under = add(surface(13,48,(j,t) => {
      const [x,y,z] = bill(t,1-j/12,1);
      return [x,y,z,(284+45*t+10*(1-j/12))/365,(177+28*(1-j/12)+9*t)/239];
    }),cap);
    under.name = "Cap Underside";
    const edge = add(surface(9,48,(j,t) => {
      const theta = pi*j/8;
      const [x,y,z,u,v] = bill(t,1,(1-Math.cos(theta))/2);
      const radius = 0.0035*Math.sin(theta);
      const a = turn + (2*t-1)*1.09;
      return [x+radius*Math.sin(a), y, z+radius*Math.cos(a), u, v];
    }),cap);
    edge.name = "Cap Edge";
    // Start inside the rolled lip and follow the local outward direction.
    const frays = [.09,.31,.34,.68,.88].map((t,i) => {
      const [x,y,z] = bill(t,1,.5);
      const a = turn+(2*t-1)*1.09;
      const point = (out: number, up: number, across: number): Point => [
        x+out*Math.sin(a)+across*Math.cos(a), y+up, z+out*Math.cos(a)-across*Math.sin(a),
      ];
      const sign = i%2 ? -1 : 1;
      return [point(0,0,0),point(.009,.003*sign,.003),
        point(.014,-.004,sign*.008),point(.016+i*.002,-.011-i*.002,sign*.005)];
    });
    for (const a of [-1.68,1.91,2.63]) {
      const x=Math.sin(a), z=Math.cos(a), y=rim(z);
      frays.push([[.172*x,y,.152*z],[.181*x,y-.003,.161*z],
        [.184*x,y-.015,.167*z],[.19*x,y-.021,.161*z]]);
    }
    const threads = add(fineStrands(frays,.00115),finish("#0a1420"));
    threads.name = "Loose cap threads";
    // The bill converges to a single point at each temple. Carry the
    // neighboring face normal through those tips and around the rolled lip.
    for (const face of [top, under]) {
      const n = face.geometry.attributes.normal;
      const lip = edge.geometry.attributes.normal;
      for (let j = 0; j <= 12; j++) {
        for (const side of [0, 48]) {
          const tip = j*49 + side, neighbor = tip + (side ? -1 : 1);
          n.setXYZ(tip, n.getX(neighbor), n.getY(neighbor), n.getZ(neighbor));
        }
      }
      for (let k = 0; k <= 48; k++) {
        const source = (face === top ? 12*49 : 0) + k;
        lip.setXYZ((face === top ? 0 : 8*49)+k, n.getX(source), n.getY(source), n.getZ(source));
      }
    }
  }
  if (head === "Ski Mask") {
    const mask = finish("#36393e", head);
    // Leave a real opening between the upper and lower seams.
    const rows = [
      [1.171,0,1,0],[1.15,0.094,33,0],[1.107,0.137,78,0],[1.062,0.167,120,0],
      [1.02,0.181,149,0],[1.008,0.184,154,0.64],[0.978,0.194,189,0.91],
      [0.905,0.204,271,1.03],[0.825,0.209,354,1.01],[0.768,0.218,386,0.88],
      [0.745,0.221,404,0.61],[0.734,0.225,413,0],[0.705,0.24,451,0],
      [0.685,0.235,486,0],[0.662,0.247,519,0],[0.626,0.216,577,0],[0.62,0.193,591,0],
    ];
    add(surface(rows.length,64,(j,t) => {
      const [y,r,py,gap] = rows[j];
      const angle = gap + t * (2*pi - 2*gap);
      const x = Math.sin(angle), z = Math.cos(angle);
      // Use the side knit on the back instead of projecting the face hole.
      const px = 245 + x * r * 924;
      const v = gap && z < 0 ? 426 + (py - 154) * 0.22 : py;
      return [x*r,y - (j > 11 ? (j-11)*0.009*z : 0),z*r*0.9,px/491,v/617];
    }),mask);
  }
  if (look.Headband) {
    const band = finish("#42436c", look.Headband);
    const bandGeometry = surface(7,96,(j,t) => {
      const angle = t * 2*pi, x = Math.sin(angle), z = Math.cos(angle);
      const [v, clearance] = [[0,-0.001],[0,0.002],[0.04,0.0025],[0.5,0.0025],
        [0.96,0.0025],[1,0.002],[1,-0.001]][j];
      const y = 1.01 - 0.034*v - 0.005*z + 0.004*x;
      const radius = crownRadiusAt(y) + clearance;
      return [radius*x+crownOffsetAt(y),y,radius*z*0.87,0.5+0.41*x,0.19+0.32*v+0.085*x*x-0.065*x];
    });
    const edgeShade = [0.84,0.92,0.98,1,0.98,0.9,0.78];
    const colors = new Float32Array(edgeShade.length*97*3);
    for (let row=0;row<edgeShade.length;row++) {
      for (let column=0;column<=96;column++) {
        const offset=(row*97+column)*3;
        colors[offset]=colors[offset+1]=colors[offset+2]=edgeShade[row];
      }
    }
    bandGeometry.setAttribute("color",new Float32BufferAttribute(colors,3));
    band.vertexColors = true;
    // Follow the sheet crown and tuck only the edges into the cloth.
    add(bandGeometry,band).name = "Headband";
  }
  if (head === "Halo") {
    const wire: Point[] = [];
    for (let i = 0; i <= 28; i++) {
      const t = i/28;
      wire.push([0.027*Math.sin(t*3*pi),1.13+t*0.108,0.024*Math.cos(t*3*pi)]);
    }
    line("#645b4e",0.006,...wire);
    const halo = finish("#f9bf4c",head);
    const ring = new TorusGeometry(0.095,0.013,12,56);
    const uv = ring.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const x = uv.getX(i), y = uv.getY(i);
      uv.setXY(i,0.31+x*0.22,0.067-x*0.04+0.027*y);
    }
    add(ring,halo,[0,1.264,0]).rotation.set(pi/2,0.39,0);
  }
  if (look.Antennae) {
    const base = finish("#726657","Antennae");
    // Follow the slanted panel seams in the original 322 x 368 layer.
    // The lower lip beds directly into the front-left slope of the crown.
    const point = (x: number, y: number, z = 0.057): Point =>
      [(x - 278) * 0.00094, 1.157 + (238 - y) * 0.0008, z];
    const rows = [
      [212,215,212,215,0], [179,239,235,221,25], [166,258,263,218,39],
      [143,285,309,248,54], [144,322,297,272,53], [140,332,295,281,48],
      [148,350,285,291,39], [224,321,224,321,0],
    ];
    add(surface(rows.length,48,(j,t) => {
      const [left,ly,right,ry,depth] = rows[j];
      const angle = (t-0.5)*2*pi;
      const u = (1+Math.sin(angle))/2;
      const x = MathUtils.lerp(left,right,u), y = MathUtils.lerp(ly,ry,u);
      return [...point(x,y,0.057 + depth*0.001*Math.cos(angle)),x/322, y/368];
    }),base).name = "Antenna Housing";
    const metal = finish("#4b4d51");
    for (const [start, joint, tip] of [
      [point(178,250),point(69,142),point(10,92)],
      [point(213,234),point(228,116),point(241,11)],
    ]) {
      line("#4b4d51",0.006,start,joint);
      line("#4b4d51",0.0038,joint,tip);
      add(new SphereGeometry(0.007,12,8),metal,tip);
    }
    line("#302b27",0.003,point(241,229),point(251,201),point(274,192),
      point(277,209),point(264,204),point(277,182),point(298,187),
      point(290,215),point(288,203),point(308,201),point(300,256));
  }
  return { group, layers, materials: [...materials.values()], update(stride = 0, phase = 0,
    facingStep = 0, dt = 0.016, reduced = false) {
    for (const { pivot, side, angle, speed } of hairMotion) {
      if (reduced) {
        angle.setScalar(0);
        speed.setScalar(0);
      } else {
        // Pendulum motion about each fixed band. Shorter puffs settle faster.
        const puff = head === "Afro Puffs";
        const step = MathUtils.clamp(dt,0,0.05);
        const turn = MathUtils.clamp(facingStep / Math.max(dt,0.001),-5,5);
        const gait = phase + side*0.24;
        const stiffness = puff ? 122 : 65;
        const damping = puff ? 13 : 7;
        function swing(axis: "x" | "y" | "z", target: number) {
          speed[axis] += (stiffness*(target-Math.sin(angle[axis])) - damping*speed[axis])*step;
          angle[axis] += speed[axis]*step;
        }
        swing("x", stride*Math.sin(gait)*(puff ? 0.045 : 0.18));
        swing("y", -turn*(puff ? 0.02 : 0.045));
        swing("z", side*stride*Math.sin(2*gait)*(puff ? 0.046 : 0.075)
          + side*Math.abs(turn)*(puff ? 0.006 : 0.018));
      }
      pivot.rotation.set(angle.x,angle.y,angle.z);
    }
    if (!santaHatFlop) return;
    if (reduced) {
      flopX = flopY = flopZ = 0;
      flopVelocityX = flopVelocityY = flopVelocityZ = 0;
    } else {
      const step = Math.min(Math.max(dt, 0), 0.05);
      const gait = phase;
      const turnRate = facingStep / Math.max(dt, 0.001);
      const targetX = stride * 0.18 * Math.sin(gait + 0.5);
      const targetY = MathUtils.clamp(-turnRate * 0.07, -0.28, 0.28);
      const targetZ = stride * 0.15 * Math.sin(gait);
      [flopX, flopVelocityX] = spring(flopX, flopVelocityX, targetX, step);
      [flopY, flopVelocityY] = spring(flopY, flopVelocityY, targetY, step);
      [flopZ, flopVelocityZ] = spring(flopZ, flopVelocityZ, targetZ, step);
    }
    santaHatFlop.rotation.set(flopX, flopY, flopZ);
  }};
}
