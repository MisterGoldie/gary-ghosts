const test = require("node:test");
const assert = require("node:assert/strict");
const { PerspectiveCamera, Texture, Vector3 } = require("three");
require("./load-typescript.cjs");
const { hospitalExteriorPlan } = require("../src/lib/st-marys/exterior.ts");
const { hospitalInteriorPlan } = require("../src/lib/st-marys/interior.ts");
const { createHospitalGhost } = require("../src/lib/st-marys/roaming.ts");
const { structure } = require("../src/lib/st-marys/structure.ts");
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
