import { Box3, Vector3, type BufferGeometry, type Object3D } from "three";

// Static glTF 2.0 writer for the server. The browser exporter requires canvas
// and FileReader. Here every texture is an embedded PNG and all units are metres.
type Primitive = { attributes: Record<string, number>; material: number; indices?: number };
type Node = { name?: string; matrix: number[]; mesh?: number; children?: number[] };
type ArrayData = Float32Array | Uint16Array | Uint32Array;

export function createGlb() {
  const chunks: Buffer[] = [];
  let length = 0;
  const bufferViews: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  const accessors: object[] = [], materials: object[] = [], images: object[] = [], textures: object[] = [];
  const nodes: Node[] = [], meshes: { primitives: Primitive[] }[] = [];

  function append(bytes: Buffer) {
    const view = bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length }) - 1;
    const padding = (4-bytes.length%4)%4;
    chunks.push(bytes, Buffer.alloc(padding));
    length += bytes.length+padding;
    return view;
  }

  function attribute(data: ArrayData, size: number, bounds?: Box3) {
    const bufferView = append(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    return accessors.push({
      bufferView, count: data.length/size, type: size===1 ? "SCALAR" : "VEC"+size,
      componentType: data instanceof Float32Array ? 5126 : data instanceof Uint32Array ? 5125 : 5123,
      ...(bounds && {min:bounds.min.toArray(), max:bounds.max.toArray()}),
    })-1;
  }

  function texture(png: Buffer, name: string) {
    const source = images.push({ name, mimeType:"image/png", bufferView:append(png) })-1;
    return textures.push({ source, sampler:0 })-1;
  }

  function material(color: number[], map?: number, cutoff?: number, doubleSided = true) {
    return materials.push({
      doubleSided,
      ...(cutoff && {alphaMode:"MASK", alphaCutoff:cutoff}),
      pbrMetallicRoughness: {
        baseColorFactor:[...color,1], metallicFactor:0, roughnessFactor:.82,
        ...(map!==undefined && {baseColorTexture:{ index:map }}),
      },
    })-1;
  }

  function primitive(geometry: BufferGeometry, mat: number, painted: boolean, vertexColors: boolean) {
    const {position,normal,color,uv} = geometry.attributes;
    const positions = new Float32Array(position.array);
    const bounds = new Box3().setFromArray(positions);
    const attributes: Record<string,number> = { POSITION:attribute(positions,3,bounds) };
    if (normal) {
      const normals = new Float32Array(position.count*3);
      const v = new Vector3();
      for (let i=0;i<position.count;i++) {
        v.fromBufferAttribute(normal,i);
        if (!v.lengthSq()) v.set(0,1,0);
        v.normalize().toArray(normals,3*i);
      }
      attributes.NORMAL = attribute(normals,3);
    }
    if (painted) {
      const coords = new Float32Array(position.count*2);
      for (let i=0;i<position.count;i++) {
        coords[i*2] = uv.getX(i);
        coords[i*2+1] = 1-uv.getY(i);
      }
      attributes.TEXCOORD_0 = attribute(coords,2);
    }
    if (vertexColors && color) {
      const colors = new Float32Array(color.array);
      for (let i=0;i<colors.length;i++) colors[i] = Math.min(1,Math.max(0,colors[i]));
      attributes.COLOR_0 = attribute(colors,color.itemSize);
    }
    const index = geometry.index;
    const indices = index ? attribute(position.count<65535 ? new Uint16Array(index.array) : new Uint32Array(index.array),1) : undefined;
    return {attributes, material:mat, indices};
  }

  function node(object: Object3D, children: number[], primitives: Primitive[]) {
    const mesh = primitives.length ? meshes.push({primitives})-1 : undefined;
    return nodes.push({ name:object.name || undefined, matrix:object.matrix.toArray(), mesh,
      children:children.length ? children : undefined })-1;
  }

  function finish(root: number) {
    const json = Buffer.from(JSON.stringify({
      asset:{version:"2.0",generator:"Gary Ghosts V2"}, scene:0, scenes:[{nodes:[root]}],
      nodes, meshes, materials, images, textures, samplers:[{wrapS:33071,wrapT:33071}],
      accessors, bufferViews, buffers:[{byteLength:length}],
    }));
    const padded = Math.ceil(json.length/4)*4;
    const header = Buffer.alloc(20+padded+8,0x20);
    header.write("glTF");
    header.writeUInt32LE(2,4);
    header.writeUInt32LE(header.length+length,8);
    header.writeUInt32LE(padded,12);
    header.write("JSON",16);
    json.copy(header,20);
    header.writeUInt32LE(length,20+padded);
    header.writeUInt32LE(0x004e4942,24+padded);
    return Buffer.concat([header,...chunks]);
  }
  return {texture,material,primitive,node,finish};
}
