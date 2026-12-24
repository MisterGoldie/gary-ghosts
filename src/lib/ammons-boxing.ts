import {
  CatmullRomCurve3, CylinderGeometry, LatheGeometry, SphereGeometry,
  TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry,
} from "three";

type Point = [number, number, number];
type Add = (geometry: BufferGeometry, color: string, position: Point, scale: Point, rotation?: Point) => void;

// Model in cuff coordinates, then bake into the arm mesh so the glove follows
// the wrist without additional materials or draw calls.
export function sculptBoxingGlove(side: number, wrist: number, add: Add) {
  const ink = "#240f14", leather = "#cd2c23";
  const tilt = side < 0 ? 0.36 : 0.09;
  function part(geometry: BufferGeometry, color: string) {
    add(geometry, color, [0, wrist, 0], [1, 1, 1], [0, 0, tilt]);
  }
  function seam(color: string, radius: number, ...points: Point[]) {
    const path = new CatmullRomCurve3(points.map(([x,y,z]) => new Vector3(side * x, y, z)));
    part(new TubeGeometry(path, 12, radius, 5), color);
  }

  // Broad wrist tapering into an offset, rounded knuckle pad.
  const profile = [
    [0, -0.242], [0.025, -0.237], [0.045, -0.224], [0.061, -0.2],
    [0.07, -0.166], [0.073, -0.126], [0.073, -0.089], [0.079, -0.057],
    [0.083, -0.033], [0.08, -0.02], [0.07, -0.011], [0, -0.011],
  ];
  const segments = 28;
  const pad = new LatheGeometry(profile.map(([r,y]) => new Vector2(r,y)), segments);
  const vertices = pad.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const y = vertices.getY(i);
    const offset = Math.min(1, Math.max(0, (-y - 0.032) / 0.116));
    vertices.setX(i, vertices.getX(i) + side * 0.022 * offset);
    vertices.setZ(i, vertices.getZ(i) * (0.67 + 0.32 * offset) + 0.014 * offset);
  }
  pad.computeVertexNormals();
  // LatheGeometry duplicates the vertices along the front edge of the pad.
  const normals = pad.attributes.normal;
  for (let i = 0; i < profile.length; i++) {
    const end = i + segments * profile.length;
    const normal = new Vector3().fromBufferAttribute(normals, i)
      .add(new Vector3().fromBufferAttribute(normals, end)).normalize();
    for (const index of [i, end]) normals.setXYZ(index, normal.x, normal.y, normal.z);
  }
  part(pad, leather);
  part(new SphereGeometry(1, 18, 14).scale(0.045, 0.074, 0.049)
    .rotateZ(-side * 0.21).translate(-side * 0.048, -0.084, -0.004), "#b6231d");
  seam(ink, 0.003, [-0.006,-0.063,0.062], [-0.027,-0.089,0.059],
    [-0.044,-0.113,0.049], [-0.052,-0.131,0.031], [-0.055,-0.15,0.001], [-0.05,-0.123,-0.036]);
  seam("#811912", 0.0025, [0.091,-0.133,0.012], [0.092,-0.166,0.014], [0.083,-0.2,0.014],
    [0.061,-0.229,0.014], [0.022,-0.242,0.014], [-0.021,-0.225,0.014]);
  part(new SphereGeometry(1, 12, 8).scale(0.005, 0.018, 0.002)
    .rotateY(side * 0.42).rotateZ(-side * 0.13).translate(side * 0.05, -0.16, 0.078), "#ef7260");

  // Ribbed cuff with dark binding, leaving the watch above the opening.
  part(new CylinderGeometry(0.073, 0.076, 0.022, 32).scale(1, 1, 0.68), "#d05537");
  for (const y of [-0.011, 0.011]) {
    part(new TorusGeometry(0.075, 0.004, 6, 32).rotateX(Math.PI / 2).scale(1, 1, 0.68).translate(0,y,0), ink);
  }
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12;
    part(new CylinderGeometry(0.0014, 0.0014, 0.021, 5)
      .translate(0.0745 * Math.cos(angle), 0, 0.0745 * Math.sin(angle)).scale(1, 1, 0.68), ink);
  }
}
