const test = require("node:test");
const assert = require("node:assert/strict");
const { Box3, PerspectiveCamera, Texture, Vector3 } = require("three");
require("./load-typescript.cjs");
test("elevator waits for A release, cycles available floors and confirms once", () => {
  const { cycleChoice, menuButtons } = require("../src/lib/exploration/menu-buttons.ts");
  const buttons = menuButtons();
  const floors = [1,2,4,5];
  assert.equal(buttons(true,false,false),undefined);
  buttons(false,false,false);
  assert.equal(cycleChoice(floors,2,1),4);
  assert.equal(cycleChoice(floors,1,-1),5);
  assert.equal(cycleChoice(floors,5,1),1);
  assert.equal(buttons(true,false,false),"next");
  assert.equal(buttons(true,false,false),undefined);
});

test("double A jumps once without activating an object, holding A selects once", () => {
  const { createJump } = require("../src/lib/exploration/movement.ts");
  const jump = createJump();
  jump.poll(false,0);
  assert.equal(jump.poll(true,10),false);
  jump.poll(false,60);
  assert.equal(jump.poll(true,200),false);
  assert.equal(jump.poll(false,480),false);
  assert.equal(jump.arc(480),1);
  assert.equal(jump.arc(760),0);
  jump.poll(true,800);
  assert.equal(jump.poll(true,1100),true);
  assert.equal(jump.poll(true,1200),false);
  assert.equal(jump.arc(1200),0);
  jump.poll(false,1300);
  jump.poll(true,1400);
  jump.poll(undefined,1450);
  assert.equal(jump.poll(true,1500),false);
  assert.equal(jump.arc(1600),0);
});
test("Xbox sticks and D-pad work in all four directions", () => {
  const { controllerInput, controllerLook } = require("../src/lib/exploration/movement.ts");
  for (const [x,y,button] of [[-1,0,14],[1,0,15],[0,-1,12],[0,1,13]]) {
    const pad = { mapping:"standard", id:"Xbox", axes:[x,y,x,y], buttons:[] };
    const { move, view } = controllerInput(pad);
    assert.ok(move.right===x && move.forward===-y);
    const pose = { yaw:0, pitch:0 };
    controllerLook(pose,view,.05);
    assert.ok(Math.sign(pose.yaw)===x && Math.sign(pose.pitch)===-y);
    pad.axes.fill(0);
    assert.equal(controllerInput(pad),undefined);
    pad.buttons[button] = { pressed:true };
    assert.deepEqual(controllerInput(pad).move,move);
  }
});
test("holding L3 sprints forward in both tours and releasing restores walking", () => {
  const { controllerInput } = require("../src/lib/exploration/movement.ts");
  const { advance, atRoom } = require("../src/lib/ammons-interior.ts");
  for (const move of [advance, advanceHospital]) {
    const keys = new Set();
    const pad = { mapping:"standard", id:"Xbox", buttons:[] };
    for (const [x,y,pressed,expected] of [[0,-1,true,.315],[0,-1,false,.175],[1,-1,true,.315],[1,0,true,.175],[0,1,true,.175],[0,0,true,0]]) {
      pad.buttons[10] = { pressed };
      keys.stick = controllerInput({...pad, axes:[x,y,0,0]})?.move;
      const p = {...atRoom("living"), x:0, z:0, floor:0, yaw:0};
      move(p,move === advance ? [] : [[]],keys,.1);
      assert.ok(Math.abs(Math.hypot(p.x,p.z)-expected)<1e-6);
    }
  }
});
test("left stick moves both tours proportionally without changing the view", () => {
  const { stickVector } = require("../src/lib/exploration/movement.ts");
  const { advance, atRoom } = require("../src/lib/ammons-interior.ts");
  for (const move of [advance, advanceHospital]) {
    const p = {...atRoom("living"), x:0, z:0, floor:0, yaw:0};
    const obstacles = move === advance ? [] : [[]];
    const keys = new Set();
    keys.stick = stickVector(.1,.1);
    move(p,obstacles,keys,.1);
    assert.equal(p.z,0);
    keys.stick = stickVector(0,-.6);
    move(p,obstacles,keys,.1);
    assert.ok(Math.abs(p.z+.0875)<1e-6);
    keys.stick = stickVector(1,-1);
    move(p,obstacles,keys,.1);
    assert.ok(p.x>0 && Math.abs(Math.hypot(p.x,p.z+.0875)-.175)<1e-6);
    assert.equal(p.yaw,0);
    const rest = {...p};
    keys.stick = undefined;
    move(p,obstacles,keys,.1);
    assert.deepEqual(p,rest);
  }
});
const { createHospitalEntry, streetTarget } = require("../src/lib/st-marys/entry.ts");
const { hospitalExteriorPlan } = require("../src/lib/st-marys/exterior.ts");
const { hospitalInteriorPlan } = require("../src/lib/st-marys/interior.ts");
const { floorPlan, hospitalSurface } = require("../src/lib/st-marys/plan.ts");
const { advanceHospital, beginRoomEntry, buildHospital, createRide, hospitalAction, interactDrawer, nearElevator, nearbyDoor, roomAt, updateRoomDoors } = require("../src/lib/st-marys/building.ts");
const { elevation, levels, levelAt, directory } = require("../src/lib/st-marys/layout.ts");
const { createHospitalGhost } = require("../src/lib/st-marys/roaming.ts");
const { structure } = require("../src/lib/st-marys/structure.ts");
const { createStreetTraffic } = require("../src/lib/st-marys/traffic.ts");
const createHospitalExterior = night => structure(JSON.parse(JSON.stringify(hospitalExteriorPlan())), night);
const interiorPlans = JSON.parse(JSON.stringify(hospitalInteriorPlan()));
test("all hospital floors and room doors use the same green signs", () => {
  for (const level of interiorPlans.levels) {
    const signs = [...level.signs, ...level.rooms.flatMap(room => room.leaf.signs)];
    assert.ok(signs.length > 0);
    for (const sign of signs) assert.equal(sign[7], "#406354", sign[0]);
  }
});

test("hospital interior lighting shifts from cool daylight fill to warm night practicals", () => {
  const day = hospitalInteriorLighting(false);
  const night = hospitalInteriorLighting(true);
  assert.ok(day.hemisphere.intensity > night.hemisphere.intensity);
  assert.ok(day.coolWing.intensity > night.coolWing.intensity);
  assert.ok(night.corridor.center > day.corridor.center);
  assert.ok(night.warmWing.intensity > day.warmWing.intensity);
  assert.notEqual(day.coolWing.color, night.coolWing.color);
  assert.notEqual(day.warmWing.color, night.warmWing.color);
});

