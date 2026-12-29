import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, Float32BufferAttribute,
  Group, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const tireRadius = .33;
const roadHeight = .0275;
const chrome = "#aaada7", rubber = "#161819";

// Batch the trim with the body so each car only needs one painted mesh.
function parts() {
  const shapes: BufferGeometry[] = [];
  function add(shape: BufferGeometry, paint: string) {
    const color = new Color(paint);
    const values = new Float32Array(3 * shape.attributes.position.count);
    for (let i=0; i<values.length; i+=3) color.toArray(values, i);
    shape.setAttribute("color", new Float32BufferAttribute(values, 3));
    shapes.push(shape);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, paint: string) {
    add(new BoxGeometry(w,h,d).translate(x,y,z), paint);
  }
  return { add, box, finish: () => mergeGeometries(shapes) };
}

function body(paint: string, wagon: boolean) {
  const { box, add, finish } = parts();
  const roof = wagon ? 1.57 : 1.39;
  const rear = wagon ? -1.86 : -1.12;
  const trunk = wagon ? -2.07 : -1.65;
  box(0,.46,0,4.29,.38,1.71,paint);
  box(0,.76,0,4.4,.31,1.76,paint);
  box(1.59,.929,0,1.16,.047,1.65,paint);
  box(2.205,.735,0,.025,.2,.91,rubber);
  for (const y of [.69,.76,.83]) box(2.22,y,0,.018,.015,.87,chrome);
  for (const s of [-1,1]) {
    box(s*2.18,.51,0,.15,.133,1.79,chrome);
    box(s*2.216,.66,0,.024,.135,.36,"#dfd3aa");
    box(0,.597,s*.886,4.39,.045,.027,rubber);
    box(0,.9,s*.886,4.34,.027,.026,chrome);
    box(.91,.975,s*.948,.19,.12,.19,paint);
    for (const x of [-1.25,-.18]) box(x,.809,s*.89,.206,.037,.026,chrome);
  }
  // Taper the glass towards a shorter roof, with a long rear window on wagons.
  const glass = new BoxGeometry(1,1,1);
  const pos = glass.attributes.position;
  for (let i=0; i<pos.count; i++) {
    const top = pos.getY(i)>0;
    const x = pos.getX(i)>0 ? (top ? .54 : 1.21) : (top ? rear : trunk);
    pos.setXYZ(i, x, top ? roof : .91, pos.getZ(i)*(top ? 1.46 : 1.69));
  }
  glass.computeVertexNormals();
  add(glass, "#263c48");
  box((rear+.54)/2,roof,0,.62-rear,.086,1.53,paint);
  for (const s of [-1,1]) {
    for (const [bottom,top] of [[1.21,.54],[-.3,-.31],[trunk,rear]]) {
      const post = new BoxGeometry(.083,1,.05);
      const points = post.attributes.position;
      for (let i=0; i<points.count; i++) {
        const high = points.getY(i)>0;
        points.setXYZ(i, points.getX(i) + (high ? top : bottom), high ? roof : .91, points.getZ(i) + s * (high ? .73 : .845));
      }
      post.computeVertexNormals();
      add(post,paint);
    }
    if (wagon) box(-.66,roof+.072,s*.58,2.13,.075,.06,rubber);
  }
  return finish();
}

function wheel() {
  const { add, finish } = parts();
  add(new CylinderGeometry(tireRadius,tireRadius,.21,16).rotateX(Math.PI/2),rubber);
  add(new CylinderGeometry(.195,.195,.222,12).rotateX(Math.PI/2),"#596065");
  for (let i=0; i<3; i++) add(new BoxGeometry(.335,.043,.232).rotateZ(i*Math.PI/3),chrome);
  return finish();
}

