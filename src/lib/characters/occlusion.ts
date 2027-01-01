import { Matrix3, Mesh, Uint8BufferAttribute, Vector3, type Material, type Object3D } from "three";

// Short, cosine-weighted visibility probes in the assembled character's rest
// pose. Bake once, so the result sticks to moving fabric and costs no extra
// render passes. Moving jewelry has its own pose-dependent contact shadows.
const width = 96, height = 128, plane = width * width;
const probes: { direction: Vector3; near: number; far: number }[] = [];
for (let y = -1; y <= 1; y++) {
  for (let z = -1; z <= 1; z++) {
    for (let x = -1; x <= 1; x++) {
      if (!x && !y && !z) continue;
      const direction = new Vector3(x,y,z).normalize();
      const offset = x + z * width + y * plane;
      probes.push({ direction, near: offset * 2, far: offset * (x*x+y*y+z*z === 1 ? 4 : 3) });
    }
  }
}

// Dense, unindexed boots and hands repeat many vertices in each cell.
// Precompute the outward hemisphere for each quantized surface normal.
const hemispheres = Array.from({ length: 125 }, (_, key) => {
  const n = new Vector3(key%5 - 2, Math.floor(key/5)%5 - 2, Math.floor(key/25) - 2).normalize();
  const rays = probes.map(p => ({ ...p, weight: n.dot(p.direction)-0.32 })).filter(p => p.weight>0);
  const sum = rays.reduce((total, ray) => total + ray.weight, 0);
  for (const ray of rays) ray.weight *= 96/sum;
  return rays;
});

function shade(material: Material) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-contact";
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.vertexShader = "attribute float contactAO; varying float vContactAO;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvContactAO = contactAO;");
    shader.fragmentShader = "varying float vContactAO;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", `
        outgoingLight *= 1.0 - vContactAO;
        #include <opaque_fragment>
      `);
  };
}

export function* bakeCharacterOcclusion(root: Object3D) {
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse(part => {
    if (part instanceof Mesh && part.castShadow && part.geometry.attributes.normal &&
        !Array.isArray(part.material) && !part.material.alphaTest && part.name !== "Gold Chain") {
      meshes.push(part);
    }
  });
  // High bit marks occupancy. Remaining bits cache the last normal and shade.
  const occupied = new Uint16Array(plane * height);
  const p = new Vector3(), n = new Vector3();
  function cell(v: Vector3) {
    const x = Math.round(v.x*64)+48, z = Math.round(v.z*64)+48, y = Math.round(v.y*64)+6;
    if (x<4 || z<4 || y<4 || x>=width-4 || z>=width-4 || y>=height-4) return -1;
    return x + z*width + y*plane;
  }
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const mesh of meshes) {
    const { index, attributes: { position } } = mesh.geometry;
    // Sparse rings (especially the chest and sleeves) need samples between
    // vertices too. Dense unindexed equipment already fills the grid.
    for (let i=0; i<position.count; i++) {
      const k = cell(p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld));
      if (k>=0) occupied[k] = 0x8000;
    }
    if (index) {
      for (let i=0; i<index.count; i+=3) {
        a.fromBufferAttribute(position,index.getX(i)).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(position,index.getX(i+1)).applyMatrix4(mesh.matrixWorld).sub(a);
        c.fromBufferAttribute(position,index.getX(i+2)).applyMatrix4(mesh.matrixWorld).sub(a);
        const steps = Math.min(12, Math.ceil(80*Math.max(b.length(),c.length())));
        for (let j=0; j<steps; j++) {
          for (let h=0; h<=steps-j; h++) {
            const k = cell(p.copy(a).addScaledVector(b,j/steps).addScaledVector(c,h/steps));
            if (k>=0) occupied[k] = 0x8000;
          }
        }
      }
    }
    yield;
  }
  const shaded = new Set<Material>();
  for (const mesh of meshes) {
    const { position, normal } = mesh.geometry.attributes;
    const normalMatrix = new Matrix3().getNormalMatrix(mesh.matrixWorld);
    const ao = new Uint8Array(position.count);
    for (let i=0; i<position.count; i++) {
      const k = cell(p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld));
      if (k<0) continue;
      n.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix);
      const key = 62 + Math.round(n.x*2) + 5*Math.round(n.y*2) + 25*Math.round(n.z*2);
      if ((occupied[k] & 127) !== key+1) {
        let blocked = 0;
        for (const ray of hemispheres[key]) {
          if (occupied[k+ray.near]) blocked += ray.weight;
          else if (occupied[k+ray.far]) blocked += 0.5*ray.weight;
        }
        occupied[k] = 0x8000 | (Math.round(blocked)<<7) | (key+1);
      }
      ao[i] = (occupied[k]>>7) & 255;
      if ((i & 8191) === 8191) yield;
    }
    mesh.geometry.setAttribute("contactAO",new Uint8BufferAttribute(ao,1,true));
    if (!Array.isArray(mesh.material) && !shaded.has(mesh.material)) {
      shade(mesh.material);
      shaded.add(mesh.material);
    }
    yield;
  }
}
