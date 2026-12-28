const test = require("node:test");
const assert = require("node:assert/strict");
const { Box3, PerspectiveCamera, Texture, Vector3 } = require("three");
require("./load-typescript.cjs");
const { createHospitalEntry, streetTarget } = require("../src/lib/st-marys/entry.ts");
const { hospitalExteriorPlan } = require("../src/lib/st-marys/exterior.ts");
const { hospitalInteriorPlan } = require("../src/lib/st-marys/interior.ts");
const { createHospitalGhost } = require("../src/lib/st-marys/roaming.ts");
const { structure } = require("../src/lib/st-marys/structure.ts");
const { createStreetTraffic } = require("../src/lib/st-marys/traffic.ts");
const createHospitalExterior = night => structure(JSON.parse(JSON.stringify(hospitalExteriorPlan())), night);
const createHospitalInterior = () => structure(JSON.parse(JSON.stringify(hospitalInteriorPlan())));
const { hospitalArrivals, hospitalRoom, hospitalStreetView } = require("../src/lib/st-marys/layout.ts");
const { blocks, walk } = require("../src/lib/exploration/movement.ts");
const { createFollowCamera } = require("../src/lib/exploration/follow.ts");
const { createPlayerGhost } = require("../src/lib/characters/player.ts");

test("hospital meshes are batched, finite and released when switching locations", () => {
  for (const model of [createHospitalExterior(false),createHospitalExterior(true),createHospitalInterior()]) {
    const batches = model.group.children.filter(m => m.isInstancedMesh);
    assert.ok(batches.length >= 3 && batches.length <= 4);
    for (const mesh of batches) {
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      assert.ok(mesh.instanceColor.array.every(Number.isFinite));
    }
    model.dispose();
    assert.equal(model.group.children.length,0);
  }
  assert.ok(hospitalStreetView(.75).length() > hospitalStreetView(2).length());
});

test("Tyler Street cars pass in opposing lanes and recycle beyond the building", () => {
  for (const night of [false,true]) {
    const traffic = createStreetTraffic(night);
    const cars = traffic.group.children;
    const starts = cars.map(car => car.position.clone());
    assert.ok(starts.some(p => p.z < 20) && starts.some(p => p.z > 20));
    traffic.update(.1);
    cars.forEach((car,i) => {
      const p = car.position;
      assert.equal(p.z, starts[i].z);
      assert.ok((p.x-starts[i].x)*(p.z-20) > 0);
      assert.ok(Math.cos(car.rotation.y)*(p.x-starts[i].x) > 0);
    });
    for (let frame=0; frame<700; frame++) {
      traffic.update(.1);
      cars.forEach(({position:p},i) => {
        assert.ok(Math.abs(p.x)<=270 && p.z>16 && p.z<24);
        for (let j=0; j<i; j++) {
          const q = cars[j].position;
          if (p.z === q.z) assert.ok(Math.abs(q.x-p.x)>5);
        }
      });
    }
    traffic.dispose();
    assert.equal(cars.length,0);
  }
});

test("hospital weather shares a disposable noise texture and leaves lamps clear", () => {
  for (const [model,height] of [[createHospitalExterior(true),0],[createHospitalInterior(),3.4]]) {
    const maps = new Set();
    let clear = 0, rust = 0;
    model.group.traverse(mesh => {
      if (!mesh.isInstancedMesh) return;
      const shader = { uniforms:{}, vertexShader:"", fragmentShader:"" };
      mesh.material.onBeforeCompile(shader);
      const { weatherNoise, weatherCeiling, weatherWear } = shader.uniforms;
      if (mesh.material.isMeshBasicMaterial) {
        assert.equal(weatherNoise,undefined);
        clear++;
      } else if (weatherNoise) {
        maps.add(weatherNoise.value);
        assert.equal(weatherCeiling.value,height);
        if (weatherWear.value.y > 0) rust++;
      }
    });
    assert.ok(clear > 0 && (!height || rust > 0));
    assert.equal(maps.size,1);
    let disposed = 0;
    for (const map of maps) map.addEventListener("dispose", () => disposed++);
    model.dispose();
    assert.equal(disposed,1);
  }
});