test("hallway flicker darkens only one pair of tubes, recovers and respects reduced motion", t => {
  const {createHallwayPower}=require("../src/lib/st-marys/hallway-power.ts");
  const floor=createHospitalInterior();
  t.after(()=>floor.dispose());
  const lamps=floor.group.children.find(m=>m.isInstancedMesh && m.material.isMeshBasicMaterial);
  const initial=lamps.instanceColor.array.slice();
  for (const outage of [false,true]) {
    const circuit=createHallwayPower(()=>outage ? 0 : .5);
    let dark=0, dipped=false;
    for(let frame=0;frame<16*60;frame++) {
      circuit.update(1/60,false);
      const affected=circuit.power.filter(v=>v<.999);
      assert.ok(affected.length<=1);
      if (affected[0]<.5) dipped=true;
      if (affected[0]<.01) {
        assert.ok(dipped);
        if (++dark===1) {
          floor.setHallwayPower(circuit.power);
          assert.equal(lamps.instanceColor.array.filter((v,i)=>v!==initial[i]).length,6);
        }
      }
    }
    assert.ok(dipped);
    assert.equal(dark>180,outage);
    assert.ok(circuit.power.every(v=>v===1));
    floor.setHallwayPower(circuit.power);
    assert.deepEqual(lamps.instanceColor.array,initial);
    for(let i=0;i<600;i++) circuit.update(.05,true);
    assert.ok(circuit.power.every(v=>v===1));
  }
});

test("hospital signs get repeatable edge weathering before crisp legible lettering", t => {
  const originalDocument = global.document;
  const contexts = [];
  global.document = {
    createElement() {
      const operations = [];
      const context = {
        fillStyle: "",
        strokeStyle: "",
        save() {},
        restore() {},
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; },
        beginPath() { this.path = []; },
        moveTo(...point) { this.path.push(point); },
        lineTo(...point) { this.path.push(point); },
        closePath() {},
        fill() { operations.push({type:"fill",fillStyle:this.fillStyle,path:this.path}); },
        fillRect(...rect) { operations.push({ type:"fill", fillStyle:this.fillStyle, rect }); },
        strokeRect(...rect) { operations.push({ type:"stroke", rect }); },
        measureText() { return { actualBoundingBoxAscent:50, actualBoundingBoxDescent:10 }; },
        fillText(text) { operations.push({ type:"text", text, fillStyle:this.fillStyle }); },
      };
      contexts.push(operations);
      return { width:0, height:0, getContext() { return context; } };
    },
  };
  t.after(() => {
    if (originalDocument === undefined) delete global.document;
    else global.document = originalDocument;
  });
  const plan = { name:"Sign test", boxes:[], signs:[["WARD",0,1,0,2,.4]] };
  const first = structure(plan);
  const second = structure(plan);
  t.after(() => { first.dispose(); second.dispose(); });
  const marks = operations => operations.filter(call =>
    call.type==="fill" && typeof call.fillStyle==="string" && call.fillStyle.startsWith("rgba("));
  assert.ok(marks(contexts[0]).length > 10);
  assert.deepEqual(marks(contexts[0]), marks(contexts[1]));
  const lettering = contexts[0].findIndex(call => call.type==="text");
  assert.ok(lettering > 0);
  assert.equal(contexts[0][lettering].text, "WARD");
  assert.equal(contexts[0][lettering].fillStyle, "#f3e4bd");
  assert.ok(contexts[0].slice(0,lettering).some(call => call.type==="stroke"));
  assert.ok(contexts[0].slice(0,lettering).some(call =>
    call.type==="fill" && typeof call.fillStyle==="string" && call.fillStyle.startsWith("rgba(")));
});

const createHospitalInterior = () => structure(floorPlan(interiorPlans,5));
const { hospitalArrivals, hospitalInteriorLighting, hospitalRoom, hospitalStreetView } = require("../src/lib/st-marys/layout.ts");
const { blocks, walk } = require("../src/lib/exploration/movement.ts");
const { createFollowCamera } = require("../src/lib/exploration/follow.ts");
const { createPlayerGhost } = require("../src/lib/characters/player.ts");

test("hospital street trees have exposed branching and layered canopy foliage", () => {
  const boxes = hospitalExteriorPlan().boxes;
  const trunks = boxes.filter(([, , , width, , depth, color, kind]) =>
    kind === "round" && color === "#3d3027" && width === .36 && depth === .36);
  const branches = boxes.filter(([, , , width, , depth, color, kind]) =>
    kind === "round" && color === "#3d3027" && width === .16 && depth === .16);
  const foliage = boxes.filter(([, , , , , , , kind]) => kind === "foliage");
  assert.ok(trunks.length > 0);
  assert.ok(branches.length >= trunks.length * 2);
  assert.ok(foliage.length >= trunks.length * 10);
  assert.ok(new Set(branches.map(branch => branch[10])).size > 3);
  assert.ok(new Set(foliage.map(([, , , width, height, depth]) =>
    [width, height, depth].map(value => value.toFixed(2)).join(":"))).size > 10);
});

test("hospital meshes are batched, finite and released when switching locations", () => {
  for (const model of [createHospitalExterior(false),createHospitalExterior(true),createHospitalInterior()]) {
    const batches = model.group.children.filter(m => m.isInstancedMesh && m.name !== "Hospital furniture contact shadows");
    const regional = batches.filter(m=>["RoundedBoxGeometry","CylinderGeometry"].includes(m.geometry.type));
    const types = new Set(regional.map(m=>m.geometry.type));
    assert.ok(batches.length >= 3 && batches.length - regional.length + types.size <= 5);
    for (const type of ["RoundedBoxGeometry","CylinderGeometry"]) {
      assert.ok(regional.filter(m=>m.geometry.type===type).length <= 4);
    }
    for (const mesh of batches) {
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      assert.ok(mesh.instanceColor.array.every(Number.isFinite));
    }
    model.dispose();
    assert.equal(model.group.children.length,0);
  }
  assert.ok(hospitalStreetView(.75).length() > hospitalStreetView(2).length());
});