// A soft contact shadow and two warm pools on the pavement, without
// adding a pair of real-time spotlights for every passing vehicle.
function pavement(night: boolean) {
  const pixels = new Uint8Array(128*64*4);
  for (let i=0; i<128*64; i++) {
    const x = (i%128)/128*14-4, z = Math.abs(Math.floor(i/128)-32)/32*3;
    const shade = Math.exp(-((x/2.12)**6 + (z/.95)**6));
    const ahead = Math.max(0,x-2.2);
    const spill = night && ahead>0 ? Math.exp(-((ahead/3.6)**2 + ((z-.63)/(.28+.23*ahead))**2)) : 0;
    pixels.set(spill>0 ? [255,198,105,100*spill] : [0,0,0,165*shade],4*i);
  }
  const map = new DataTexture(pixels,128,64);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

function lighting(night: boolean) {
  const lamps = parts();
  for (const side of [-1,1]) {
    lamps.box(2.205,.757,side*.66,.042,.163,.37,night?"#fff3c6":"#bfc6bf");
    lamps.box(-2.205,.765,side*.663,.042,.173,.36,night?"#ff3925":"#a42821");
  }
  return { lights: lamps.finish(), pool: pavement(night) };
}

export function createStreetTraffic(night = false) {
  const group = new Group();
  group.name = "Tyler Street traffic";
  const paint = new MeshStandardMaterial({vertexColors:true, roughness:.54});
  const lenses = new MeshBasicMaterial({vertexColors:true});
  const day = lighting(false), dusk = lighting(true);
  const initial = night ? dusk : day;
  const shadow = new MeshBasicMaterial({map:initial.pool,transparent:true,depthWrite:false});
  const footprint = new PlaneGeometry(14,6).rotateX(-Math.PI/2).translate(3,.024,0);
  const tires = wheel();
  const fleet = ["#983e30","#c7bba2","#395664","#527062","#b28a54"].map((color,i) => body(color,i%2===1));
  const vehicles: { car: Group; wheels: InstancedMesh; lamps: Mesh; speed: number }[] = [];
  // Same speed within each lane preserves the uneven gaps without overtaking.
  for (const direction of [1,-1]) {
    const starts = direction>0 ? [-217,-92,-9,114,179] : [-195,-125,21,107,218];
    starts.forEach((x,i) => {
      const car = new Group();
      const shell = new Mesh(fleet[direction>0 ? i : (i+3)%fleet.length],paint);
      shell.castShadow = true;
      const wheels = new InstancedMesh(tires,paint,4);
      const lamps = new Mesh(initial.lights,lenses);
      car.add(shell, wheels, lamps, new Mesh(footprint,shadow));
      car.rotation.y = direction>0 ? 0 : Math.PI;
      car.position.set(x,roadHeight,20+direction*2.25);
      group.add(car);
      vehicles.push({car,wheels,lamps,speed:direction>0 ? 10.4 : -8.8});
    });
  }
  function setNight(enabled: boolean) {
    const mode = enabled ? dusk : day;
    shadow.map = mode.pool;
    for (const {lamps} of vehicles) lamps.geometry = mode.lights;
  }
  const spin = new Matrix4();
  let elapsed = 0;
  function update(dt: number) {
    elapsed += dt;
    for (const {car,wheels,speed} of vehicles) {
      const x = car.position.x + dt*speed;
      car.position.x = x - 540*Math.floor((x+270)/540);
      spin.makeRotationZ(-elapsed*Math.abs(speed)/tireRadius);
      for (let i=0; i<4; i++) {
        wheels.setMatrixAt(i,spin.setPosition(i<2?-1.44:1.44,tireRadius,i%2?-.808:.808));
      }
      wheels.instanceMatrix.needsUpdate = true;
    }
  }
  update(0);
  return { group, update, setNight, dispose() {
    for (const {wheels} of vehicles) wheels.dispose();
    for (const resource of [...fleet,tires,footprint,paint,lenses,shadow,day.lights,day.pool,dusk.lights,dusk.pool]) resource.dispose();
    group.clear();
  }};
}