test("hospital entry clears the wings, opens both doors before crossing and fades inside", t => {
  const model = createHospitalExterior(true);
  t.after(() => model.dispose());
  const { doors } = model;
  assert.equal(doors.length, 2);
  const walls = hospitalExteriorPlan().boxes.filter(([, , , w,h,d]) => w*h*d > 1)
    .map(([x,y,z,w,h,d]) => new Box3().setFromCenterAndSize(new Vector3(x,y,z), new Vector3(w,h,d)));
  const threshold = new Vector3(0,1.91,doors[0].position.z);
  const target = new Vector3(...streetTarget);
  const starts = [hospitalStreetView(.55), hospitalStreetView(1.8)];
  for (const theta of [-Math.PI, -Math.PI/2, Math.PI/2, Math.PI]) {
    for (const [distance, phi] of [[35, Math.PI/2-.08], [190, Math.PI/6]]) {
      starts.push(new Vector3().setFromSphericalCoords(distance, phi, theta).add(target));
    }
  }
  for (const start of starts) {
    const camera = new PerspectiveCamera(48, 1, .05, 320);
    camera.position.copy(start);
    const shot = createHospitalEntry(camera, doors);
    assert.equal(shot.pose(0), 0);
    assert.ok(camera.position.distanceTo(start) < 1e-6);
    assert.equal(shot.isOpen(), false);
    let shade = 0, crossed = false;
    for (let frame = 1; frame <= Math.ceil(shot.duration*60); frame++) {
      const next = shot.pose(Math.min(frame/60, shot.duration));
      const p = camera.position;
      assert.ok(next >= shade && next <= 1);
      assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
      assert.ok(!walls.some(wall => wall.containsPoint(p)), "collision at " + p.toArray());
      if (next > 0) assert.ok(p.z < doors[0].position.z && Math.abs(p.x) < .01);
      if (p.distanceTo(threshold) < .3) {
        crossed = true;
        assert.ok(shot.isOpen());
        for (const door of doors) {
          assert.ok(door.rotation.y * Math.sign(door.position.x) < -1.5);
          assert.ok(new Box3().setFromObject(door).distanceToPoint(p) > 1);
        }
      }
      shade = next;
    }
    assert.ok(crossed && camera.position.z > 4 && camera.position.z < 6);
    assert.equal(shade, 1);
    shot.reset();
    assert.ok(doors.every(door => door.rotation.y === 0));
  }
});

test("walk both ways through the hospital doorways and stop at walls and furniture", t => {
  const floor = createHospitalInterior();
  t.after(() => floor.dispose());
  for (const [room,pose] of Object.entries(hospitalArrivals)) {
    assert.equal(hospitalRoom(pose), room);
    assert.ok(!floor.obstacles.some(o => blocks(o,pose.x,pose.z)));
  }
  const p = { ...hospitalArrivals.hall };
  walk(p,floor.obstacles,0,10);
  assert.ok(p.x > 1 && p.x < 1.8);
  walk(p,floor.obstacles,p.z,-p.x);
  walk(p,floor.obstacles,0,-12);
  assert.equal(hospitalRoom(p),"ward");
  assert.ok(p.x < -5 && p.x > -6.1);
  walk(p,floor.obstacles,0,10);
  assert.equal(hospitalRoom(p),"records");
  walk(p,floor.obstacles,0,-p.x);
  walk(p,floor.obstacles,40,0);
  assert.ok(p.z < -11 && p.z > -12);
});

test("a V2 player and chase camera stay on the fifth floor even at the house stair coordinates", t => {
  const floor = createHospitalInterior();
  const player = createPlayerGhost(626);
  const follow = createFollowCamera(floor.group);
  const camera = new PerspectiveCamera();
  t.after(() => { player.dispose(); floor.dispose(); });
  for (const p of Object.values(hospitalArrivals)) {
    const opacity = follow.place(camera,p,1/60,true);
    player.update(p,0,1/60,false,opacity);
    assert.equal(player.group.position.y,0);
    assert.ok(camera.position.y > 1 && camera.position.y < 3.4);
    assert.ok(!floor.obstacles.some(o => blocks(o,camera.position.x,camera.position.z,0)));
  }
});

test("the roaming ghost visits all three areas without crossing closed walls", t => {
  const floor = createHospitalInterior();
  const texture = new Texture();
  let seed = 540;
  const ghost = createHospitalGhost(texture, () => (seed = seed*16807 % 2147483647) / 2147483647);
  t.after(() => { ghost.dispose(); texture.dispose(); floor.dispose(); });
  const eye = new Vector3(0,1.51,8);
  const seen = new Set();
  for (let frame=0;frame<2400;frame++) {
    ghost.update(.1,eye,false);
    const p = ghost.group.position;
    seen.add(hospitalRoom(p));
    assert.ok(!floor.obstacles.some(o => blocks(o,p.x,p.z,.14)));
  }
  assert.deepEqual(seen,new Set(["hall","ward","records"]));
});