test("opposite views cull different waiting room batches without losing seats", t => {
  const { Frustum, Matrix4 } = require("three");
  const plan = floorPlan(interiorPlans,1);
  const model = structure(plan);
  t.after(()=>model.dispose());
  model.group.updateMatrixWorld(true);
  const seats = model.group.children.filter(m=>m.geometry?.type==="RoundedBoxGeometry" && m.isInstancedMesh);
  assert.equal(seats.reduce((n,m)=>n+m.count,0),plan.boxes.filter(b=>b[7]?.startsWith("rounded")).length);
  const camera = new PerspectiveCamera(48,1.6,.05,320);
  camera.position.set(0,1.5,0);
  function visible(x) {
    camera.lookAt(x,1.5,0);
    camera.updateMatrixWorld();
    const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    return seats.filter(m=>!m.frustumCulled || m.intersectsFrustum(frustum));
  }
  const a = visible(-10), b = visible(10);
  assert.ok(a.every(m=>m.boundingSphere.center.x<0));
  assert.equal(b.reduce((n,m)=>n+m.count,0),plan.boxes.filter(row=>row[0]>0 && row[7]?.startsWith("rounded")).length);
});

test("soft furniture contact shadows are batched for hospital interiors only", t => {
  const interior = createHospitalInterior();
  const exterior = createHospitalExterior(false);
  t.after(() => { interior.dispose(); exterior.dispose(); });
  const shadows = interior.group.getObjectByName("Hospital furniture contact shadows");
  assert.ok(shadows?.isInstancedMesh);
  assert.ok(shadows.count > 0);
  assert.equal(shadows.material.transparent, true);
  assert.ok(shadows.material.opacity > 0 && shadows.material.opacity < 1);
  assert.equal(exterior.group.getObjectByName("Hospital furniture contact shadows"), undefined);
});

test("hospital finish response and material relief vary per instance without splitting batches", t => {
  const building = buildHospital(interiorPlans);
  t.after(() => building.dispose());
  assert.equal(hospitalSurface("#c6bda3"), "masonry");
  assert.equal(hospitalSurface("#bcb7a0"), "masonry");
  const values = new Set(), reliefs = new Set();
  let surfaceMesh;
  for (const floor of building.floors) for (const mesh of floor.group.children) {
    if (!mesh.isInstancedMesh || !mesh.material.isMeshStandardMaterial) continue;
    const roughness = mesh.geometry.getAttribute("instanceRoughness");
    const metalness = mesh.geometry.getAttribute("instanceMetalness");
    const relief = mesh.geometry.getAttribute("instanceSurface");
    assert.ok(roughness && metalness && relief);
    for (const value of roughness.array) values.add(value);
    for (const value of relief.array) reliefs.add(value);
    surfaceMesh ??= mesh;
  }
  for (const roughness of [.94,.78,.4,.52]) {
    assert.ok([...values].some(value => Math.abs(value-roughness)<.001), `missing roughness ${roughness}`);
  }
  for (const relief of [1,2,3,4]) assert.ok(reliefs.has(relief), `missing relief profile ${relief}`);
  assert.ok(surfaceMesh);
  const shader = {
    uniforms: {},
    vertexShader: "#include <begin_vertex>\n#include <project_vertex>",
    fragmentShader: "#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>",
  };
  surfaceMesh.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vInstanceRoughness = instanceRoughness/);
  assert.match(shader.vertexShader, /vHospitalSurface = instanceSurface/);
  assert.match(shader.fragmentShader, /vHospitalSurface - 1\.0/);
  assert.match(shader.fragmentShader, /plasterChips/);
  assert.match(shader.fragmentShader, /plasterStain/);
  assert.match(shader.fragmentShader, /grimeStrength/);
  assert.match(shader.fragmentShader, /tileStain/);
  assert.match(shader.fragmentShader, /tileDirt/);
  assert.match(shader.fragmentShader, /tileGrout/);
  assert.match(shader.fragmentShader, /roughnessFactor = clamp\(vInstanceRoughness/);
  assert.match(shader.fragmentShader, /metalnessFactor = clamp\(vInstanceMetalness/);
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

test("switching day and night relights the same cars without interrupting travel or wheel rotation", t => {
  const traffic = createStreetTraffic(true);
  const uninterrupted = createStreetTraffic(true);
  t.after(() => { traffic.dispose(); uninterrupted.dispose(); });
  const cars = [...traffic.group.children];
  const nightLights = cars[0].children[2].geometry;
  const nightPool = cars[0].children[3].material.map;
  function checkMotion() {
    cars.forEach((car,i) => {
      const expected = uninterrupted.group.children[i];
      assert.equal(traffic.group.children[i],car);
      assert.deepEqual(car.position,expected.position);
      assert.deepEqual(car.children[1].instanceMatrix.array,expected.children[1].instanceMatrix.array);
    });
  }
  for (const night of [false,true,false,true]) {
    traffic.update(13.25);
    uninterrupted.update(13.25);
    traffic.setNight(night);
    checkMotion();
    for (const car of cars) {
      assert.equal(car.children[2].geometry===nightLights,night);
      assert.equal(car.children[3].material.map===nightPool,night);
    }
    traffic.update(.05);
    uninterrupted.update(.05);
    checkMotion();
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

test("window light patterns and dust stay local, subdued and disposable in both interiors", () => {
  const { createWindowLightEffects } = require("../src/lib/exploration/window-light-effects.ts");
  for (const interior of ["hospital", "ammons"]) {
    const effects = createWindowLightEffects(interior);
    const floors = effects.group.children.filter(item => item.name === "Soft window light on floor");
    const walls = effects.group.children.filter(item => item.name === "Soft window light on wall");
    const beams = effects.group.children.filter(item => item.name === "Restrained window dust beam");
    const dust = effects.group.getObjectByName("Dust motes in selected window light");
    assert.equal(floors.length, 2);
    assert.equal(walls.length, 2);
    assert.equal(beams.length, 2);
    assert.equal(dust.geometry.getAttribute("position").count, 56);
    assert.ok([...dust.geometry.getAttribute("position").array].every(Number.isFinite));

    const beamMaterial = beams[0].material;
    effects.update(false, true, true, 0.05);
    assert.equal(effects.group.visible, false);
    assert.equal(beamMaterial.uniforms.time.value, 0);
    effects.update(false, true, false, 0.05);
    assert.equal(effects.group.visible, true);
    assert.equal(beamMaterial.uniforms.strength.value, 0.075);
    assert.equal(floors[0].material.opacity, 0.15);
    effects.update(true, true, false, 0.05);
    assert.equal(beamMaterial.uniforms.strength.value, 0.035);
    assert.equal(floors[0].material.opacity, 0.075);

    const resources = new Set();
    effects.group.traverse(item => {
      if (!item.isMesh && !item.isPoints) return;
      resources.add(item.geometry);
      for (const material of Array.isArray(item.material) ? item.material : [item.material]) {
        resources.add(material);
        if (material.map) resources.add(material.map);
      }
    });
    const disposed = new Set();
    for (const resource of resources) resource.addEventListener("dispose", () => disposed.add(resource));
    effects.dispose();
    assert.equal(disposed.size, resources.size);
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

test("each floor has distinct rooms, clear arrivals and a working elevator", t => {
  const model = buildHospital(interiorPlans);
  t.after(() => model.dispose());
  const camera = new PerspectiveCamera(48);
  const follow = createFollowCamera(model.group);
  assert.equal(model.floors.length,5);
  for (const level of levels) {
    const floor = model.floors[level-1];
    assert.ok(floor.group.name.includes(directory[level].hall));
    for (const pose of Object.values(hospitalArrivals)) {
      const p = { ...pose, floor:elevation(level) };
      assert.ok(!floor.obstacles.some(o => blocks(o,p.x,p.z)));
      follow.place(camera,p,1/60,true);
      assert.ok(camera.position.y>p.floor && camera.position.y<p.floor+3.4);
    }
    assert.ok(!nearElevator(hospitalArrivals.hall));
    assert.ok(nearElevator({...hospitalArrivals.hall,x:1.2,z:8}));
    assert.ok(!nearElevator({...hospitalArrivals.hall,x:-.4,z:8}));
    assert.ok(!nearElevator(hospitalArrivals.ward));
    for (const to of levels) {
      if (level===to) continue;
      camera.position.set(0,elevation(level)+1.51,9.4);
      camera.rotation.set(0,0,0);
      const ride = createRide(model,camera,level,to);
      let previous = level;
      for (let frame=0;frame<=Math.ceil(ride.duration*30);frame++) {
        const at = ride.pose(Math.min(frame/30,ride.duration));
        const doors = model.floors[at-1].doors;
        assert.equal(doors.length,2);
        const gap = doors[1].position.z-doors[0].position.z;
        if (Math.abs(camera.position.x-2)<.2) assert.ok(gap>2.85);
        if (previous!==at) {
          assert.equal(gap,1);
          assert.ok(camera.position.x>3);
        }
        previous = at;
      }
      assert.equal(previous,to);
      assert.equal(ride.exit.floor,elevation(to));
      assert.ok(!model.obstacles[to-1].some(o => blocks(o,ride.exit.x,ride.exit.z)));
      assert.equal(camera.position.y,ride.exit.floor+1.51);
      assert.ok(model.floors.every(f => f.doors[1].position.z-f.doors[0].position.z===1));
    }
  }
});

function collectChapelKey(model, reduced) {
  const drawer = model.floors[3].rooms.find(r=>r.number===409).drawer;
  const p = { x:drawer.x, z:drawer.z+1.16, floor:elevation(4), yaw:0, pitch:0 };
  assert.equal(roomAt(model,p).number,409);
  assert.equal(model.key.mesh.parent,drawer.group);
  assert.equal(hospitalAction(model,p),"Open drawer");
  model.key.interact(p);
  assert.equal(model.key.status,"drawer");
  updateRoomDoors(model,p,1,reduced);
  assert.equal(hospitalAction(model,p),"Take key");
  model.key.interact(p);
  assert.equal(model.key.status,"carried");
  assert.equal(model.key.mesh.parent,model.group);
  assert.equal(hospitalAction(model,p),"");
  return p;
}

test("509 stays locked until the ghost collects the key in 409 and turns it in the lock", t => {
  const model = buildHospital(interiorPlans);
  t.after(()=>model.dispose());
  const room = model.floors[4].rooms.find(r=>r.number===509);
  const p = { x:room.side*1.35, z:room.z, floor:elevation(5), yaw:-Math.PI/2, pitch:0 };
  assert.equal(hospitalAction(model,p),"Locked");
  assert.equal(beginRoomEntry(model,p),false);
  updateRoomDoors(model,p,60,false,()=>0);
  assert.equal(room.progress,0);
  assert.ok(blocks(room.barrier,room.side*2,p.z));
  const lounge = collectChapelKey(model,false);
  const camera = new PerspectiveCamera();
  for (const id of [399,125,675]) {
    const ghost = createPlayerGhost(id);
    t.after(()=>ghost.dispose());
    for (let i=0;i<60;i++) {
      lounge.x += .008;
      ghost.update(lounge,i/60,1/60,false,1);
      model.key.update(1/60,false,ghost,camera);
      if (i>=40) {
        const {arm,palm} = ghost.carryHand;
        assert.ok(arm.localToWorld(palm.clone()).distanceTo(model.key.mesh.position)<1e-6);
      }
    }
  }
  assert.equal(hospitalAction(model,p),"Open");
  assert.ok(beginRoomEntry(model,p));
  updateRoomDoors(model,p,model.entry.approach-.43,false);
  model.key.update(.02,false,null,camera,model.entry.reach);
  const tip = model.key.mesh.localToWorld(new Vector3(0,-.25,0));
  assert.ok(tip.distanceTo(room.hinge.localToWorld(new Vector3(.06,.84,1.47)))<.001);
  assert.equal(room.progress,0);
  assert.equal(updateRoomDoors(model,p,2,false),true);
  assert.equal(model.key.status,"used");
  assert.equal(model.key.mesh.visible,false);
  assert.equal(room.progress,1);
  updateRoomDoors(model,{...p,z:0},1,false);
  assert.equal(hospitalAction(model,p),"");
  assert.equal(blocks(room.barrier,room.side*2,room.z),false);
});

test("Admissions note lifts from the staff side, reaches the free hand and can be read again", t => {
  const model = buildHospital(interiorPlans);
  const ghost = createPlayerGhost(399);
  t.after(()=>{ ghost.dispose(); model.dispose(); });
  const p = {x:-7.4,z:.5,floor:0,yaw:Math.PI/2,pitch:0};
  const camera = new PerspectiveCamera();
  const note = model.nearbyNote(p), home = note.mesh.position.clone();
  assert.equal(note.text,"23UNSS");
  assert.ok(!model.obstacles[0].some(o=>blocks(o,p.x,p.z)));
  assert.equal(note.take({...p,x:-5.5}),false);
  assert.equal(note.take({...p,floor:elevation(2)}),false);
  assert.equal(hospitalAction(model,p),"Pick up note");
  for (const carrying of [false,true]) {
    assert.equal(note.take(p),true);
    assert.equal(note.take(p),false);
    ghost.update(p,0,.016,false,1);
    assert.equal(note.update(.7,false,camera,ghost,carrying),false);
    const hand = carrying ? ghost.otherHand : ghost.carryHand;
    const grip = hand.arm.localToWorld(hand.palm.clone());
    assert.ok(note.mesh.position.distanceTo(grip)<.115);
    assert.equal(note.update(.25,false,camera,ghost,carrying),true);
    assert.equal(note.update(.1,false,camera,ghost,carrying),false);
    note.reset();
    assert.ok(note.mesh.visible && note.mesh.position.equals(home));
  }
  assert.ok(note.take(p));
  assert.ok(note.update(.01,true,camera,null,false));
});

test("third person clears the operating table and tucks hands during turns and jumps", t => {
  const model = buildHospital(interiorPlans);
  const ghost = createPlayerGhost(626);
  t.after(() => { ghost.dispose(); model.dispose(); });
  const p = {x:-5,z:0,floor:elevation(3),pitch:0,yaw:0};
  advanceHospital(p,model.obstacles,new Set(["a"]),2,true);
  const edge = -7.2 + 1.12/2;
  assert.ok(p.x-edge >= .41 && p.x-edge < .5);
  const point = new (require("three").Vector3)();
  for (let i=0;i<16;i++) {
    p.yaw = i*Math.PI/8;
    ghost.reset();
    ghost.update(p,0,.016,false,1,undefined,undefined,i%2,model.obstacles[2]);
    ghost.group.updateMatrixWorld(true);
    for (const {arm} of [ghost.carryHand,ghost.otherHand]) {
      const vertices = arm.geometry.attributes.position;
      for (let j=0;j<vertices.count;j++) {
        point.fromBufferAttribute(vertices,j).applyMatrix4(arm.matrixWorld);
        assert.ok(point.x > edge);
      }
    }
  }
  p.x = edge+.25;
  advanceHospital(p,model.obstacles,new Set(["d"]),.2,true);
  assert.ok(p.x-edge > .41);
});

test("crossing a stair landing keeps both connected floors without swapping in a third", t => {
  const model = buildHospital(interiorPlans);
  t.after(()=>model.dispose());
  for (let i=0;i<4;i++) {
    for (const offset of [-.1,0,.1]) {
      const height = elevation(i+1)+1.8+offset;
      model.show(levelAt(height),height);
      assert.deepEqual(model.floors.map(f=>f.group.visible),[0,1,2,3,4].map(j=>j===i || j===i+1));
    }
  }
  model.show(3);
  assert.deepEqual(model.floors.map(f=>f.group.visible),[false,true,true,true,false]);
});

test("laboratory note lifts from the left end of the counter to the second-floor hand", t => {
  const model = buildHospital(interiorPlans);
  const ghost = createPlayerGhost(399);
  t.after(()=>{ ghost.dispose(); model.dispose(); });
  const p = {x:8.12,z:-4.25,floor:elevation(2),yaw:Math.PI,pitch:0};
  assert.ok(!model.obstacles[1].some(o=>blocks(o,p.x,p.z,.41)));
  const note = model.nearbyNote(p);
  assert.equal(note.text,"QQH7F4");
  assert.equal(hospitalAction(model,p),"Pick up note");
  assert.equal(model.nearbyNote({...p,floor:0}),undefined);
  assert.equal(model.nearbyNote({...p,z:-3.2}),undefined);
  assert.ok(note.take(p));
  assert.equal(model.activeNote,note);
  ghost.update(p,0,.016,false,1);
  const camera = new PerspectiveCamera();
  assert.equal(note.update(.7,false,camera,ghost,false),false);
  const {arm,palm} = ghost.carryHand;
  assert.ok(note.mesh.getWorldPosition(palm.clone()).distanceTo(arm.localToWorld(palm.clone()))<.115);
  assert.ok(note.update(.25,false,camera,ghost,false));
  note.reset();
  assert.equal(model.nearbyNote(p),note);
});

test("waiting room poster faces inward above the trim and radiology viewers clear the windows", t => {
  const model = buildHospital(interiorPlans);
  t.after(() => model.dispose());
  const { Texture } = require("three");
  const lobby = model.floors[0];
  const mask = new Texture();
  lobby.addPoster(new Texture(),mask);
  const poster = lobby.group.getObjectByName("Torn waiting room poster");
  assert.equal(poster.material.alphaMap,mask);
  assert.ok(poster.geometry.attributes.normal.getZ(0)<-.99);
  poster.geometry.computeBoundingBox();
  const {min,max} = poster.geometry.boundingBox;
  assert.ok(min.y>1.305 && max.z<4.91 && min.z>4.88);
  const films = interiorPlans.levels[1].boxes.filter(b=>b[6]==="#adbfba");
  assert.equal(films.length,2);
  for (const [x,,z,w] of films) assert.ok(x-w/2 > -8.7 && z < -4.7);
});

test("third-floor cylinders have no overlapping outer walls", () => {
  const cylinders = interiorPlans.levels[2].boxes.filter(piece => piece[7] === "round");
  assert.ok(cylinders.length > 1);
  cylinders.forEach(([x,y,z,w,h,d], i) => {
    for (const [cx,cy,cz,cw,ch,cd] of cylinders.slice(i+1)) {
      if (x !== cx || z !== cz || w !== cw || d !== cd) continue;
      assert.ok(Math.abs(y-cy) >= (h+ch)/2 - 1e-6, `Overlapping cylinders at ${x}, ${z}`);
    }
  });
});

test("third-floor operating room has a clear loop around the table and access to the west cabinets", t => {
  const model = buildHospital(interiorPlans);
  t.after(()=>model.dispose());
  const p = {x:0,z:0,yaw:0,pitch:0,floor:elevation(3)};
  for (const [x,z] of [[-5,0],[-5,-2],[-10.95,-2],[-10.95,2.4],[-5,2.4],[-5,0],[0,0]]) {
    walk(p,model.obstacles[2],p.z-z,x-p.x);
    assert.ok(Math.hypot(p.x-x,p.z-z)<.001);
  }
  walk(p,model.obstacles[2],0,-10);
  assert.ok(p.x < -6 && p.x > -6.65);
});

test("the expanded chapel has a clear center aisle, side aisle and exit", t => {
  const model = buildHospital(interiorPlans);
  t.after(()=>model.dispose());
  const door = interiorPlans.levels[4].rooms.find(room=>room.number===509).leaf;
  assert.deepEqual(door.signs.map(s=>s[0]),["509"]);
  const p = {x:-1.25,z:8,floor:elevation(5),yaw:-Math.PI/2,pitch:0};
  collectChapelKey(model,true);
  assert.ok(beginRoomEntry(model,p));
  updateRoomDoors(model,p,.01,true);
  function move(key, distance) {
    const keys = new Set([key]);
    const frames = Math.ceil(distance/.06);
    for (let i=0;i<frames;i++) {
      const dt = distance/(frames*1.75);
      advanceHospital(p,model.obstacles,keys,dt);
      updateRoomDoors(model,p,dt,false);
    }
  }
  move("w",10);
  assert.ok(p.x < -10 && p.x > -10.36, "altar stops the player beyond the old wall");
  move("s",1.5);
  move("a",3.6);
  assert.ok(p.z>11.5);
  assert.equal(roomAt(model,p).number,509);
  move("s",4.5);
  assert.ok(p.x>-4.3);
  move("w",4.5);
  move("d",3.6);
  move("s",7.6);
  assert.ok(p.x>-2 && p.x<0);
  assert.equal(roomAt(model,p),undefined);
});

test("manual room doors stay open across floor changes and hospital re-entry", t => {
  const model = buildHospital(interiorPlans);
  t.after(() => model.dispose());
  const visited = [];
  const follow = createFollowCamera(model.group);
  const camera = new PerspectiveCamera();
  for (const level of levels) {
    const floor = model.floors[level-1];
    for (const room of floor.rooms) {
      const {z,side} = room;
      if (room.number===509) collectChapelKey(model,true);
      const p = { x:0, z, floor:elevation(level), yaw:side*Math.PI/2, pitch:0 };
      assert.equal(beginRoomEntry(model,p),false);
      assert.ok(blocks(room.barrier,side*2,z));
      stride("w",28);
      assert.ok(p.x*side<2);
      assert.equal(room.progress,0);
      assert.equal(nearbyDoor(model,p),room);
      const { createInteriorGesture } = require("../src/lib/exploration/gesture.ts");
      const { controllerInput } = require("../src/lib/exploration/movement.ts");
      const pad = {mapping:"standard", axes:[0,0,0,0], buttons:[{pressed:true}]};
      let pushes = 0;
      const gesture = createInteriorGesture(() => null, () => {}, () => {
        pushes++;
        assert.equal(beginRoomEntry(model,p),true);
      });
      gesture.select(room,false);
      gesture.select(room,controllerInput(pad).open);
      assert.equal(pushes,0);
      pad.buttons = [{},{},{pressed:true}];
      gesture.select(room,controllerInput(pad).open);
      gesture.select(room,controllerInput(pad).open);
      assert.equal(pushes,1);
      assert.equal(beginRoomEntry(model,p),false);
      assert.equal(updateRoomDoors(model,p,model.entry.approach+.4,false),false);
      assert.equal(room.progress,0);
      assert.ok(room.lever.rotation.x<-.3);
      assert.equal(updateRoomDoors(model,p,.32,false),true);
      assert.ok(room.hinge.rotation.y*side>0 && room.hinge.rotation.y*side<Math.PI/2);
      assert.equal(updateRoomDoors(model,p,.5,false),false);
      assert.ok(!blocks(room.barrier,side*2,z));
      assert.equal(nearbyDoor(model,p),undefined);
      function stride(key,frames) {
        const keys = new Set([key]);
        for (let i=0;i<frames;i++) {
          advanceHospital(p,model.obstacles,keys,.05);
          updateRoomDoors(model,p,.05,false);
        }
      }
      stride("w",32);
      assert.ok(p.x*side>4);
      assert.equal(roomAt(model,p),room);
      follow.place(camera,p,.05,true);
      assert.ok(camera.position.toArray().every(Number.isFinite));
      updateRoomDoors(model,p,30,false);
      assert.equal(room.progress,1);
      stride("s",32);
      assert.ok(Math.abs(p.x)<2);
      assert.equal(roomAt(model,p),undefined);
      p.z=0;
      updateRoomDoors(model,p,1,false);
      assert.equal(room.progress,1);
      updateRoomDoors(model,{...p,floor:elevation(level===1?2:1)},60,true);
      assert.equal(room.progress,1);
      p.z=z;
      assert.equal(beginRoomEntry(model,p),false);
      assert.equal(nearbyDoor(model,p),undefined);
      stride("w",32);
      assert.equal(roomAt(model,p),room);
      stride("s",32);
      p.z=0;
      updateRoomDoors(model,p,.01,true);
      assert.equal(room.progress,1);
      visited.push(room.number);
    }
    const locked = { x:0,z:4,floor:elevation(level),yaw:-Math.PI/2,pitch:0 };
    assert.equal(nearbyDoor(model,locked),undefined);
    advanceHospital(locked,model.obstacles,new Set(["w"]),2);
    assert.ok(locked.x > -2);
  }
  assert.deepEqual(visited,[109,202,301,409,501,509,502]);
  const again = buildHospital(interiorPlans,model.openedRooms);
  t.after(()=>again.dispose());
  assert.equal(again.key.status,"used");
  for (const floor of again.floors) for (const room of floor.rooms) {
    assert.equal(room.progress,1);
    assert.equal(blocks(room.barrier,room.side*2,room.z),false);
  }
});

test("the reaching hand contacts the moving lever before release on either side of the hall", t => {
  const model = buildHospital(interiorPlans);
  t.after(()=>model.dispose());
  const camera = new PerspectiveCamera(55,.6,.05,100);
  const follow = createFollowCamera(model.group);
  for (const [level,id] of [[1,415],[2,125],[3,7],[4,675],[5,undefined],[5,626]]) {
    const room = model.floors[level-1].rooms.find(r=>r.progress===0);
    if (room.number===509) collectChapelKey(model,false);
    const avatar = createPlayerGhost(id);
    t.after(()=>avatar.dispose());
    const p = {x:room.side*1.2,z:room.z-.48,yaw:0,pitch:0,floor:elevation(level)};
    avatar.update(p,0,0,false,1);
    assert.ok(beginRoomEntry(model,p,avatar.preferredHand));
    const entry = model.entry;
    const arm = avatar.group.getObjectByName(entry.reach.side===1 ? "Right hand" : "Left hand") ??
      avatar.group.children[0].children.find(child=>child.name==="Boxing glove" && child.position.x*entry.reach.side>0);
    assert.ok(arm);
    const rest = arm.scale.y;
    let contacts = 0;
    for (let frame=1;frame<180 && model.entry;frame++) {
      const dt = 1/60;
      updateRoomDoors(model,p,dt,false);
      const opacity = follow.place(camera,{...p,yaw:p.yaw+entry.cameraOffset},dt,false);
      avatar.update(p,frame*dt,dt,false,opacity,undefined,model.entry?.reach);
      const time = entry.time-entry.approach;
      if (time<.28 || time>.52) continue;
      assert.equal(opacity,1);
      const grip = room.lever.localToWorld(new Vector3(-room.side*.15,.023,-.11));
      const palm = arm.localToWorld(new Vector3(0,id===125 ? -.49 : -.32,0));
      assert.ok(palm.distanceTo(grip)<.01,`Room ${room.number}, hand gap ${palm.distanceTo(grip)}`);
      // Check the actual fingers or glove surface against the moving brass bar.
      if (!contacts) {
        const toLever = room.lever.matrixWorld.clone().invert().multiply(arm.matrixWorld);
        const vertices = arm.geometry.attributes.position;
        const vertex = new Vector3();
        let touching = false;
        for (let i=0;i<vertices.count;i++) {
          vertex.fromBufferAttribute(vertices,i).applyMatrix4(toLever);
          if (Math.abs(vertex.x+room.side*.15)<=.03 && Math.abs(vertex.y)<=.03 && Math.abs(vertex.z+.07)<=.11) {
            touching = true;
            break;
          }
        }
        assert.ok(touching,`Room ${room.number}, mesh missed the lever`);
      }
      camera.updateMatrixWorld();
      const screen = grip.project(camera);
      assert.ok(Math.abs(screen.x)<1 && Math.abs(screen.y)<1 && screen.z<1);
      contacts++;
    }
    assert.ok(contacts>=12);
    assert.equal(model.entry,null);
    assert.equal(arm.scale.y,rest);
    assert.equal(room.progress,1);
  }
});

test("haunted doors only crack open until manually pushed and stay quiet with reduced motion", t => {
  const model = buildHospital(interiorPlans);
  t.after(() => model.dispose());
  for (const level of levels) for (const room of model.floors[level-1].rooms) {
    const p = {x:0,z:room.z,floor:elevation(level),yaw:0,pitch:0};
    const tick = (seconds,reduced=false) => {
      for (let i=0;i<seconds*20;i++) updateRoomDoors(model,p,.05,reduced,()=>0);
    };
    tick(25,true);
    tick(5);
    assert.equal(room.progress,0);
    tick(2);
    if (![202,409,501].includes(room.number)) {
      tick(30);
      assert.equal(room.progress,0);
      continue;
    }
    assert.ok(room.progress>0 && room.progress<1);
    assert.ok(blocks(room.barrier,room.side*2,p.z));
    p.x=room.side*1.35;
    tick(4);
    assert.ok(room.progress<=.16 && blocks(room.barrier,room.side*2,p.z));
    assert.ok(beginRoomEntry(model,p));
    tick(2);
    assert.equal(room.progress,1);
    p.x=room.side*3;
    tick(30);
    assert.equal(room.progress,1);
    p.x=0;
    p.z=0;
    tick(1);
    assert.equal(room.progress,1);
    p.z=room.z;
    tick(25);
    assert.equal(room.progress,1);
  }
});

test("409 hand closes on the lever before the pull, clears the tray and lifts the key", t => {
  const model=buildHospital(interiorPlans), ghost=createPlayerGhost(399);
  t.after(()=>{ ghost.dispose(); model.dispose(); });
  const drawer=model.floors[3].rooms.find(room=>room.number===409).drawer;
  const p={x:drawer.x-.4,z:drawer.z+1.16,floor:elevation(4),yaw:0,pitch:0};
  const camera=new PerspectiveCamera(), hand=ghost.carryHand;
  function frame(i) {
    updateRoomDoors(model,p,1/60,false);
    ghost.update(p,i/60,1/60,false,1,undefined,model.handReach);
    model.key.update(1/60,false,ghost,camera);
    assert.ok(!blocks(drawer.barrier,p.x,p.z));
    return hand.arm.localToWorld(hand.palm.clone());
  }
  interactDrawer(model,p,hand.side);
  for (let i=0;i<105;i++) {
    const grip=frame(i);
    if (i<39) assert.equal(drawer.progress,0);
    if (drawer.progress>0 && drawer.progress<1) {
      assert.ok(grip.distanceTo(drawer.group.localToWorld(new Vector3(0,.75,.112)))<.03);
      assert.ok(hand.arm.morphTargetInfluences[0]>.95);
    }
  }
  assert.equal(hand.arm.morphTargetInfluences[0],0);
  assert.equal(hospitalAction(model,p),"Take key");
  const home=model.key.mesh.getWorldPosition(new Vector3());
  interactDrawer(model,p,hand.side);
  for (let i=0;i<65;i++) {
    const grip=frame(i);
    if (i<24) assert.ok(home.distanceTo(model.key.mesh.position)<.001);
    if (i>30) assert.ok(grip.distanceTo(model.key.mesh.position)<.001);
  }
  assert.equal(hand.arm.morphTargetInfluences[0],1);
});

test("every drawer can be pulled along its own axis without stepping through furniture", t => {
  const model=buildHospital(interiorPlans);
  t.after(()=>model.dispose());
  for (const [i,floor] of model.floors.entries()) for (const {drawer,number} of floor.rooms) {
    if (!drawer) continue;
    const {x,z,dx,dz}=drawer;
    const p={x:x+dx*1.1,z:z+dz*1.1,floor:elevation(i+1),yaw:0,pitch:0};
    assert.equal(hospitalAction(model,p),"Open drawer");
    interactDrawer(model,p,-1);
    for (let j=0;j<105;j++) {
      updateRoomDoors(model,p,1/60,false);
      assert.ok(!floor.obstacles.some(o=>blocks(o,p.x,p.z)),String(number));
    }
    assert.equal(drawer.progress,1);
  }
});

test("409 drawer stays closed until manually opened, then stays open across floor changes", t => {
  const model = buildHospital(interiorPlans);
  t.after(()=>model.dispose());
  const drawer = model.floors[3].rooms.find(room=>room.number===409).drawer;
  const p = {x:drawer.x,z:drawer.z+1.16,floor:elevation(4),yaw:0,pitch:0};
  const closed = drawer.group.position.clone();
  for (let i=0;i<120;i++) updateRoomDoors(model,p,1,false,()=>0);
  assert.equal(drawer.progress,0);
  assert.ok(closed.equals(drawer.group.position));
  model.key.interact({...p,z:drawer.z+.48});
  assert.equal(drawer.travel,0);
  assert.equal(hospitalAction(model,p),"Open drawer");
  const { controllerInput } = require("../src/lib/exploration/movement.ts");
  const { createInteriorGesture } = require("../src/lib/exploration/gesture.ts");
  const gesture = createInteriorGesture(()=>null,()=>{},()=>model.key.interact(p));
  const pad = {mapping:"standard", axes:[0,0,0,0], buttons:[{pressed:true}]};
  gesture.select("drawer",false);
  gesture.select("drawer",controllerInput(pad).open);
  assert.equal(drawer.travel,0);
  pad.buttons = [{},{},{pressed:true}];
  gesture.select("drawer",controllerInput(pad).open);
  updateRoomDoors(model,p,.36,false);
  assert.ok(drawer.progress>0 && drawer.progress<1);
  assert.equal(model.key.status,"drawer");
  updateRoomDoors(model,p,.5,false);
  assert.equal(drawer.progress,1);
  const opened = drawer.group.position.clone();
  assert.ok(blocks(drawer.barrier,p.x,drawer.z+.55));
  for (const level of [5,1,4]) {
    updateRoomDoors(model,{...p,floor:elevation(level)},60,false,()=>0);
    assert.ok(opened.equals(drawer.group.position));
  }
  assert.equal(hospitalAction(model,p),"Take key");
  gesture.select("drawer",controllerInput(pad).open);
  assert.equal(model.key.status,"drawer");
});

test("haunted drawers move with their collision bounds, wait for clearance and stay open until the visitor leaves", t => {
  const model = buildHospital(interiorPlans);
  t.after(() => model.dispose());
  const seen = [];
  for (const level of levels) for (const room of model.floors[level-1].rooms) {
    const drawer = room.drawer;
    if (!drawer || room.number===409) continue;
    seen.push(room.number);
    const {x,z,dx,dz,barrier,group} = drawer;
    const p = {x:x+.5*dx,z:z+.5*dz,floor:elevation(level),yaw:0,pitch:0};
    const tick = (seconds,reduced=false) => {
      for (let i=0;i<seconds*20;i++) updateRoomDoors(model,p,.05,reduced,()=>.5);
    };
    tick(30,true);
    tick(9);
    assert.equal(drawer.progress,0);
    tick(7);
    assert.ok(drawer.progress>0 && drawer.progress<1);
    assert.ok(!blocks(barrier,p.x,p.z));
    p.x=room.side*4;
    p.z=room.z;
    tick(3);
    assert.equal(drawer.progress,1);
    assert.ok(blocks(barrier,x+.5*dx,z+.5*dz));
    assert.ok(Math.abs(group.position.distanceTo(new Vector3(x,0,z))-.44)<1e-6);
    tick(60);
    assert.equal(drawer.progress,1);
    p.x=0;
    tick(2);
    assert.equal(drawer.progress,1);
    tick(6);
    assert.equal(drawer.progress,0);
    assert.ok(!blocks(barrier,x+.5*dx,z+.5*dz));
  }
  assert.deepEqual(seen,[109,301,501]);
});

test("both stairwells connect all five floors in both directions and stop at the limits", t => {
  const model = buildHospital(interiorPlans);
  t.after(() => model.dispose());
  const camera = new PerspectiveCamera();
  const follow = createFollowCamera(model.group);
  for (const end of [-1,1]) for (const direction of [-1,1]) {
    const initial = direction===1 ? 1 : 5;
    const p = {x:-direction,z:10*end,floor:elevation(initial),pitch:0,yaw:0};
    const keys = new Set(["w"]);
    function move(dx,dz,steps) {
      p.yaw = Math.atan2(dx,-dz);
      for (let i=0;i<steps;i++) {
        const before = p.floor;
        advanceHospital(p,model.obstacles,keys,.05);
        assert.ok(Math.abs(before-p.floor)<.065);
        if (i%8===0) {
          follow.place(camera,p,.05,true);
          assert.ok(camera.position.toArray().every(Number.isFinite));
        }
      }
    }
    for (let n=1;n<=4;n++) {
      move(0,end,70);
      assert.ok(Math.abs(p.z)>15.5);
      assert.ok(Math.abs(p.floor-(elevation(initial)+(n-.5)*direction*3.6))<.001);
      move(direction,0,23);
      move(0,-end,70);
      assert.equal(levelAt(p.floor),initial+n*direction);
      assert.ok(Math.abs(p.z)<11);
      assert.equal(p.onSteps,false);
      move(-direction,0,23);
    }
    move(0,end,70);
    assert.ok(Math.abs(p.z)<12);
    assert.equal(p.floor,elevation(initial+direction*4));
  }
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
  assert.equal(ghost.group.getObjectByName("Tattered robe").castShadow, true);
  const robe = ghost.group.getObjectByName("Tattered robe");
  assert.ok(robe.receiveShadow && robe.material.isMeshPhongMaterial);
  assert.equal(robe.material.emissiveMap, null);
  const shader = {fragmentShader: require("three").ShaderLib.phong.fragmentShader};
  robe.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/traitShade/);
  assert.match(shader.fragmentShader,/spotShadowMap\[0\]/);
  assert.equal(ghost.group.getObjectByName("Ghost contact shadow").castShadow, false);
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

test("the third right-hand chapel Bible opens from the aisle, not at the entrance", t => {
  const {nearbyBible} = require("../src/lib/st-marys/building.ts");
  const model = buildHospital(interiorPlans,new Set([509]));
  t.after(()=>model.dispose());
  const p = {x:-6.12,z:8-.25,floor:elevation(5),yaw:-Math.PI/2,pitch:0};
  assert.equal(hospitalAction(model,p),"Open Bible");
  const center = nearbyBible(model,p);
  assert.ok(floorPlan(interiorPlans,5).boxes.some(([x,y,z,w,h,d,color]) =>
    color==="#29443c" && Math.hypot(x-center.x,y+elevation(5)-center.y,z-center.z)<.001));
  for (const change of [{floor:elevation(4)},{z:8+1.48},{x:-3.1,z:8-1.48},{x:-6.9}]) {
    assert.notEqual(hospitalAction(model,{...p,...change}),"Open Bible");
  }
});
