const test = require("node:test");
const assert = require("node:assert/strict");
const THREE = require("three");
require("./load-typescript.cjs");
const { createAmmonsHouseModel } = require("../src/lib/ammons-house-model.ts");
const { createHouseEntry, createPorchExit, streetView } = require("../src/lib/ammons-entry.ts");
const { createAmmonsInteriorModel } = require("../src/lib/ammons-interior-model.ts");
const { createSeatMotion } = require("../src/lib/ammons-seat.ts");
const { couchSeat } = require("../src/lib/ammons-interior.ts");
const { createHouseGhost } = require("../src/lib/ammons-ghost.ts");
const { advance, housePose, atRoom, currentRoom, floorHeight, frontDoorArrival, rooms, stairs, viewPitch, walk, walkKey } = require("../src/lib/ammons-interior.ts");
const { holderAccess, isSessionForWallet } = require("../src/lib/exploration/access.ts");
const { houseChapters } = require("../src/lib/ammons-house.ts");
const { garyStories } = require("../src/lib/gary-stories.ts");
const { createInteriorGesture } = require("../src/lib/exploration/gesture.ts");
const { hitsClue, hitsLivingRoomBook } = require("../src/lib/ammons-book.ts");

test("the third-person player combines a soft contact shadow with dynamic shadow casting", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(399, undefined, { castShadow: true });
  const shadow = avatar.group.getObjectByName("Player contact shadow");
  assert.ok(shadow instanceof THREE.Mesh);
  assert.ok(shadow.material.map instanceof THREE.DataTexture);
  const { data, width, height } = shadow.material.map.image;
  const alphaAt = (x, y) => data[(y * width + x) * 4 + 3];
  assert.ok(alphaAt(width >> 1, height >> 1) > alphaAt(width >> 1, 0));
  assert.equal(alphaAt(0, 0), 0);
  assert.ok(shadow.material.transparent && !shadow.material.depthWrite);
  assert.equal(shadow.castShadow, false);
  let casters = 0;
  avatar.group.traverse(object => { if (object.isMesh && object.castShadow) casters++; });
  assert.ok(casters > 0);
  avatar.dispose();
});

test("V2 boxing gloves replace both hands and keep the wristwatch on the moving arm", t => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const boxers = ghosts.filter(g => g.traits.some(i => traits[i].category === "Arm Color"));
  assert.equal(boxers.length, 134);
  for (const id of [1, 14, 153, 292, 7, 399, 415, 288]) {
    const ghost = createPlayerGhost(id);
    t.after(() => ghost.dispose());
    const arms = ghost.group.getObjectsByProperty("name", "Boxing glove");
    assert.equal(arms.length, [1, 14, 153, 292].includes(id) ? 2 : 0);
    const watch = ghost.group.getObjectByName("Wristwatch");
    if ([14, 153, 292, 399].includes(id)) {
      assert.equal(watch.parent, arms[0] ?? ghost.group.getObjectByName("Left hand"));
      assert.equal(watch.getObjectByName("Watch dial").geometry.type, "CircleGeometry");
      watch.geometry.computeBoundingBox();
      const bounds = watch.geometry.boundingBox;
      assert.ok(bounds.min.z < -0.016 && bounds.max.z > 0.016);
      assert.ok(bounds.min.y + watch.position.y > -0.29);
      assert.ok(bounds.max.y + watch.position.y < -0.215);
    } else assert.equal(watch, undefined);
    if (!arms.length) continue;
    const pose = atRoom("living");
    ghost.update(pose, 0, 0.016, false, 1);
    for (let frame = 1; frame <= 10; frame++) {
      ghost.update({ ...pose, z: pose.z + frame * 0.03 }, frame * 0.016, 0.016, false, 0.5);
    }
    for (const arm of arms) {
      arm.geometry.computeBoundingBox();
      assert.ok(arm.geometry.boundingBox.min.y < -0.5);
      assert.ok(Math.abs(arm.rotation.x) > 0.1);
      assert.equal(arm.material.opacity, 0.5);
    }
  }
});

test("standard hands follow the two different finger fans in the front artwork", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(146);
  for (const name of ["Left hand", "Right hand"]) {
    const hand = avatar.group.getObjectByName(name);
    assert.ok(hand instanceof THREE.Mesh);
    hand.updateWorldMatrix(true, false);
    const { position, normal } = hand.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
    const center = hand.localToWorld(new THREE.Vector3(0,-0.314,0));
    // Test the spread in the visible pose, after sleeve rotation and body scaling.
    const tips = name === "Left hand"
      ? [[-0.078,0],[-0.06,-0.092],[-0.004,-0.127],[0.05,-0.108],[0.073,-0.051]]
      : [[0.08,0.055],[0.102,-0.036],[0.07,-0.079],[0.037,-0.085],[-0.005,-0.085]];
    for (const [x,y] of tips) {
      const ray = new THREE.Raycaster(new THREE.Vector3(center.x+x,center.y+y,1),new THREE.Vector3(0,0,-1));
      assert.ok(ray.intersectObject(hand,false).length, name + " fingertip " + x + "," + y);
    }
  }
  avatar.dispose();
});

test("V2 painters carry their tools through the arm swing, with only a brush on #288", t => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { painterTool } = require("../src/lib/characters/painter.ts");
  const ids = require("../src/data/v2-painters.json");
  assert.equal(ids.length, 170);
  assert.equal(new Set(ids).size, 170);
  assert.ok(ids.every(id => Number.isInteger(id) && id >= 1 && id <= 750));
  for (const id of ids) {
    assert.equal(painterTool(id, -1), "Paint palette");
    assert.equal(painterTool(id, 1), "Paintbrush");
  }
  for (const [id, brush, palette] of [[7, true, true], [288, true, false], [399, false, false]]) {
    const ghost = createPlayerGhost(id);
    t.after(() => ghost.dispose());
    const pose = atRoom("living");
    ghost.update(pose, 0, 0.016, false, 1);
    for (const [name, expected] of [["Paintbrush", brush], ["Paint palette", palette]]) {
      const prop = ghost.group.getObjectByName(name);
      assert.equal(Boolean(prop), expected);
      if (!prop) continue;
      assert.ok(prop.isMesh && prop.parent.parent.isMesh);
      assert.equal(prop.material, prop.parent.parent.material);
      const before = ghost.group.worldToLocal(prop.getWorldPosition(new THREE.Vector3()));
      pose.z += 0.1;
      ghost.update(pose, 0.1, 0.016, false, 0.4);
      const after = ghost.group.worldToLocal(prop.getWorldPosition(new THREE.Vector3()));
      assert.ok(Math.abs(after.z - before.z) > 0.01);
      assert.equal(prop.material.opacity, 0.4);
    }
  }
});

test("the living-room record player sits on the mantel beneath the picture", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const player = model.group.getObjectByName("Record player");
  assert.ok(player);
  const bounds = new THREE.Box3().setFromObject(player);
  assert.ok(bounds.min.y >= 1.36 && bounds.min.y < 1.37, "the player rests on the mantel");
  assert.ok(bounds.max.y < 1.51);
  assert.ok(bounds.min.x > -0.67 && bounds.max.x < 1.43, "the player fits on the mantel");
  assert.ok(bounds.min.z > -0.92 && bounds.max.z < -0.34, "the player fits within the mantel depth");
  assert.ok(player.children.some(child => child instanceof THREE.InstancedMesh), "the turntable has visible geometry");
  for (const width of [360, 1024]) {
    const camera = new THREE.PerspectiveCamera(68, width / 480, 0.035, 70);
    camera.position.set(0.15, 1.51, 2.63);
    camera.lookAt(0.38, 1.42, -0.4);
    const viewport = { left: 0, top: 0, width, height: 480 };
    assert.ok(hitsClue(camera, model.group, width / 2, 240, viewport, model.recordBounds));
    camera.lookAt(0.38, 2, -0.8);
    assert.equal(hitsClue(camera, model.group, width / 2, 240, viewport, model.recordBounds), false);
  }
});

test("the Gary Works clickable book uses its dedicated book image", () => {
  const story = garyStories.find(item => item.id === "gary-works-ghosts");
  assert.equal(story.bookImage.src, "/worksbook.webp");
  assert.equal(story.image.src, "/steelmill.webp", "the map and story artwork remain unchanged");
});

test("the City Methodist clickable book uses its dedicated book image", () => {
  const story = garyStories.find(item => item.id === "city-methodist-church");
  assert.equal(story.bookImage.src, "/bookcitymed.WEBP");
  assert.equal(story.image.src, "/citymethod.WEBP", "the map and story artwork remain unchanged");
});

test("the Diana of the Dunes clickable book uses its dedicated book image", () => {
  const story = garyStories.find(item => item.id === "diana-of-the-dunes");
  assert.equal(story.bookImage.src, "/bookdiana.WEBP");
  assert.equal(story.image.src, "/beach.webp", "the map and story artwork remain unchanged");
});

test("book taps hit the cover and spines at desktop and mobile sizes, but cannot pass through furniture", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  for (const width of [360, 1080]) {
    const bounds = { left: 24, top: 180, width, height: 520 };
    const camera = new THREE.PerspectiveCamera(70, width / bounds.height, 0.035, 70);
    camera.position.set(0.15, 1.51, 2.63);
    camera.lookAt(-1.17, 0.65, 0.77);
    camera.updateMatrixWorld();
    const hit = target => {
      const point = new THREE.Vector3(...target).project(camera);
      return hitsLivingRoomBook(camera, model.group, bounds.left + (point.x + 1) * width / 2,
        bounds.top + (1 - point.y) * bounds.height / 2, bounds);
    };
    assert.equal(hit([-1.17, 0.71, 0.77]), true, "cover is clickable");
    assert.equal(hit([-0.93, 0.63, 0.94]), true, "spine edge is clickable");
    assert.equal(hit([-1.14, 0.514, 1.32]), false, "loose paper is not the book");
    assert.equal(hitsLivingRoomBook(camera, model.group, 0, 0, bounds), false);
    // View from below the table: the book must not activate through the tabletop.
    camera.position.set(-1.17, 0.25, 0.77);
    camera.lookAt(-1.17, 0.65, 0.77);
    camera.updateMatrixWorld();
    assert.equal(hit([-1.17, 0.65, 0.77]), false);
  }
});

test("the top book floats before a single reveal, settles and cancels on reset", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const book = model.group.getObjectByName("Living room book");
  const cover = book.getObjectByName("Hinged book cover");
  const rest = book.position.clone();
  const rotation = book.quaternion.clone();
  const lift = model.bookLift;
  let reveals = 0;
  const advanceLift = now => lift.update(now, () => reveals++);
  lift.start(0);
  advanceLift(800);
  assert.ok(book.position.y > rest.y + 0.3);
  assert.ok(cover.rotation.x < 0);
  lift.start(900);
  advanceLift(1400);
  assert.ok(cover.rotation.x < -Math.PI / 2, "pages are visible before the note appears");
  assert.equal(reveals, 0);
  advanceLift(1500);
  assert.equal(reveals, 1);
  assert.ok(book.position.y > rest.y + 0.3);
  advanceLift(1800);
  assert.equal(advanceLift(2400), false);
  assert.equal(cover.rotation.x, 0);
  assert.deepEqual(book.position, rest);
  assert.ok(book.quaternion.equals(rotation));
  lift.start(3000);
  advanceLift(3700);
  lift.reset();
  assert.equal(cover.rotation.x, 0);
  assert.equal(advanceLift(5000), false);
  assert.equal(reveals, 1);
  assert.deepEqual(book.position, rest);
});

test("shoe taps get touch padding without capturing drags or going through walls", () => {
  const { hitsPorchShoes } = require("../src/lib/ammons-book.ts");
  const camera = new THREE.PerspectiveCamera(70, 360 / 480, 0.035, 70);
  const room = new THREE.Group(), pair = new THREE.Group();
  room.add(pair);
  pair.userData.bounds = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0, 0, -3), new THREE.Vector3(.4, .3, .4));
  const hit = (x, y, touch) => hitsPorchShoes(camera, room, pair, x, y,
    { left: 0, top: 0, width: 360, height: 480 }, touch);
  assert.equal(hit(220, 240, false), false);
  assert.equal(hit(220, 240, true), true);
  let taps = 0;
  const gesture = createInteriorGesture(hit, () => {}, () => taps++, () => 14);
  const start = { pointerId: 1, pointerType: "touch", clientX: 220, clientY: 240, button: 0, isPrimary: true };
  for (const dx of [12, 24]) {
    gesture.start(start);
    const end = { ...start, clientX: 220 - dx };
    gesture.move(end);
    gesture.end(end);
  }
  assert.equal(taps, 1);
  const wall = new THREE.Mesh(new THREE.BoxGeometry());
  wall.position.z = -1;
  room.add(wall);
  assert.equal(hit(220, 240, true), false);
});

test("Xbox B is available without stick movement or an A action", () => {
  const { controllerInput } = require("../src/lib/exploration/movement.ts");
  const pad = { mapping:"standard", axes:[0,0,0,0], buttons:[{}, {pressed:true}] };
  assert.equal(controllerInput(pad).back,true);
  assert.equal(controllerInput(pad).select,false);
  pad.buttons[1].pressed = false;
  assert.equal(controllerInput(pad),undefined);
});

test("controller menus wait for release, select once with A and dismiss with B", () => {
  const buttons = require("../src/lib/exploration/menu-buttons.ts").menuButtons();
  assert.equal(buttons(true,false), undefined);
  buttons(false,false);
  assert.equal(buttons(true,false), "next");
  assert.equal(buttons(true,false), undefined);
  buttons(false,false);
  assert.equal(buttons(false,false,true), "previous");
  assert.equal(buttons(false,false,true), undefined);
  buttons(false,false);
  assert.equal(buttons(false,true), "close");
  assert.equal(buttons(false,true), undefined);
});

test("Xbox A selects the nearby target once and ignores held presses across dialogs", () => {
  const { controllerInput } = require("../src/lib/exploration/movement.ts");
  const pad = { mapping:"standard", axes:[0,0,0,0], buttons:[{pressed:true}] };
  const pressed = controllerInput(pad).select;
  assert.equal(pressed,true);
  const selected = [];
  let target = "shoes";
  const gesture = createInteriorGesture(() => false, () => {}, item => selected.push(item));
  for (const state of [false,pressed,pressed,undefined,pressed]) gesture.select(target,state);
  for (target of ["groceries", "book", false]) {
    gesture.select(target,false);
    gesture.select(target,pressed);
  }
  assert.deepEqual(selected,["shoes","groceries","book"]);
});

test("book activation tolerates tap jitter but rejects drags, cancelled gestures and secondary touches", () => {
  let opened = 0;
  const turns = [];
  const gesture = createInteriorGesture((x, y) => x >= 90 && x <= 130 && y >= 90 && y <= 130,
    (dx, dy) => turns.push([dx, dy]), () => opened++);
  const pointer = (x = 100, y = 100, id = 1) => ({ pointerId: id, clientX: x, clientY: y, button: 0, isPrimary: id === 1 });
  gesture.start(pointer());
  gesture.end(pointer());
  assert.equal(opened, 1);
  gesture.start(pointer());
  gesture.move(pointer(104, 103));
  gesture.end(pointer(104, 103));
  assert.equal(opened, 2);
  assert.deepEqual(turns, [], "small tap movement must not rotate the camera");
  gesture.start(pointer());
  gesture.move(pointer(120));
  gesture.move(pointer());
  gesture.end(pointer());
  assert.equal(opened, 2, "dragging away and back must not open the note");
  assert.deepEqual(turns, [[20, 0], [-20, 0]]);
  gesture.start(pointer());
  gesture.cancel();
  gesture.end(pointer());
  gesture.start(pointer());
  gesture.start(pointer(100, 100, 2));
  gesture.end(pointer());
  gesture.start(pointer(40));
  gesture.end(pointer());
  assert.equal(opened, 2);
  gesture.start(pointer());
  gesture.end(pointer(120));
  assert.equal(opened, 2, "release displacement is checked even without a move event");
  gesture.start(pointer());
  gesture.end(pointer());
  assert.equal(opened, 3, "a fresh tap still works after cancellation");
});

test("entry arcs from the orbit to the front, opens the door and crosses onto the porch", t => {
  const model = createAmmonsHouseModel();
  t.after(() => model.dispose());
  const hinge = model.door.position.clone();
  for (const start of [[10, 7.5, 14], [0, 2.3, -7.75], [-8, 2.3, 0.25], [8, 4, 0.25]]) {
    const camera = new THREE.PerspectiveCamera(42, 0.7, 0.1, 70);
    camera.position.set(...start);
    const entry = createHouseEntry(camera, model.door);
    assert.equal(entry.pose(0), 0);
    assert.ok(camera.position.distanceTo(new THREE.Vector3(...start)) < 1e-6);
    assert.equal(Math.abs(model.door.rotation.y), 0);
    for (let frame = 1; frame <= 100; frame++) {
      entry.pose(entry.duration * frame / 100);
      const { x, y, z } = camera.position;
      assert.ok(y > 5 || Math.abs(x) > 2.75 || z < -3.5 || z > 3.95 ||
        (Math.abs(x + 0.59) < 0.1 && model.door.rotation.y < -1.4));
    }
    assert.equal(entry.pose(entry.duration), 1);
    assert.deepEqual(model.door.position, hinge);
    assert.ok(camera.position.z < hinge.z);
    model.group.updateMatrixWorld(true);
    const handle = model.door.getObjectByName("Door handle").getWorldPosition(new THREE.Vector3());
    assert.ok(handle.z < hinge.z - 0.7);
  }
  const interior = createAmmonsInteriorModel();
  t.after(() => interior.dispose());
  const person = { ...frontDoorArrival };
  assert.equal(currentRoom(person), "porch");
  walk(person, interior.obstacles, 1.6, 0);
  assert.equal(currentRoom(person), "living");
});

test("exiting from either end of the porch clears the swinging door and restores the street view", t => {
  const interior = createAmmonsInteriorModel();
  const exterior = createAmmonsHouseModel();
  t.after(() => { interior.dispose(); exterior.dispose(); });
  const door = interior.frontDoor;
  const bounds = new THREE.Box3();
  for (const pose of [frontDoorArrival, atRoom("porch"), { ...frontDoorArrival, x: -2.7, z: 4.5, yaw: 8.4 }]) {
    const camera = new THREE.PerspectiveCamera(70, 0.7, 0.035, 70);
    assert.equal(currentRoom(pose), "porch");
    const shot = createPorchExit(camera, door, pose);
    assert.equal(shot.pose(0), 0);
    assert.equal(camera.position.x, pose.x);
    assert.equal(camera.position.z, pose.z);
    for (let i = 0; i <= 100; i++) {
      shot.pose(shot.duration * i / 100);
      bounds.setFromObject(door);
      assert.ok(bounds.distanceToPoint(camera.position) > camera.near);
    }
    assert.equal(shot.pose(shot.duration), 1);
    assert.ok(camera.position.z > 4.7 && door.rotation.y < -1.4);
    assert.ok(camera.getWorldDirection(new THREE.Vector3()).z > 0.99);
  }
  for (const aspect of [0.6, 2]) {
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 70);
    const street = streetView(aspect);
    camera.position.copy(street);
    const pullback = createHouseEntry(camera, exterior.door);
    assert.equal(pullback.pose(pullback.duration), 1);
    assert.equal(pullback.pose(0), 0);
    assert.ok(camera.position.distanceTo(street) < 1e-6);
    assert.equal(Math.abs(exterior.door.rotation.y), 0);
  }
});

test("the house has finite exterior geometry contained within its street base", () => {
  const model = createAmmonsHouseModel();
  const bounds = new THREE.Box3().setFromObject(model.group);
  assert.ok(bounds.min.toArray().every(Number.isFinite));
  assert.ok(bounds.max.toArray().every(Number.isFinite));
  assert.ok(bounds.min.x >= -7.1 && bounds.max.x <= 7.1);
  assert.ok(bounds.min.z >= -7.1 && bounds.max.z <= 7.1);
  assert.ok(bounds.min.y >= -0.3 && bounds.max.y < 8);
  model.group.traverse(object => {
    if (!object.isMesh) return;
    assert.ok([...object.geometry.attributes.position.array].every(Number.isFinite));
  });
  const roof = model.group.getObjectByName("Porch hip roof");
  assert.ok(roof);
  const normals = roof.geometry.getAttribute("normal");
  for (let index = 0; index < normals.count; index++) assert.ok(normals.getY(index) > 0, "porch roof must face upward");
  const soil = new THREE.Box3().setFromObject(model.group.getObjectByName("Cutaway street base"));
  const street = model.group.children.find(object => object.isInstancedMesh && object.material.color.getHexString() === "4a504c");
  assert.ok(new THREE.Box3().setFromObject(street).max.y > soil.max.y, "the street must sit above the base, not be buried inside it");
  model.dispose();
});

test("both street names have outward-facing, unmirrored lettering on both sides", () => {
  const model = createAmmonsHouseModel();
  for (const name of ["Carolina St street sign", "E 39th Ave street sign"]) {
    const sign = model.group.getObjectByName(name);
    assert.ok(sign);
    assert.ok(sign.position.x > 2.7 && sign.position.z > 3.8);
    assert.equal(sign.children.length, 2);
    const [front, back] = sign.children;
    assert.equal(front.geometry, back.geometry, "both faces use the same unmirrored UVs");
    assert.equal(front.material, back.material);
    assert.equal(front.rotation.y, 0);
    assert.equal(back.rotation.y, Math.PI);
    assert.ok(front.position.z > 0.018 && back.position.z < -0.018, "lettering sits outside the board");
  }
  model.dispose();
});

test("repeated siding, window frames, trees and fence boards share a bounded number of draw calls", () => {
  const model = createAmmonsHouseModel();
  let drawCalls = 0, instances = 0;
  model.group.traverse(object => {
    if (object.isMesh) drawCalls++;
    if (object.isInstancedMesh) instances += object.count;
  });
  assert.ok(instances > 500);
  assert.ok(drawCalls <= 40, `exterior uses ${drawCalls} draw calls`);
  model.dispose();
});

test("yellow blinds are on the inside face of all five front porch windows", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const blinds = model.group.children.find(object =>
    object.isInstancedMesh && object.material.color.getHexString() === "c9b77f");
  assert.ok(blinds);
  assert.equal(blinds.count, 5 * 18);
  for (let index = 0; index < blinds.count; index++) {
    const matrix = new THREE.Matrix4();
    blinds.getMatrixAt(index, matrix);
    assert.ok(matrix.elements[14] < 4.83, "each blind slat must face the front porch interior");
  }
});

test("the kitchen pendant adds a cached shadow-casting light with day and night intensity", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const light = model.group.children.find(object =>
    object.isSpotLight && Math.abs(object.position.z + 2.94) < 0.001);
  assert.ok(light);
  assert.equal(light.castShadow, true);
  assert.deepEqual([light.shadow.mapSize.width, light.shadow.mapSize.height], [512, 512]);
  assert.equal(light.shadow.autoUpdate, false);
  assert.equal(light.position.y, 2.12, "the beam starts below the kitchen shade");
  model.setNight(true);
  assert.equal(light.intensity, 2.8);
  model.setNight(false);
  assert.equal(light.intensity, 0.8);
});

test("daylight turns off the porch light and exiting releases each geometry and material", () => {
  const model = createAmmonsHouseModel();
  const light = model.group.children.find(object => object.isPointLight);
  model.setNight(false);
  assert.equal(light.intensity, 0);
  model.setNight(true);
  assert.ok(light.intensity > 0);
  const resources = new Set();
  model.group.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
  });
  const disposed = new Set();
  for (const resource of resources) resource.addEventListener("dispose", () => disposed.add(resource));
  model.dispose();
  assert.equal(disposed.size, resources.size);
  assert.equal(model.group.children.length, 0);
});

test("all three case file entries use the existing sourced Ammons story chapters", () => {
  const story = garyStories.find(item => item.id === "ammons-house");
  assert.equal(houseChapters.length, 3);
  assert.equal(new Set(houseChapters.map(item => item.id)).size, 3);
  assert.deepEqual(houseChapters.map(item => item.section), [0, 1, 2]);
  for (const entry of houseChapters) {
    assert.ok(story.sections[entry.section]?.paragraphs[0]);
  }
});

test("the house requires one ghost and the public hospital rule requires two in any combination", () => {
  for (const [og,v2,house,hospital] of [
    [undefined, undefined, false, false], [0n,0n,false,false],
    [1n,undefined,true,false], [0n,1n,true,false],
    [2n,0n,true,true], [0n,2n,true,true], [1n,1n,true,true], [3n,2n,true,true],
  ]) {
    assert.deepEqual(holderAccess([og,v2]), { canAccessHouse: house, canAccessHospital: hospital });
  }
});

test("a server session only unlocks the wallet address it verified", () => {
  assert.equal(isSessionForWallet(undefined, "0xabc"), false);
  assert.equal(isSessionForWallet("0xabc", undefined), false);
  assert.equal(isSessionForWallet("0xabc", "0xdef"), false);
  assert.equal(isSessionForWallet("0xAbC", "0xaBc"), true);
});

test("living-room entrance and stair landing have a single exposed floor surface", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  model.group.updateMatrixWorld(true);
  const meshes = [];
  model.group.traverse(object => { if (object.isMesh) meshes.push(object); });
  for (const [x, z] of [[-0.76, 3.08], [2.71, -1.0], [2.71, -1.045]]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 0.3, z), new THREE.Vector3(0, -1, 0));
    const hits = ray.intersectObjects(meshes, false);
    const exposed = hits.filter(hit => Math.abs(hit.point.y) < 0.001);
    assert.equal(exposed.length, 1, `floor at ${x}, ${z} must not share its surface with masonry or a stair riser`);
    assert.equal(exposed[0].object.geometry.type, "PlaneGeometry");
    assert.ok(hits.every(hit => hit === exposed[0] || hit.point.y <= -0.004), "supporting geometry stays below the floor finish");
  }
});

test("the stairwell has continuous walls between the masonry and upper floor", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  model.group.updateMatrixWorld(true);
  const walls = model.group.children.filter(item => item.geometry?.type === "BoxGeometry");
  for (const y of [-0.22, -0.2, -0.1, -0.005, 0.01]) {
    // Sightlines from the landing and partway up the flight.
    for (const [x, z, dx, dz] of [[2.5, -4, 0, -1], [2.7, -4, 1, 0],
      [2.7, -2.5, -1, 0], [2.7, -2.5, 1, 0], [2.7, -1.7, 1, 0]]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, 0, dz), 0, 0.9);
      assert.ok(ray.intersectObjects(walls, false).length, `open seam at ${x}, ${y}, ${z} toward ${dx}, ${dz}`);
    }
  }
});

test("each marked spine opens its own Explore Gary story and returns to the shelf", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const { bookcase } = model;
  const camera = new THREE.PerspectiveCamera(68, 0.75, 0.035, 70);
  camera.position.set(2.35, 1.6, 1.1);
  const opened = [];
  const read = story => opened.push(story.id);
  for (const book of bookcase.books) {
    const rest = book.spine.position.clone();
    camera.lookAt(rest.x, rest.y, 2.43);
    const hit = bookcase.books.filter(item => hitsClue(camera, model.group, 180, 240,
      { left: 0, top: 0, width: 360, height: 480 }, item.bounds));
    assert.deepEqual(hit.map(item => item.story.id), [book.story.id]);
    bookcase.start(book, 0);
    bookcase.update(350, camera, read);
    assert.ok(book.spine.position.z < rest.z - 0.1);
    bookcase.reset();
    bookcase.update(1800, camera, read);
    assert.ok(book.spine.position.equals(rest));
    bookcase.start(book, 0);
    const before = opened.length;
    bookcase.update(1540, camera, read);
    assert.equal(opened.length, before);
    assert.ok(book.halves[0].rotation.y < -1.4 && book.halves[1].rotation.y > 1.4);
    assert.ok(book.spine.quaternion.angleTo(camera.quaternion) < 1e-6);
    bookcase.update(1720, camera, read);
    assert.equal(opened.at(-1), book.story.id);
    bookcase.update(1900, camera, read);
    bookcase.update(3000, camera, read);
    assert.ok(book.halves.every(half => half.rotation.y === 0));
    assert.ok(book.spine.quaternion.equals(new THREE.Quaternion()));
    assert.ok(book.spine.position.distanceTo(rest) < 1e-6);
  }
  assert.deepEqual(opened.sort(), garyStories.filter(s => s.id !== "ammons-house").map(s => s.id).sort());
});

test("the cup can be tapped from the couch, sipped and returned or interrupted", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const cup = model.group.getObjectByName("Coffee cup");
  const rest = cup.position.clone();
  const camera = new THREE.PerspectiveCamera(68, 0.75, 0.035, 70);
  camera.position.set(couchSeat.x, 1.24, couchSeat.z);
  camera.rotation.set(couchSeat.pitch, -couchSeat.yaw, 0, "YXZ");
  camera.updateMatrixWorld();
  const tap = rest.clone().project(camera);
  assert.ok(hitsClue(camera, model.group, (1 + tap.x) * 180, (1 - tap.y) * 240,
    { left: 0, top: 0, width: 360, height: 480 }, model.coffee.bounds));
  for (const interrupt of [false, true]) {
    model.coffee.start(0);
    assert.ok(model.coffee.update(1250, camera, false));
    assert.ok(cup.position.distanceTo(camera.position) < 0.3);
    const cupUp = new THREE.Vector3(0, 1, 0).applyQuaternion(cup.quaternion);
    assert.ok(cupUp.dot(camera.getWorldDirection(new THREE.Vector3())) < -0.3);
    if (interrupt) model.coffee.reset();
    else assert.equal(model.coffee.update(2400, camera, false), false);
    assert.deepEqual(cup.position, rest);
    assert.ok(cup.quaternion.equals(new THREE.Quaternion()));
  }
});

test("couch motion clears the table and returns from a changed gaze to the original view", () => {
  for (const start of [atRoom("living"), { ...atRoom("living"), x: 2.6, z: 0.9, yaw: -7.8 }]) {
    const sit = createSeatMotion(start, couchSeat, true);
    const looking = { ...couchSeat, yaw: 4.7, pitch: 0.4 };
    const rise = createSeatMotion(looking, start, false);
    for (const [motion, from, to, low, high] of [[sit, start, couchSeat, 1.51, 1.24], [rise, looking, start, 1.24, 1.51]]) {
      for (const [time, pose, height] of [[0, from, low], [motion.duration, to, high]]) {
        const frame = motion.sample(time);
        assert.ok(Math.hypot(frame.x - pose.x, frame.z - pose.z, frame.height - height) < 1e-6);
        assert.ok(Math.cos(frame.yaw - pose.yaw) > 0.99999 && Math.abs(frame.pitch - pose.pitch) < 1e-6);
      }
      for (let i = 0; i <= 100; i++) {
        const p = motion.sample(motion.duration * i / 100);
        assert.ok(Math.abs(p.x + 1.18) > 0.41 || Math.abs(p.z - 1.12) > 0.67);
      }
    }
  }
});

test("room shortcuts land on clear floor and a visitor can walk through both main-floor openings", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  for (const name of Object.keys(rooms)) {
    const pose = atRoom(name);
    assert.equal(currentRoom(pose), name);
    assert.equal(floorHeight(pose), name === "basement" ? stairs.floor : 0);
    const { x, z } = pose;
    advance(pose, model.obstacles, new Set(["w"]), 0.12);
    assert.ok(Math.hypot(pose.x - x, pose.z - z) > 0.2, name);
  }
  const person = { ...atRoom("living"), yaw: 0 };
  const move = (forward, right) => walk(person, model.obstacles, forward, right);
  move(0, -0.91);
  move(-1.45, 0);
  assert.equal(currentRoom(person), "porch");
  move(1.45, 0);
  assert.equal(currentRoom(person), "living");
  move(0, -1.16);
  move(4.6, 0);
  assert.equal(currentRoom(person), "kitchen");
  move(-4.6, 0);
  assert.equal(currentRoom(person), "living");
});

test("the basement is reachable on foot in both directions with a continuous eye height", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const person = { ...atRoom("living"), yaw: 0 };
  const move = (forward, right) => walk(person, model.obstacles, forward, right);
  move(1.05, 0);
  move(0, 2.55);
  for (let i = 0; i < 56; i++) {
    const y = floorHeight(person);
    move(0.1, 0);
    assert.ok(Math.abs(floorHeight(person) - y) < 0.12);
  }
  assert.equal(floorHeight(person), stairs.floor);
  move(0, -2.63);
  move(-3, 0);
  assert.equal(currentRoom(person), "basement");
  assert.ok(person.z > -1.1 && person.x < 0.2);
  move(3, 0);
  move(0, 2.63);
  move(-5.6, 0);
  assert.equal(currentRoom(person), "living");
  assert.equal(floorHeight(person), 0);
  assert.ok(Math.abs(person.z - 1.58) < 0.001);
});

test("large steps cannot cross the fireplace, stairs divider or perimeter walls", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const person = { ...atRoom("living"), yaw: 0 };
  walk(person, model.obstacles, 20, 0);
  assert.ok(person.z > -0.25 && person.z < 0.25);
  walk(person, model.obstacles, 0, 20);
  assert.ok(person.x < 3.55);
  walk(person, model.obstacles, 2, 0);
  assert.ok(floorHeight(person) < 0);
  walk(person, model.obstacles, 0, -20);
  assert.ok(person.x > stairs.wallX);
  walk(person, model.obstacles, 20, 0);
  assert.ok(person.z > -4.6);
});

test("walk controls follow the stairs in either direction without tilting the rooms", () => {
  assert.equal(walkKey("W"), "w");
  assert.equal(walkKey("ArrowUp"), "ArrowUp");
  assert.equal(walkKey("Tab"), undefined);
  const pose = atRoom("living");
  assert.equal(viewPitch(pose), pose.pitch);
  pose.x = 2.7;
  pose.z = (stairs.bottomZ + stairs.topZ) / 2;
  assert.ok(viewPitch(pose) < pose.pitch);
  pose.yaw = Math.PI;
  assert.ok(viewPitch(pose) > pose.pitch);
  pose.z = stairs.bottomZ;
  pose.downstairs = true;
  assert.equal(viewPitch(pose), pose.pitch);
});

test("kitchen flies wait for a visitor, move, disperse and rest before returning", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const { mesh, update } = model.flies;
  const eye = new THREE.Vector3(-1.6, 1.5, -2);
  const advanceSwarm = (seconds, inside) => {
    for (let i = 0; i < seconds * 30; i++) update(1 / 30, inside, eye);
  };
  advanceSwarm(60, false);
  advanceSwarm(3, true);
  assert.equal(mesh.visible, false);
  advanceSwarm(9, true);
  assert.equal(mesh.visible, true);
  assert.ok(mesh.count >= 14 * 4 && mesh.count <= 22 * 4);
  const before = mesh.instanceMatrix.array.slice();
  update(1 / 30, true, eye);
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
  assert.notDeepEqual(mesh.instanceMatrix.array, before);
  advanceSwarm(15, false);
  assert.equal(mesh.visible, false);
  advanceSwarm(25, true);
  assert.equal(mesh.visible, false);
  for (let i = 0; i < 31 && !mesh.visible; i++) advanceSwarm(1, true);
  assert.equal(mesh.visible, true);
});

test("grocery note follows the door and ignores taps on the bare door", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const { refrigerator, groceryBounds } = model;
  const camera = new THREE.PerspectiveCamera(68, 0.75, 0.035, 70);
  camera.position.set(1.59, 1.51, -1.75);
  for (const angle of [0, 0.55, 1.18]) {
    refrigerator.rotation.y = angle;
    for (const y of [0.41, -0.1]) {
      camera.lookAt(refrigerator.localToWorld(new THREE.Vector3(-0.428, y, 0.102)));
      assert.equal(hitsClue(camera, model.group, 180, 240,
        { left: 0, top: 0, width: 360, height: 480 }, groceryBounds, refrigerator), y > 0);
    }
  }
});

test("the refrigerator liner stays inside the shell without overlapping the rear side edges", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  model.group.updateMatrixWorld(true);
  const fixtures = model.group.children.filter(object => object.isMesh);
  for (const side of [-1, 1]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(1.2 + side * 0.6, 1.2, -4.495),
      new THREE.Vector3(-side, 0, 0), 0, 0.11);
    const hits = ray.intersectObjects(fixtures, false);
    assert.equal(hits.length, 1, "only the outer shell should face the kitchen");
  }
  const inside = new THREE.Raycaster(new THREE.Vector3(1.2, 1.2, -4), new THREE.Vector3(0, 0, -1));
  const [back] = inside.intersectObjects(fixtures, false);
  assert.ok(Math.abs(back.point.z + 4.475) < 1e-5, "the liner still closes the compartment");
});

test("kitchen doors swing independently, close fully and rest between visits", t => {
  let seed = 3860;
  t.mock.method(Math, "random", () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const doors = model.group.children.filter(o => /^(Cabinet |Refrigerator door)/.test(o.name));
  assert.equal(doors.length, 4);
  const openings = doors.map(() => []);
  const closedAt = doors.map(() => 0);
  const angles = doors.map(() => 0);
  for (let tick = 1; tick <= 2100; tick++) {
    const changed = model.updateKitchenDoors(0.1, false);
    assert.equal(changed, doors.some((door, i) => door.rotation.y !== angles[i]));
    doors.forEach((door, i) => {
      const angle = door.rotation.y;
      assert.ok(Math.abs(angle - angles[i]) < 0.1, "door must not snap");
      if (angle && !angles[i]) {
        if (closedAt[i]) assert.ok(tick - closedAt[i] >= 550);
        openings[i].push(tick);
      }
      if (!angle && angles[i]) closedAt[i] = tick;
      angles[i] = angle;
    });
  }
  assert.ok(openings.every(times => times.length >= 2));
  assert.equal(new Set(openings.map(times => times[0])).size, doors.length);
});

test("kitchen doors hold open during a visit and reverse if the visitor returns mid-close", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const doors = model.group.children.filter(o => /^(Cabinet |Refrigerator door)/.test(o.name));
  const angles = () => doors.map(door => Math.abs(door.rotation.y));
  function advanceDoors(ticks, inKitchen) {
    for (let i = 0; i < ticks; i++) model.updateKitchenDoors(0.1, inKitchen);
  }
  advanceDoors(750, true);
  const open = angles();
  assert.ok(open.every(angle => angle > 0.7));
  for (let i = 0; i < 600; i++) assert.equal(model.updateKitchenDoors(0.1, true), false);
  advanceDoors(1, false);
  for (let i = 0; i < 65 && angles().every((angle, j) => angle === open[j]); i++) {
    advanceDoors(1, false);
  }
  assert.ok(angles().some((angle, j) => angle < open[j]));
  advanceDoors(10, false);
  const closing = angles();
  advanceDoors(1, true);
  assert.ok(angles().every((angle, i) => angle >= closing[i] && angle - closing[i] < 0.1));
  advanceDoors(100, true);
  assert.deepEqual(angles(), open);
  advanceDoors(120, false);
  assert.ok(angles().every(angle => angle === 0));
});

test("the basement chair only vanishes and returns offscreen, with its collision boundary", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const chair = model.group.getObjectByName("Basement chair");
  const camera = new THREE.PerspectiveCamera(60, 1, 0.035, 70);
  const view = new THREE.Frustum();
  const count = model.obstacles.length;
  function look(yaw, seconds) {
    camera.rotation.y = yaw;
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    model.updateChair(seconds, view, camera.position);
  }
  camera.position.set(-0.56, stairs.floor + 1.51, 2.7);
  look(Math.PI, 60);
  assert.ok(chair.visible, "the first visit starts with a chair");
  look(0, 60);
  assert.ok(chair.visible);
  look(0.61, 60);
  assert.ok(chair.visible, "the center is offscreen but the edge is still visible");
  look(Math.PI, 0.03);
  assert.equal(chair.visible, false);
  assert.equal(model.obstacles.length, count - 1);
  const walker = { ...atRoom("basement"), x: -0.56, z: 1.54, yaw: 0 };
  walk(walker, model.obstacles, 1, 0);
  assert.ok(Math.abs(walker.z - 0.54) < 0.001);
  look(0, 60);
  assert.equal(chair.visible, false, "the empty spot is being watched");
  camera.position.z = walker.z;
  camera.rotation.x = 1;
  look(Math.PI, 60);
  assert.equal(chair.visible, false, "cannot reappear around a visitor");
  camera.position.z = 2.7;
  camera.rotation.x = 0;
  look(Math.PI, 0.03);
  assert.ok(chair.visible);
  assert.equal(model.obstacles.length, count);
});

test("indoor rendering batches props, changes with daylight and disposes its resources", () => {
  const model = createAmmonsInteriorModel();
  const meshes = model.group.children.filter(item => item.isMesh);
  assert.ok(meshes.length < 35);
  assert.ok(meshes.reduce((n, mesh) => n + mesh.count, 0) > 400);
  const bounds = new THREE.Box3().setFromObject(model.group);
  assert.ok([...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite));
  const reliefProfiles = new Set();
  const materials = new Set(meshes.flatMap(mesh => Array.isArray(mesh.material) ? mesh.material : [mesh.material]));
  for (const material of materials) {
    const shader = {
      uniforms: {},
      vertexShader: "#include <project_vertex>",
      fragmentShader: "#include <color_fragment>\n#include <normal_fragment_maps>",
    };
    material.onBeforeCompile(shader);
    if (!shader.uniforms.weatherNoise) continue;
    for (const [profile, source] of [
      ["wood", /float weatherWood = 1\.0/],
      ["metal", /float weatherMetal = 1\.0/],
      ["plaster", /float weatherPlaster = 1\.0/],
      ["tile", /float weatherTile = 1\.0/],
    ]) if (source.test(shader.fragmentShader)) reliefProfiles.add(profile);
  }
  for (const profile of ["wood", "metal", "plaster", "tile"])
    assert.ok(reliefProfiles.has(profile), `missing Ammons ${profile} relief`);
  const light = model.group.children.find(item => item.isHemisphereLight);
  const windowLight = model.group.children.find(item =>
    item.isPointLight && item.position.x === 3 && item.position.z === 1.3);
  const lamp = model.group.children.find(item =>
    item.isPointLight && item.position.x === -2.74 && item.position.z === -0.41);
  const characterShadow = model.group.getObjectByName("Ammons dynamic character shadow");
  assert.ok(windowLight && lamp && characterShadow?.isDirectionalLight && characterShadow.castShadow);
  model.setNight(true);
  const night = light.intensity;
  assert.equal(characterShadow.intensity, 0.5);
  assert.equal(characterShadow.color.getHexString(), "b8c5e0");
  assert.equal(windowLight.intensity, 2.4);
  assert.equal(windowLight.color.getHexString(), "91addb");
  assert.equal(lamp.intensity, 5.4);
  model.setNight(false);
  assert.ok(light.intensity > night);
  assert.equal(characterShadow.intensity, 0.65);
  assert.equal(characterShadow.color.getHexString(), "fff0d6");
  assert.equal(windowLight.intensity, 6.8);
  assert.equal(windowLight.color.getHexString(), "c9e2ff");
  assert.equal(lamp.intensity, 1.4);
  const resources = new Set(meshes.flatMap(mesh => [mesh, mesh.material, mesh.geometry]));
  const disposed = new Set();
  for (const resource of resources) resource.addEventListener("dispose", () => disposed.add(resource));
  model.dispose();
  assert.equal(disposed.size, resources.size);
  assert.equal(model.group.children.length, 0);
});

function wanderingGhost(t, seed) {
  const texture = new THREE.Texture();
  const ghost = createHouseGhost(texture, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  t.after(() => { ghost.dispose(); texture.dispose(); });
  return ghost;
}

test("random glides reach every room through clear passages and follow the stairs in both directions", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const eye = new THREE.Vector3(10, 1.51, 10); // Isolate hauntings from the close-up fade.
  for (const seed of [15, 77, 1566]) {
    const ghost = wanderingGhost(t, seed);
    const p = ghost.group.position, prev = p.clone();
    const visited = new Set();
    let climbed = false, descended = false;
    const cloth = ghost.group.getObjectByName("Tattered robe");
    let hidden = 0, returns = 0;
    const roomAt = p => currentRoom({ x: p.x, z: p.z, downstairs: p.y === stairs.floor });
    for (let i = 0; i < 12000; i++) {
      const yaw = ghost.group.rotation.y;
      const opacity = cloth.material.opacity;
      ghost.update(0.05, eye, false);
      assert.ok(Math.abs(ghost.group.rotation.y - yaw) < 0.104, "turn without snapping");
      assert.ok(Math.abs(cloth.material.opacity - opacity) < 0.09, "fade without popping");
      if (p.distanceTo(prev) >= 0.094) {
        assert.ok(!ghost.group.visible && opacity === 0, "only relocate while fully hidden");
        assert.ok(hidden >= 6 && hidden <= 17.1);
        assert.notEqual(roomAt(p), roomAt(prev));
        returns++;
      } else {
        climbed ||= p.y > prev.y;
        descended ||= p.y < prev.y;
      }
      hidden = ghost.group.visible ? 0 : hidden + 0.05;
      const pose = { x: p.x, z: p.z, downstairs: p.y === stairs.floor };
      if (ghost.group.visible) visited.add(currentRoom(pose));
      assert.ok(Math.abs(floorHeight(pose) - p.y) < 0.001);
      for (const o of model.obstacles) {
        if (o.downstairs !== pose.downstairs) continue;
        const dx = Math.max(0, o.left - p.x, p.x - o.right);
        const dz = Math.max(0, o.back - p.z, p.z - o.front);
        assert.ok(Math.hypot(dx, dz) > 0.33, "leave room for the flared collar");
      }
      prev.copy(p);
    }
    assert.ok(returns > 5);
    assert.ok(climbed && descended);
    assert.deepEqual(visited, new Set(Object.keys(rooms)));
  }
});

test("the ghost chooses its own route and gaze regardless of the visitor's room", t => {
  const a = wanderingGhost(t, 175), b = wanderingGhost(t, 175), other = wanderingGhost(t, 514);
  const still = new THREE.Vector3(0, 1.51, 2);
  const moving = new THREE.Vector3();
  const shortcuts = Object.keys(rooms).map(atRoom);
  const headA = a.group.getObjectByName("Recessed hood").parent;
  const headB = b.group.getObjectByName("Recessed hood").parent;
  let differentRooms = false, lingered = false;
  const roomOf = ({ x, y, z }) => currentRoom({ x, z, downstairs: y === stairs.floor });
  const previous = a.group.position.clone();
  for (let i = 0; i < 2400; i++) {
    const pose = shortcuts[Math.floor(i / 37) % shortcuts.length];
    moving.set(pose.x, floorHeight(pose) + 1.51, pose.z);
    a.update(1 / 30, still, false);
    b.update(1 / 30, moving, false);
    other.update(1 / 30, still, false);
    assert.ok(a.group.position.equals(b.group.position));
    assert.equal(a.group.rotation.y, b.group.rotation.y);
    assert.equal(headA.rotation.y, headB.rotation.y);
    differentRooms ||= roomOf(a.group.position) !== roomOf(other.group.position);
    lingered ||= i > 120 && a.group.position.equals(previous);
    previous.copy(a.group.position);
  }
  assert.ok(differentRooms, "different random choices should produce different trips");
  assert.ok(lingered, "pause occasionally after leaving the starting point");
});

test("reduced motion freezes wandering and the close-up fade still prevents clipping", t => {
  const ghost = wanderingGhost(t, 25);
  const eye = new THREE.Vector3(0, 1.51, 2);
  for (let i = 0; i < 40; i++) ghost.update(0.1, eye, false);
  const p = ghost.group.position.clone();
  const yaw = ghost.group.rotation.y;
  const cloth = ghost.group.getObjectByName("Tattered robe");
  const rest = cloth.morphTargetInfluences.slice();
  eye.copy(p);
  eye.y += 1.51;
  ghost.update(0, eye, true);
  assert.equal(ghost.group.visible, false);
  eye.x += 3;
  for (let i = 0; i < 45; i++) ghost.update(0.1, eye, true);
  assert.equal(ghost.group.visible, true);
  assert.ok(p.equals(ghost.group.position));
  assert.equal(ghost.group.rotation.y, yaw);
  assert.deepEqual(cloth.morphTargetInfluences, rest);
  for (let i = 0; i < 45; i++) ghost.update(0.1, eye, false);
  assert.ok(p.distanceTo(ghost.group.position) > 0.1);
  assert.notDeepEqual(cloth.morphTargetInfluences, rest);
});

test("the textured ghost has depth, bounded geometry and releases its GPU resources", () => {
  const art = new THREE.Texture();
  const ghost = createHouseGhost(art);
  const resources = new Set();
  let triangles = 0;
  ghost.group.traverse(mesh => {
    if (!mesh.isMesh) return;
    resources.add(mesh.geometry);
    resources.add(mesh.material);
    if (mesh.material.map && mesh.material.map !== art) resources.add(mesh.material.map);
    triangles += mesh.geometry.index.count / 3;
    for (const attribute of Object.values(mesh.geometry.attributes)) {
      assert.ok(attribute.array.every(Number.isFinite));
    }
  });
  for (const name of ["Tattered robe", "Pleated collar", "Recessed hood"]) {
    const part = ghost.group.getObjectByName(name);
    assert.equal(part.material.map, art);
    assert.ok(part.material.isMeshPhongMaterial);
    assert.equal(part.material.emissiveMap, null);
    assert.equal(part.material.emissive.getHex(), 0);
    assert.equal(part.receiveShadow, true);
    assert.equal(part.castShadow, true);
    const bounds = new THREE.Box3().setFromObject(part, true);
    assert.ok(bounds.max.z - bounds.min.z > 0.12, name);
  }
  assert.equal(ghost.group.getObjectByName("Curled hood tip").castShadow, true);
  assert.equal(ghost.group.getObjectByName("Ghost contact shadow").castShadow, false);
  assert.ok(triangles < 35000);
  const disposed = new Set();
  for (const resource of resources) resource.addEventListener("dispose", () => disposed.add(resource));
  ghost.dispose();
  art.dispose();
  assert.equal(disposed.size, resources.size);
  assert.equal(ghost.group.children.length, 0);
});

test("third person keeps the player in frame across room jumps and the full staircase", t => {
  const { createFollowCamera } = require("../src/lib/exploration/follow.ts");
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const follow = createFollowCamera(model.group);
  const poses = [{ ...frontDoorArrival }];
  for (const name of Object.keys(rooms)) {
    const pose = atRoom(name);
    walk(pose, model.obstacles, 1.23, 0);
    assert.equal(currentRoom(pose), name);
    poses.push(pose);
  }
  for (let i = 0; i <= 28; i++) {
    const z = stairs.topZ + (stairs.bottomZ - stairs.topZ) * i / 28;
    poses.push({ ...frontDoorArrival, x: 2.77, z });
  }
  for (const aspect of [0.71, 2.65]) {
    const camera = new THREE.PerspectiveCamera(THREE.MathUtils.clamp(86 - 13 * aspect, 57, 79), aspect, 0.035, 70);
    for (const pose of poses) {
      const before = { ...pose };
      const opacity = follow.place(camera, housePose(pose), 1 / 30, true);
      assert.deepEqual(pose, before);
      assert.ok(opacity > 0.8, "player visible at " + pose.z);
      camera.updateMatrixWorld();
      for (const height of [0.59, 1.11]) {
        const projected = new THREE.Vector3(pose.x, floorHeight(pose) + height, pose.z).project(camera);
        assert.ok(Math.max(...projected.toArray().map(Math.abs)) <= 1, "in frame at " + pose.z);
      }
    }
  }
});

test("the follow camera retracts before walls and clears them again after orbiting", () => {
  const { createFollowCamera } = require("../src/lib/exploration/follow.ts");
  const room = new THREE.Group();
  const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
  wall.setMatrixAt(0, new THREE.Matrix4().makeScale(5, 3, 0.1).setPosition(0, 1.5, 1));
  room.add(wall);
  const follow = createFollowCamera(room);
  const camera = new THREE.PerspectiveCamera();
  const pose = { ...frontDoorArrival, x: 0, z: 0, yaw: Math.PI };
  follow.place(camera, pose, 0.033, true);
  assert.ok(camera.position.z < -1.8);
  pose.yaw = 0;
  follow.place(camera, pose, 0.033, false);
  assert.ok(camera.position.z > 0 && camera.position.z < 0.9);
  pose.yaw = Math.PI;
  for (let i = 0; i < 30; i++) follow.place(camera, pose, 0.033, false);
  assert.ok(camera.position.z < -1.8);
});

test("the V2 avatar faces its travel direction, stays put during an orbit and follows the basement floor", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  for (const id of [undefined, 399, 146, 292, 415, 484]) {
    const avatar = createPlayerGhost(id);
    const pose = atRoom("basement");
    avatar.update(housePose(pose), 0, 0.033, false, 1);
    const initial = avatar.group.rotation.y;
    pose.yaw += Math.PI;
    avatar.update(housePose(pose), 1, 0.033, false, 1);
    assert.equal(avatar.group.rotation.y, initial);
    pose.x += 0.1;
    avatar.update(housePose(pose), 2, 0.033, true, 1);
    assert.ok(Math.abs(Math.sin(avatar.group.rotation.y) - 1) < 1e-6);
    assert.equal(avatar.group.position.y, stairs.floor);
    const bounds = new THREE.Box3().setFromObject(avatar.group, true);
    assert.ok(bounds.max.y > stairs.floor + 1.4 && bounds.max.y < stairs.floor + 1.7);
    assert.ok(bounds.min.y >= stairs.floor);
    avatar.dispose();
  }
});

test("Pet Ghost fabric uses the same black spot shader treatment as character sheets", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(467);
  const pet = avatar.group.getObjectByName("Pet Ghost");
  assert.ok(pet);
  assert.notEqual(pet.material, pet.children[0].material, "the face keeps the regular character material");

  const { position, petUv } = pet.geometry.attributes;
  assert.equal(petUv.count, position.count);
  const indices = pet.geometry.index.array;
  assert.equal(indices.length, 13 * 64 * 6, "one quad per segment between rings");
  const last = Math.max(...indices);
  for (const [name, attr] of Object.entries(pet.geometry.attributes)) {
    assert.ok(last < attr.count, "WebGL must be able to fetch every " + name);
  }
  assert.notEqual(avatar.group.getObjectByName("Pet leash").material, pet.material,
    "the cord has no petUv attribute");
  assert.ok(petUv.array.every(value => value >= 0 && value <= 1));
  const colors = pet.geometry.attributes.color;
  assert.ok(colors.getX(8 * 65 + 4) < colors.getX(8 * 65) - 0.18,
    "fold valleys should be substantially darker than raised ridges");

  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} };
  pet.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /float petSpots\(vec2 uv\)/);
  assert.match(shader.fragmentShader, /petSpots\(vPetUv\)/);
  assert.match(shader.fragmentShader, /vec2 grid = uv \* vec2\(80\.0, 112\.0\)/);
  avatar.dispose();
});

test("swapping V2 ghosts keeps front and side views and continues a turn", () => {
  const { createPlayerGhost, createPlayerMotion } = require("../src/lib/characters/player.ts");
  const motion = createPlayerMotion();
  const pose = atRoom("living");
  let avatar = createPlayerGhost(399, motion);
  const update = () => avatar.update(pose, 1, 0.016, false, 1);
  update();
  const facing = avatar.group.rotation.y;
  for (const id of [146, 292]) {
    pose.yaw += Math.PI / 2;
    update();
    avatar.dispose();
    avatar = createPlayerGhost(id, motion);
    update();
    assert.equal(avatar.group.rotation.y, facing);
  }
  pose.x += Math.cos(facing) * 0.1;
  pose.z -= Math.sin(facing) * 0.1;
  update();
  const turning = avatar.group.rotation.y;
  assert.ok(turning > facing);
  avatar.dispose();
  avatar = createPlayerGhost(484, motion);
  assert.equal(avatar.group.rotation.y, turning);
  update();
  assert.ok(avatar.group.rotation.y > turning && avatar.group.rotation.y < facing + Math.PI / 2);
  avatar.reset();
  update();
  assert.equal(avatar.group.rotation.y, Math.PI - pose.yaw);
  avatar.dispose();
});

test("the walkable cloak ripples at the hem and settles with reduced motion", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(399);
  const pose = atRoom("living");
  const influences = avatar.sheet.mesh.morphTargetInfluences;
  assert.equal(influences.length, 2);
  avatar.update(pose, 0, 1 / 30, false, 1);
  const rest = influences.slice();
  avatar.update(pose, 1, 1 / 30, false, 1);
  assert.notDeepEqual(influences, rest);
  avatar.update(pose, 1, 1 / 30, true, 1);
  assert.deepEqual(influences, [0, 0]);
  avatar.dispose();
});

test("each V2 sheet uses a distinct WebP shared by the cloak and both animated sleeves", async () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const sharp = require("sharp");
  const path = require("node:path");
  const urls = new Set();
  for (const [index, trait] of traits.entries()) {
    if (trait.category !== "Sheet Color") continue;
    const example = ghosts.find(g => g.traits.includes(index));
    const avatar = createPlayerGhost(example.id);
    const { mesh, material, url } = avatar.sheet;
    assert.equal(mesh.name, trait.value);
    assert.ok(url && !urls.has(url));
    urls.add(url);
    const art = await sharp(path.join(__dirname, "../public", url)).metadata();
    assert.deepEqual([art.format, art.width, art.height], ["webp", 960, 1344]);
    const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /float smallRightHemFold = smoothstep/);
    assert.match(shader.fragmentShader, /0\.17 \+ 0\.08 \* smallRightHemFold/);
    assert.match(shader.fragmentShader, /float sheetSpots\(vec2 uv\)/);
    assert.match(shader.fragmentShader, /sheetSpots\(vMapUv\) \* paint\.a/);
    if (trait.value === "Glitch White") {
      assert.match(shader.fragmentShader, /clothPosition\.y > 0\.3\) paint\.a \*= smoothstep\(0\.0, 0\.11, clothPosition\.z\)/);
    } else {
      assert.doesNotMatch(shader.fragmentShader, /clothPosition\.y > 0\.3\) paint\.a \*= smoothstep/);
    }
    const parts = [];
    avatar.group.traverse(o => { if (o.material === material) parts.push(o); });
    assert.equal(parts.length, 3);
    for (const part of parts) {
      const { uv, position, foldInk } = part.geometry.attributes;
      assert.equal(foldInk.count, position.count);
      assert.equal(foldInk.itemSize, 4);
      assert.ok(foldInk.array.every(Number.isFinite));
      assert.ok(foldInk.getZ(0) < 0 && foldInk.getZ(foldInk.count - 1) > 0);
      assert.equal(uv.count, position.count);
      assert.ok(uv.array.every(v => v >= 0 && v <= 1));
    }
    avatar.update(atRoom("living"), 0, 0.03, false, 0.5);
    assert.equal(material.opacity, 0.5);
    avatar.dispose();
  }
  assert.equal(urls.size, 16);
  for (const [id, finish] of [[288, "Lavender"], [484, "Cool Blue"], [675, "Charcoal"]]) {
    const avatar = createPlayerGhost(id);
    assert.equal(avatar.sheet.mesh.name, finish);
    avatar.dispose();
  }
});

test("Tie Dye sleeves preserve the source print registration", async () => {
  const { createSheet } = require("../src/lib/characters/sheet.ts");
  const sharp = require("sharp");
  const path = require("node:path");
  const sheet = createSheet("Tie Dye", 455);
  const { data, info } = await sharp(path.join(__dirname, "../public/ghost-sheets/tie-dye.webp"))
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const sleeves = [-1, 1].map(side => sheet.sleeve(side));
  for (const sleeve of sleeves) {
    const uv = sleeve.geometry.attributes.uv;
    for (let vertex = 0; vertex < uv.count; vertex++) {
      const x = Math.round(uv.getX(vertex) * info.width);
      const y = Math.round((1 - uv.getY(vertex)) * info.height);
      assert.ok(data[(y * info.width + x) * 4 + 3] > 200, `opaque Tie Dye at sleeve vertex ${vertex}`);
    }
    sleeve.geometry.dispose();
  }
  const leftUv = sleeves[0].geometry.attributes.uv;
  for (const [row, height] of [[5, -0.115], [6, -0.048], [7, 0.014]]) {
    const t = (height + 0.208) / 0.328;
    const px = 650 + (818 - 650) * t - (54 - 26 * t);
    const py = 966 - 308 * t + 36;
    const vertex = row * 40 + 30;
    assert.ok(Math.abs(leftUv.getX(vertex) - (px - 500) / info.width) < 1 / info.width);
    assert.ok(Math.abs(leftUv.getY(vertex) - (1 - (py - 250) / info.height)) < 1 / info.height);
  }
  sheet.mesh.geometry.dispose();
  sheet.threads.geometry.dispose();
  sheet.threads.material.dispose();
  sheet.material.dispose();
});

test("Glitch White keeps its front print and places most RGB fragments close behind the cloak", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(141);
  const fragments = avatar.group.getObjectByName("Glitch Fragments");
  assert.ok(fragments);
  assert.equal(fragments.children.length, 15);
  assert.equal(fragments.children.filter(part => part.position.z < -0.1).length, 13);
  assert.equal(fragments.children.filter(part => part.position.z > 0.1).length, 2);
  assert.equal(fragments.children.filter(part => part.position.y > 0.9 && part.position.z < 0).length, 5);
  const ratios = fragments.children.map(part => part.geometry.parameters.width / part.geometry.parameters.height);
  assert.ok(ratios.some(ratio => ratio < 0.7));
  assert.ok(ratios.some(ratio => ratio > 2));
  assert.ok(ratios.some(ratio => ratio > 0.85 && ratio < 1.15));

  const plain = createPlayerGhost(44);
  assert.equal(plain.group.getObjectByName("Glitch Fragments"), undefined);
  avatar.dispose();
  plain.dispose();
});

test("cloak UVs keep dark source edges away from the front-back seams", () => {
  const { createSheet } = require("../src/lib/characters/sheet.ts");
  const { mesh, threads, material } = createSheet("Red", 146);
  const uv = mesh.geometry.attributes.uv;
  assert.ok(uv.getX(24) < 0.82);
  assert.ok(uv.getX(72) > 0.23);
  mesh.geometry.dispose();
  threads.geometry.dispose();
  threads.material.dispose();
  material.dispose();
});

test("sheet material uses a restrained clean contour", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(146);
  const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
  avatar.sheet.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /float inkOutline = 1\.0 - smoothstep\(0\.08, 0\.24, inkFacing\)/);
  assert.match(shader.fragmentShader, /inkOutline \*= step\(0\.2, clothPosition\.y\)/);
  assert.doesNotMatch(shader.fragmentShader, /varying vec3 vInkPosition|float inkWobble|float retrace/);
  avatar.dispose();
});

test("contact shading follows fitted gear and stays off light effects and the floor", t => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(110, undefined, { castShadow: true });
  t.after(() => avatar.dispose());
  const { mesh, material } = avatar.sheet;
  const { contactAO, position } = mesh.geometry.attributes;
  assert.equal(contactAO.count, position.count);
  assert.ok(contactAO.normalized);
  const cap = [], chest = [];
  for (let i=0; i<position.count; i++) {
    const h = position.getY(i);
    if (h > 1.03) cap.push(contactAO.getX(i));
    if (h > .55 && h < .66 && position.getZ(i) > .14) chest.push(contactAO.getX(i));
  }
  const mean = values => values.reduce((a,b) => a+b,0)/values.length;
  assert.ok(mean(cap) > mean(chest) + .05);
  assert.ok(Math.max(...contactAO.array) <= 96);
  const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /outgoingLight \*= 1.0 - vContactAO/);
  assert.equal(avatar.group.getObjectByName("Player contact shadow").geometry.attributes.contactAO, undefined);
  const pack = createPlayerGhost(292, undefined, { castShadow: true });
  t.after(() => pack.dispose());
  assert.equal(pack.group.getObjectByName("Backpack sparks and flames").geometry.attributes.contactAO, undefined);
});

test("cloth has filtered woven relief, metal keeps its gloss and boots have a matte tread", () => {
  const { createSheet } = require("../src/lib/characters/sheet.ts");
  for (const name of ["Cool Blue", "24K", "Metallic"]) {
    const sheet = createSheet(name);
    const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
    sheet.material.onBeforeCompile(shader);
    assert.equal(shader.fragmentShader.includes("float relief"), name === "Cool Blue");
    if (name === "Cool Blue") assert.match(shader.fragmentShader, /fwidth\(clothPosition\)/);
    else assert.ok(sheet.material.shininess >= 60);
    sheet.mesh.geometry.dispose();
    sheet.material.dispose();
    sheet.threads.geometry.dispose();
    sheet.threads.material.dispose();
  }
  const { createEquipment } = require("../src/lib/characters/equipment.ts");
  const { layers } = createEquipment("Outside Clothes", "#ffffff", "Guitar");
  const [upper, tread, guitar] = layers.map(layer => layer.material);
  assert.ok(tread.shininess < upper.shininess && upper.shininess < guitar.shininess);
  layers.forEach(layer => layer.material.dispose());
});

test("Orange Patch keeps its light-blue patch on the front, not the sides or back", () => {
  const { createSheet } = require("../src/lib/characters/sheet.ts");
  const sheet = createSheet("Orange Patch", 86);
  const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
  sheet.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /orangeBlueFront/);
  assert.match(shader.fragmentShader, /0\.30 \+ \(paintUv\.x - 0\.44\) \* 1\.25/);
  assert.match(shader.fragmentShader, /orangeBlueSource/);
  assert.match(shader.fragmentShader, /smoothstep\(0\.23, 0\.245, paintUv\.y\)/);
  assert.match(shader.fragmentShader, /smoothstep\(0\.10, 0\.16, clothPosition\.z\)/);
  sheet.mesh.geometry.dispose();
  sheet.threads.geometry.dispose();
  sheet.threads.material.dispose();
  sheet.material.dispose();
});

test("hand-drawn outlines thicken limbs and gear", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const compile = material => {
    const shaderType = material instanceof THREE.MeshLambertMaterial ? "lambert" :
      material instanceof THREE.MeshPhongMaterial ? "phong" : undefined;
    assert.ok(shaderType, "character materials use a supported shaded material");
    const shader = { ...THREE.ShaderLib[shaderType], uniforms: {} };
    material.onBeforeCompile(shader);
    return shader;
  };
  const assertHandDrawn = material => {
    const shader = compile(material);
    assert.match(shader.vertexShader, /varying vec3 vInkPosition/);
    assert.match(shader.fragmentShader, /float inkWobble/);
    assert.doesNotMatch(shader.fragmentShader, /inkNoise\(gl_FragCoord/);
    assert.match(shader.fragmentShader, /float overlapInk/);
    return shader;
  };
  const assertWobbledWithoutThickening = material => {
    const shader = compile(material);
    assert.match(shader.vertexShader, /varying vec3 vInkPosition/);
    assert.match(shader.vertexShader, /vInkPosition = position/);
    assert.match(shader.fragmentShader, /float inkWobble/);
    assert.match(shader.fragmentShader, /float retrace/);
    assert.doesNotMatch(shader.fragmentShader, /inkNoise\(gl_FragCoord/);
    assert.doesNotMatch(shader.fragmentShader, /float inkWidth|overlapInk/);
  };
  const avatar = createPlayerGhost(146);
  assertHandDrawn(avatar.group.getObjectByName("Left hand").material);
  assertWobbledWithoutThickening(avatar.layers.find(layer => layer.url?.startsWith("/ghost-heads/")).material);
  assertHandDrawn(avatar.group.getObjectByName("Gold Chain").material);
  for (const category of ["Pants Color", "Shoe Color", "Back Item"]) {
    const traitIndex = traits.findIndex(trait => trait.category === category);
    const token = ghosts.find(ghost => ghost.traits.includes(traitIndex));
    const equipment = createPlayerGhost(token.id);
    const prefix = category === "Pants Color" ? "/ghost-pants/" :
      category === "Shoe Color" ? "/ghost-shoes/" : "/ghost-backs/";
    const layer = equipment.layers.find(item => item.url?.startsWith(prefix) ||
      (category === "Shoe Color" && item.material.defines?.BOOT_ART));
    assert.ok(layer, prefix);
    const shader = assertHandDrawn(layer.material);
    if (category === "Shoe Color") {
      assert.match(shader.fragmentShader, /vInkPosition\.xy \* 19\.0\) - 0\.5\) \* 0\.286/);
    } else {
      assert.match(shader.fragmentShader, /vInkPosition\.xy \* 19\.0\) - 0\.5\) \* 0\.440/);
    }
    equipment.dispose();
  }
  const randomItems = createPlayerGhost(405);
  const item = randomItems.layers.find(layer => layer.url?.startsWith("/ghost-items/"));
  assert.ok(item);
  assertHandDrawn(item.material);
  randomItems.dispose();
  avatar.dispose();
});

test("Afro Puffs preserve the drawn curls, green ties and center part", () => {
  const { createHeadwear } = require("../src/lib/characters/headwear.ts");
  const { group, layers } = createHeadwear({ "Head Item": "Afro Puffs" });
  const hair = layers.find(layer => layer.url === "/ghost-heads/afro-puffs.webp");
  function atPixel(x, y) {
    const origin = new THREE.Vector3((x - 312) * 0.00096, 1.39 - y * 0.000815, 1);
    return new THREE.Raycaster(origin, new THREE.Vector3(0, 0, -1)).intersectObject(group);
  }
  for (const [x, y] of [[153,130], [460,135], [242,292], [396,294], [280,325], [345,316]]) {
    const [front] = atPixel(x, y);
    assert.equal(front.object.material, hair.material);
    assert.ok(Math.abs(front.uv.x * 624 - x) < 0.1);
    assert.ok(Math.abs((1 - front.uv.y) * 440 - y) < 0.1);
  }
  assert.equal(atPixel(312, 310).length, 0);
  // Both lower locks must reach the same depth in front of and behind the sheet.
  const [left, right] = group.getObjectsByProperty("name", "Parted Hair");
  for (const [x, y] of [[52,325],[80,349],[101,370],[119,385]]) {
    const near = atPixel(312-x,y).filter(hit => hit.object === left);
    const far = atPixel(312+x,y).filter(hit => hit.object === right);
    assert.ok(near.length && far.length);
    assert.ok(Math.abs(near[0].point.z - far[0].point.z) < 0.002);
    assert.ok(Math.abs(near.at(-1).point.z - far.at(-1).point.z) < 0.002);
  }
  for (const [x,y,part] of [[230,277,"Afro Puff"], [408,281,"Afro Puff"],
    [256,311,"Parted Hair"], [386,307,"Parted Hair"]]) {
    const hits = atPixel(x, y);
    const tie = hits.filter(h => h.object.name === "Green Hair Tie");
    const strand = hits.filter(h => h.object.name === part);
    assert.ok(tie[0].distance < strand.at(-1).distance && strand[0].distance < tie.at(-1).distance);
  }
});

test("puff sides sample the inner curls and stitched patches cross the hat seam", () => {
  const { createHeadwear } = require("../src/lib/characters/headwear.ts");
  const puffs = createHeadwear({ "Head Item": "Afro Puffs" }).group;
  const clusters = puffs.getObjectsByProperty("name", "Afro Puff");
  assert.equal(clusters.length, 2);
  for (const puff of clusters) {
    const { position, profile } = puff.geometry.attributes;
    for (const side of [-1, 1]) {
      let edge = 0;
      for (let i = 1; i < position.count; i++) {
        if (side * position.getX(i) > side * position.getX(edge)) edge = i;
      }
      assert.ok(profile.getX(edge) > 0.99);
      assert.ok(Math.abs(profile.getY(edge)*624 - (position.getX(edge) < 0 ? 152 : 463)) < 50);
    }
  }
  for (const [head, part, width, height, row] of [
    ["Baseball Cap", "Cap Crown", 365, 239, 90],
    ["Santa Hat", "Santa Hat Tail", 700, 642, 186],
  ]) {
    const mesh = createHeadwear({ "Head Item": head }).group.getObjectByName(part);
    const { position, uv, profile } = mesh.geometry.attributes;
    let center = 0, distance = Infinity;
    for (let i = 0; i < position.count; i++) {
      if (position.getX(i) <= 0) continue;
      const d = Math.abs((1-uv.getY(i))*height-row) + 1000*Math.abs(position.getZ(i));
      if (d < distance - 1e-5 || (Math.abs(d-distance)<1e-5 && position.getX(i)>position.getX(center))) {
        center = i;
        distance = d;
      }
    }
    assert.ok(distance < 5);
    assert.equal(profile.getX(center), 0);
    assert.ok(Math.abs(uv.getX(center-1)-uv.getX(center+1))*width < 0.1);
  }
});

test("Dumbo ears show the correct artwork and left/right orientation from either side", () => {
  const { createHeadwear } = require("../src/lib/characters/headwear.ts");
  const { group, layers } = createHeadwear({ "Head Item": "Dumbo Ears" });
  for (const side of [1, -1]) {
    const url = side === 1 ? "/ghost-heads/dumbo-ears.webp" : "/ghost-heads/dumbo-ears-back.webp";
    const material = layers.find(layer => layer.url === url).material;
    const u = [-0.25, -0.22, 0.22, 0.25].map(x => {
      const ray = new THREE.Raycaster(new THREE.Vector3(side * x, 0.99, side), new THREE.Vector3(0, 0, -side));
      const [hit] = ray.intersectObject(group);
      assert.equal(hit.object.material, material);
      return hit.uv.x;
    });
    assert.ok(u[0] < u[1] && u[1] < 0.5 && u[2] > 0.5 && u[2] < u[3]);
  }
});

test("Dumbo ears, pigtails and hats have continuous side normals and color transitions", () => {
  const { createHeadwear } = require("../src/lib/characters/headwear.ts");
  for (const head of ["Dumbo Ears", "Pigtails", "Baseball Cap", "Santa Hat"]) {
    const { group, layers } = createHeadwear({ "Head Item": head });
    const joins = new Map();
    let matched = 0, blended = 0;
    group.updateMatrixWorld(true);
    group.traverse(mesh => {
      if (!layers.some(layer => layer.material === mesh.material)) return;
      const { position, normal, profile } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const n = new THREE.Vector3().fromBufferAttribute(normal, i);
        assert.ok(Math.abs(n.length()-1) < 0.001, head + " " + mesh.name);
        const weight = profile.getX(i);
        if (weight > 0 && weight < 1) blended++;
        if (head !== "Dumbo Ears" || weight !== 1) continue;
        const key = new THREE.Vector3().fromBufferAttribute(position, i).toArray()
          .map(v => Math.round(v * 1e6)).join(",");
        const prior = joins.get(key);
        if (prior && prior.material !== mesh.material) {
          assert.ok(prior.n.distanceTo(n) < 1e-5);
          matched++;
        } else joins.set(key, { material: mesh.material, n });
      }
    });
    assert.ok(blended > 0, head);
    if (head === "Dumbo Ears") assert.ok(matched > 100);
  }
});

test("head items, headbands and antennae stack independently for every V2 combination", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const combinations = new Set(), files = new Set();
  for (const ghost of ghosts) {
    const names = ghost.traits.map(i => traits[i]).filter(t =>
      ["Head Item", "Headband", "Antennae"].includes(t.category)).map(t => t.value).sort();
    if (combinations.has(names.join())) continue;
    combinations.add(names.join());
    const avatar = createPlayerGhost(ghost.id);
    const layers = avatar.layers.filter(layer => layer.url?.startsWith("/ghost-heads/"));
    if (names.includes("Dumbo Ears")) names.push("Dumbo Ears Back");
    assert.deepEqual(layers.map(layer => layer.url).sort(),
      names.map(name => "/ghost-heads/" + name.toLowerCase().replaceAll(" ", "-") + ".webp").sort());
    avatar.update(atRoom("living"), 0, 0.03, false, 0.4);
    for (const { url, material } of layers) {
      assert.ok(require("node:fs").existsSync(require("node:path").join(__dirname, "../public", url)));
      files.add(url);
      assert.equal(material.opacity, 0.4);
    }
    avatar.dispose();
  }
  assert.equal(files.size, 14);
});

test("headbands shade their edges on sheet-colored ghosts", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(85);
  let headband;
  avatar.group.traverse(part => {
    if (part.name === "Headband") headband = part;
  });
  assert.ok(headband);
  const color = headband.geometry.getAttribute("color");
  assert.ok(color);
  assert.equal(headband.material.vertexColors, true);
  const rowShade = row => color.getX(row*97);
  assert.ok(rowShade(3) > rowShade(0));
  assert.ok(rowShade(3) > rowShade(6));
  avatar.dispose();
});

test("transparent Santa Hat texture pixels do not reveal the red base material", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(144);
  const hat = avatar.layers.find(layer => layer.url === "/ghost-heads/santa-hat.webp");
  assert.ok(hat);
  assert.equal(hat.material.alphaTest, 0.25);
  const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
  hat.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /diffuseColor\.rgb = art\.rgb/);
  assert.match(shader.fragmentShader, /diffuseColor\.a \*= art\.a/);
  avatar.dispose();
});

test("the Santa Hat tail and pom-pom sway with walking and turning", t => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(144);
  t.after(() => avatar.dispose());
  const flop = avatar.group.getObjectByName("Santa Hat Flop");
  const pom = avatar.group.getObjectByName("Santa Hat Pom-Pom");
  assert.ok(flop && pom);
  assert.equal(pom.parent, flop);

  const pose = atRoom("living");
  avatar.update(pose, 0, 0.016, false, 1);
  for (let i = 0; i < 10; i++) {
    pose.z += 0.06;
    avatar.update(pose, 0.016 * (i + 1), 0.016, false, 1);
  }
  assert.ok(Math.abs(flop.rotation.x) > 0.01);
  assert.ok(Math.abs(flop.rotation.z) > 0.01);

  pose.x += 0.1;
  avatar.update(pose, 0.2, 0.016, false, 1);
  assert.ok(Math.abs(flop.rotation.y) > 0.002);

  avatar.update(pose, 0.216, 0.016, true, 1);
  assert.equal(flop.rotation.x, 0);
  assert.equal(flop.rotation.y, 0);
  assert.equal(flop.rotation.z, 0);
});

test("V2 eye layers follow the artwork, including complete faces and intentionally blank eyes", async () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const sharp = require("sharp");
  const path = require("node:path");
  const examples = new Map();
  for (const ghost of ghosts) {
    const eyes = ghost.traits.map(i => traits[i]).find(t => t.category === "Eyes");
    if (eyes) examples.set(eyes.value, ghost.id);
  }
  assert.equal(examples.size, 15);
  for (const [name, id] of examples) {
    const avatar = createPlayerGhost(id);
    const { eyeUrl, material, eyeArt } = avatar.sheet;
    assert.equal(eyeUrl, "/ghost-eyes/" + name.toLowerCase().replaceAll(" ", "-") + ".webp");
    const art = await sharp(path.join(__dirname, "../public", eyeUrl)).metadata();
    assert.deepEqual([art.width, art.height, art.hasAlpha], [384, 416, true]);
    const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.eyeArt, eyeArt);
    assert.match(shader.vertexShader, /clothPosition = position/);
    assert.match(shader.vertexShader, /ink = foldInk/);
    assert.match(shader.fragmentShader, /foldLines\(\)/);
    assert.match(shader.fragmentShader, /clothPosition.z > 0.0/);
    assert.match(shader.fragmentShader, /layer.a \*= coverage.x \* coverage.y/);
    for (const layer of ["eyeArt", "mouthArt"]) {
      const sample = shader.fragmentShader.indexOf("faceLayer(" + layer + ",");
      assert.ok(sample >= 0 && sample < shader.fragmentShader.indexOf("if (clothPosition.z"),
        "sample facial layers before divergent clipping for stable mip selection");
    }
    avatar.dispose();
  }
  for (const id of [9, 52, 223, 242, 275, 432, 521, 675, 288, 484]) {
    const avatar = createPlayerGhost(id);
    const file = { 288: "boo", 484: "wavy" }[id];
    assert.equal(avatar.sheet.eyeUrl, file ? "/ghost-eyes/" + file + ".webp" : undefined);
    avatar.dispose();
  }
});

test("mouth art uses the matching layer and preserves complete faces and blank mouths", async () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const sharp = require("sharp");
  const path = require("node:path");
  const urls = new Set();
  for (const [index, trait] of traits.entries()) {
    if (trait.category !== "Mouth") continue;
    const avatar = createPlayerGhost(ghosts.find(g => g.traits.includes(index)).id);
    const { mouthUrl, mouthArt, material } = avatar.sheet;
    assert.equal(mouthUrl, "/ghost-mouths/" + trait.value.toLowerCase().replaceAll(" ", "-") + ".webp");
    urls.add(mouthUrl);
    const art = await sharp(path.join(__dirname, "../public", mouthUrl)).metadata();
    assert.deepEqual([art.width, art.height, art.hasAlpha], [448, 592, true]);
    const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.mouthArt, mouthArt);
    avatar.dispose();
  }
  assert.equal(urls.size, 9);
  for (const id of [255, 746, 292, 484, 588, 675, 288, 434]) {
    const avatar = createPlayerGhost(id);
    const file = { 288: "smiley", 434: "insane-colors" }[id];
    assert.equal(avatar.sheet.mouthUrl, file ? "/ghost-mouths/" + file + ".webp" : undefined);
    avatar.dispose();
  }
});

test("ghost 255's swords sit against the back without round pieces between them", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(255);
  const layer = avatar.layers.find(item => item.url === "/ghost-backs/swords.webp");
  assert.ok(layer);
  const meshes = [];
  avatar.group.traverse(part => {
    if (part.isMesh && part.material === layer.material) meshes.push(part);
  });
  assert.equal(meshes.length, 1);
  const probe = new THREE.Mesh(meshes[0].geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = y => new THREE.Raycaster(new THREE.Vector3(0,y,-0.5),new THREE.Vector3(0,0,1)).intersectObject(probe);
  assert.equal(ray(0.638).length, 0);
  assert.ok(ray(0.69).length > 0);
  probe.material.dispose();
  avatar.dispose();
});

test("V2 back items and paired shoes use the matching artwork on moving meshes", async () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const sharp = require("sharp");
  const path = require("node:path");
  for (const [index, trait] of traits.entries()) {
    if (!["Shoe Color", "Back Item"].includes(trait.category)) continue;
    const shoes = trait.category === "Shoe Color";
    const avatar = createPlayerGhost(ghosts.find(g => g.traits.includes(index)).id);
    const url = trait.value === "Backpack" ? "/ghost-backs/backpack-front.webp" :
      (shoes ? "/ghost-shoes/" : "/ghost-backs/") + trait.value.toLowerCase().replaceAll(" ", "-") + ".webp";
    const layer = avatar.layers.find(item => item.url === url);
    assert.ok(layer, url);
    const art = await sharp(path.join(__dirname, "../public", url)).metadata();
    assert.equal(art.format, "webp");
    // Light Ups come from the finished illustration rather than a transparent layer.
    if (trait.value !== "Light Ups") assert.equal(art.hasAlpha, true);
    const parents = new Set();
    avatar.group.traverse(part => {
      if (part.material === layer.material) parents.add(part.parent);
    });
    assert.equal(parents.size, shoes ? 2 : 1);
    avatar.update({ x: 0, z: 0, yaw: 0 }, 0, 0.016, false, 0.5);
    assert.equal(layer.material.opacity, 0.5);
    let disposed = false;
    layer.material.addEventListener("dispose", () => { disposed = true; });
    avatar.dispose();
    assert.ok(disposed);
  }
});

test("Light Ups soles glow with their matching colors on both 3D boots", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(484);
  const footwear = avatar.layers.find(layer => layer.url?.startsWith("data:image/svg+xml;charset=utf-8,"));
  assert.ok(footwear);
  const boots = [];
  const glows = [];
  const leds = [];
  const lights = [];
  avatar.group.traverse(part => {
    if (part.isMesh) {
      if (part.material === footwear.material) boots.push(part);
      if (part.name === "Light Ups sole glow") glows.push(part);
      if (part.name === "Light Ups sole LEDs") leds.push(part);
    }
    if (part.isPointLight && part.name === "Light Ups sole point light") lights.push(part);
  });
  assert.equal(boots.length, 2);
  assert.equal(glows.length, 2);
  assert.equal(leds.length, 2);
  assert.equal(lights.length, 2);
  const tints = glows.map(glow => new THREE.Color().fromBufferAttribute(glow.geometry.getAttribute("color"),0).getHexString()).sort();
  assert.deepEqual(tints, ["8feeca","ffbabc"]);
  for (const glow of glows) {
    assert.ok(glow.material instanceof THREE.MeshBasicMaterial);
    assert.equal(glow.material.blending, THREE.AdditiveBlending);
    assert.ok(glow.material.transparent && glow.material.map);
  }
  for (const led of leds) assert.ok(led.geometry.getAttribute("color").count > 0);
  assert.deepEqual(lights.map(light => light.color.getHexString()).sort(), ["8feeca","ffbabc"]);
  avatar.dispose();
});

test("the backpack front uses solid tanks, aerials, hoses and jets without mirrored rear art", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(292);
  const pack = avatar.group.getObjectByName("Backpack");
  const front = avatar.layers.find(item => item.url === "/ghost-backs/backpack-front.webp").material;
  const rear = avatar.layers.find(item => item.url === "/ghost-backs/backpack-back.webp").material;
  const shell = pack.children.find(child => child.material === front);
  assert.ok(shell.geometry.attributes.position.array.every(Number.isFinite));
  for (const [x,v] of [[-0.212,510],[0.19,470],[-0.286,879],[0.286,879],[-0.267,1530],[0.263,1530]]) {
    const y = 1.127-(v-280)*0.00065;
    const ray = new THREE.Raycaster(new THREE.Vector3(x,y,1), new THREE.Vector3(0,0,-1));
    const hits = ray.intersectObject(pack);
    assert.ok(hits.length >= 2 && hits[0].object.material === front, "solid part at " + x + ", " + v);
    assert.ok(!hits.some(hit => hit.object.material === rear));
    assert.ok(hits.at(-1).distance - hits[0].distance > 0.005);
  }
  avatar.dispose();
});

test("backpack straps and buckle use the complete front artwork and share the rear rim", async t => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(292);
  t.after(()=>avatar.dispose());
  const pack = avatar.group.getObjectByName("Backpack");
  const front = pack.getObjectByName("Backpack front artwork");
  const rear = pack.getObjectByName("Backpack rear artwork");
  const layer = avatar.layers.find(item=>item.material===front.material);
  const art = await require("sharp")(require("node:path").join(__dirname,"../public",layer.url)).metadata();
  assert.deepEqual([art.width,art.height,art.hasAlpha],[2048,2048,true]);
  for (const [u,v] of [[863,900],[1000,995],[1130,890],[1000,1140]]) {
    const origin = new THREE.Vector3((u-990)*.00078,1.127-(v-280)*.00065,1);
    const hit = new THREE.Raycaster(origin,new THREE.Vector3(0,0,-1)).intersectObject(pack)[0];
    assert.equal(hit.object,front);
    assert.ok(hit.uv.distanceTo(new THREE.Vector2(u/2000,1-v/2000))<.014);
  }
  const rim = mesh => {
    const p = mesh.geometry.attributes.position;
    const points = new Set();
    for (let i=0;i<p.count;i++) if (Math.abs(p.getZ(i)+.24)<1e-7)
      points.add([p.getX(i),p.getY(i)].join(","));
    return points;
  };
  const edges = rim(front);
  const shared = rim(rear);
  assert.ok(shared.size>60);
  for (const point of shared) assert.ok(edges.has(point));
});

test("the backpack rear wraps the supplied art around both tanks with the dial facing out", async () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(292);
  const pack = avatar.group.getObjectByName("Backpack");
  const layer = avatar.layers.find(item => item.url === "/ghost-backs/backpack-back.webp");
  const image = await require("sharp")(require("node:path").join(__dirname, "../public", layer.url)).metadata();
  assert.deepEqual([image.width, image.height, image.hasAlpha], [2000, 2000, true]);
  const sample = (u, v) => {
    const ray = new THREE.Raycaster(new THREE.Vector3((990-u)*0.00078, 1.127-(v-280)*0.00065, -1),
      new THREE.Vector3(0,0,1));
    const hit = ray.intersectObject(pack)[0];
    assert.equal(hit.object.material, layer.material);
    assert.ok(hit.uv.distanceTo(new THREE.Vector2(u/2000, 1-v/2000)) < 0.0001);
    return hit.distance;
  };
  assert.ok(sample(993,858) < sample(993,1050));
  for (const x of [765,1200]) assert.ok(sample(x,940) < sample(x+72,940));
  avatar.dispose();
});

test("the skateboard's rear deck uses the supplied grip-side artwork", async () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const sharp = require("sharp");
  const path = require("node:path");
  const avatar = createPlayerGhost(570);
  const artLayer = avatar.layers.find(layer => layer.url === "/ghost-backs/skateboard-back.webp");
  const artwork = avatar.group.getObjectByName("Skateboard Back Artwork");
  assert.ok(artLayer);
  assert.ok(artwork);
  assert.equal(artwork.material, artLayer.material);
  assert.ok(artLayer.material.visible, "the solid grip covers the rear even before the texture loads");
  const deck = avatar.group.getObjectByName("Skateboard underside");
  const trucks = avatar.group.getObjectByName("Skateboard trucks and wheels");
  avatar.group.updateMatrixWorld(true);
  const rear = new THREE.Box3().setFromObject(artwork);
  const front = new THREE.Box3().setFromObject(deck);
  const hardware = new THREE.Box3().setFromObject(trucks);
  assert.ok(hardware.min.z >= front.max.z - 1e-6, "trucks sit on the forward side");
  assert.ok(rear.max.z < front.max.z, "grip faces away from the ghost");
  const bolts = [[1370,627],[1413,660],[714,1393],[754,1426]];
  const { uv } = artwork.geometry.attributes;
  for (const [x,y] of bolts) {
    assert.ok(Array.from({length: uv.count}, (_,i) => Math.hypot(
      uv.getX(i)*2048-x, (1-uv.getY(i))*2048-y)).some(d => d < 60), "both grip ends map to the supplied artwork");
  }
  assert.ok(artwork.geometry.index.count > 0);
  assert.ok(artwork.geometry.attributes.uv.array.every(value => value >= 0 && value <= 1));
  assert.ok(artwork.geometry.attributes.position.array.every(Number.isFinite));
  const image = await sharp(path.join(__dirname, "../public/ghost-backs/skateboard-back.webp")).metadata();
  assert.deepEqual([image.format, image.width, image.height, image.hasAlpha], ["webp", 2048, 2048, true]);
  // A transparent texel here exposes the fallback wood beyond the painted rim.
  for (const face of [artwork, deck]) {
    const layer = avatar.layers.find(l => l.material === face.material);
    const { data, info } = await sharp(path.join(__dirname, "../public", layer.url))
      .extractChannel("alpha").raw().toBuffer({ resolveWithObject: true });
    const { position, uv } = face.geometry.attributes;
    const ends = new Set();
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (Math.abs(y) < 575 || uv.getX(i) === 0) continue; // unpainted side wall
      const x = Math.floor(uv.getX(i)*info.width);
      const row = Math.floor((1-uv.getY(i))*info.height);
      assert.ok(data[row*info.width+x] > 200, face.name + " has uncovered wood at " + y);
      if (Math.abs(y) === 718) ends.add(Math.sign(y));
    }
    assert.equal(ends.size, 2);
  }
  avatar.dispose();
});

test("walking and sprinting plant alternating boots without sliding or extra footsteps", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(399);
  const pose = { x:0, z:0, yaw:Math.PI };
  const shoes = avatar.layers.find(layer => layer.url?.startsWith("/ghost-shoes/"));
  const boots = [];
  avatar.group.traverse(part => { if (part.material === shoes.material) boots.push(part); });
  assert.equal(boots.length, 2);
  let time = 0;
  const tick = speed => {
    pose.z += speed / 60;
    time += 1 / 60;
    return avatar.update(pose, time, 1 / 60, false, 1);
  };
  for (const speed of [1.75, 3.15]) {
    for (let i = 0; i < 60; i++) tick(speed);
    let previous, contacts = 0;
    for (let i = 0; i < 120; i++) {
      if (!tick(speed)) continue;
      contacts++;
      const foot = boots.find(boot => boot.parent.position.y < .411);
      assert.ok(foot && foot !== previous);
      previous = foot;
      const landing = foot.getWorldPosition(new THREE.Vector3());
      for (let j = 0; j < 5; j++, i++) {
        assert.equal(tick(speed), false);
        assert.ok(foot.getWorldPosition(new THREE.Vector3()).distanceTo(landing) < .001);
      }
    }
    assert.ok(speed === 1.75 ? contacts >= 5 && contacts <= 6 : contacts >= 7 && contacts <= 8);
  }
  for (let i = 0; i < 60; i++) assert.equal(tick(0), false);
  for (const boot of boots) assert.ok(Math.abs(boot.parent.position.z) < .001);
  avatar.dispose();
});

test("ghost 484's untextured green pants use the purple pants fold lines", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(484);
  const overlay = avatar.layers.find(layer => layer.url?.startsWith("data:image/svg+xml;charset=utf-8,") &&
    decodeURIComponent(layer.url.slice(layer.url.indexOf(",")+1)).includes('viewBox="0 0 280 310"'));
  assert.ok(overlay);
  const svg = decodeURIComponent(overlay.url.slice(overlay.url.indexOf(",")+1));
  assert.match(svg, /M21 132Q34 140 52 145/);
  assert.match(svg, /M183 123Q202 132 225 138/);
  assert.equal(avatar.layers.some(layer => layer.url === "/ghost-pants/purple.webp"), false);
  avatar.dispose();
});

test("pants use the correct pair of leg textures and keep boots attached during a stride", async () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const sharp = require("sharp");
  const path = require("node:path");
  const pants = avatar => avatar.layers.find(layer => layer.url?.startsWith("/ghost-pants/"));
  for (const [index, trait] of traits.entries()) {
    if (trait.category !== "Pants Color") continue;
    const avatar = createPlayerGhost(ghosts.find(g => g.traits.includes(index)).id);
    const { url, material } = pants(avatar);
    assert.equal(url, "/ghost-pants/" + trait.value.toLowerCase() + ".webp");
    const art = await sharp(path.join(__dirname, "../public", url)).metadata();
    assert.deepEqual([art.width, art.height, art.hasAlpha], [280, 310, true]);
    const legs = avatar.group.children.filter(part => part.children.some(child => child.material === material));
    assert.equal(legs.length, 2);
    const shoes = avatar.layers.find(layer => layer.material.defines?.BOOT_ART !== undefined || layer.url?.startsWith("/ghost-shoes/"));
    for (const leg of legs) {
      assert.ok(leg.children.some(child => child.material === shoes.material));
      const uv = leg.children.find(child => child.material === material).geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) assert.equal(uv.getX(i) < 0.5, leg.position.x < 0);
    }
    avatar.update({ x: 0, z: 0, yaw: 0 }, 0, 0.016, false, 1);
    avatar.update({ x: 0, z: 0.15, yaw: 0 }, 0.1, 0.016, false, 0.5);
    const angles = legs.map(leg => leg.children.find(child => child.material === material).rotation.x);
    assert.ok(angles[0] * angles[1] < 0);
    assert.equal(material.opacity, 0.5);
    avatar.dispose();
  }
  for (const id of [288, 484, 675]) {
    const avatar = createPlayerGhost(id);
    assert.equal(pants(avatar), undefined);
    avatar.dispose();
  }
});

test("only Pet Ghost tokens have a leashed companion that moves with their hand", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { hasPetGhost } = require("../src/lib/characters/pet.ts");
  const { ghosts } = require("../src/data/v2-rarity.json");
  assert.equal(ghosts.filter(g => hasPetGhost(g.id)).length, 140);
  for (const id of [undefined, 292, 399, 484, 675]) {
    const avatar = createPlayerGhost(id);
    assert.equal(avatar.group.getObjectByName("Pet Ghost"), undefined);
    assert.equal(avatar.group.getObjectByName("Pet leash"), undefined);
    avatar.dispose();
  }
  for (const id of [3, 415, 749]) {
    const avatar = createPlayerGhost(id);
    const pet = avatar.group.getObjectByName("Pet Ghost");
    const leash = avatar.group.getObjectByName("Pet leash");
    const pose = atRoom("living");
    avatar.update(pose, 0, 0.033, false, 1);
    const cord = leash.geometry.attributes.position;
    const grip = cord.getZ(0);
    const rest = pet.position.clone();
    pose.z += 0.2;
    avatar.update(pose, 0.5, 0.033, false, 0.5);
    assert.ok(pet.position.z < rest.z);
    assert.notEqual(pet.position.y, rest.y);
    assert.notEqual(cord.getZ(0), grip);
    assert.ok(cord.array.every(Number.isFinite));
    assert.equal(pet.material.opacity, 0.5);
    assert.equal(leash.material.opacity, 0.5);
    avatar.update(atRoom("basement"), 1, 0.033, false, 1);
    assert.equal(pet.position.z, rest.z);
    avatar.update(pose, 2, 0.033, true, 1);
    assert.deepEqual(pet.position, rest);
    const still = cord.array.slice();
    avatar.update(pose, 3, 0.033, true, 1);
    assert.deepEqual(cord.array, still);
    avatar.dispose();
  }
});

test("random items stack independently and match the original hand and boxing palettes", async () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { handColor } = require("../src/lib/characters/items.ts");
  const sharp = require("sharp");
  const path = require("node:path");
  assert.equal(handColor({ "Hand Color": "Green" }), "#4f7a34");
  assert.equal(handColor({ "Arm Color": "Green" }), "#0eaa00");
  assert.equal(handColor({}, 484), "#c07125");
  for (const [id, expected] of [
    [405, ["nose", "playing-card"]], [633, ["balloon", "clip-on-tie", "wristwatch"]],
    [255, ["breasts", "wristwatch"]], [110, ["boy-scout-belt", "playing-card"]],
    [401, ["playing-card"]], [484, []],
  ]) {
    const avatar = createPlayerGhost(id);
    const items = avatar.layers.filter(l => l.url?.startsWith("/ghost-items/"));
    assert.deepEqual(items.map(l => l.url).sort(), expected.map(n => "/ghost-items/" + n + ".webp"));
    avatar.update(atRoom("living"), 1, 0.016, false, 0.7);
    for (const { url, material } of items) {
      const art = await sharp(path.join(__dirname, "../public", url)).metadata();
      assert.ok(art.hasAlpha);
      assert.equal(material.opacity, 0.7);
    }
    avatar.dispose();
  }
});

test("the balloon projects the drawing onto one solid skin with a knot at the tether", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(44);
  const balloon = avatar.layers.find(layer => layer.url === "/ghost-items/balloon.webp");
  assert.ok(balloon);
  assert.equal(balloon.material.alphaTest, 0);
  const mesh = avatar.group.getObjectByName("Balloon");
  assert.ok(mesh);
  assert.equal(mesh.material, balloon.material);
  assert.equal(avatar.group.getObjectByName("Balloon Core"), undefined);
  const { uv, position } = mesh.geometry.attributes;
  const widths = new Map();
  for (let i = 0; i < uv.count; i++) {
    const row = (1 - uv.getY(i)) * 310;
    assert.ok(Math.abs(position.getY(i) * 1000 + row - 270) < 0.001);
    assert.ok(Math.abs(position.getX(i) * 1000 + 167 - uv.getX(i) * 250) < 0.001);
    const y = Math.round(row);
    widths.set(y, Math.max(widths.get(y) || 0, Math.abs(position.getZ(i))));
  }
  assert.ok(widths.get(110) > 0.08 && widths.get(270) < 0.006);
  assert.ok(widths.get(290) > widths.get(270));
  const string = mesh.parent.children.find(child => child.geometry.type === "TubeGeometry");
  assert.ok(mesh.position.equals(string.geometry.parameters.path.getPoint(1)));
  avatar.dispose();
});

test("the balloon swings with walking and turning, then settles for reduced motion", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(44);
  const tether = avatar.group.getObjectByName("Balloon Tether");
  assert.ok(tether);
  const pose = atRoom("living");
  avatar.update(pose, 0, 0.016, false, 1);
  for (let i = 0; i < 10; i++) {
    pose.z += 0.06;
    avatar.update(pose, 0.016 * (i + 1), 0.016, false, 1);
  }
  assert.ok(Math.abs(tether.rotation.x) > 0.02);
  assert.ok(Math.abs(tether.rotation.z) > 0.01);

  pose.x += 0.1;
  avatar.update(pose, 0.2, 0.016, false, 1);
  assert.ok(Math.abs(tether.rotation.y) > 0.001);

  for (let i = 0; i < 90; i++) {
    avatar.update(pose, 0.216 + i * 0.016, 0.016, false, 1);
  }
  const neutral = tether.parent.quaternion.clone().invert();
  assert.ok(tether.quaternion.angleTo(neutral) < 0.02);

  avatar.update(pose, 1.656, 0.016, true, 1);
  assert.ok(tether.quaternion.angleTo(tether.parent.quaternion.clone().invert()) < 1e-8);
  avatar.dispose();
});

test("the crown curves smoothly into a shared upward normal at the top", () => {
  const { createSheet } = require("../src/lib/characters/sheet.ts");
  const { mesh, material } = createSheet("Cool Blue");
  const { position, normal } = mesh.geometry.attributes;
  const rows = new Map();
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y < 0.88) continue;
    rows.set(y, Math.max(rows.get(y) ?? 0, position.getX(i)));
    if (y > 1.1459) assert.equal(normal.getY(i), 1);
  }
  const points = [...rows];
  assert.ok(points.length >= 24);
  const tipX = points.at(-1)[1];
  assert.ok(tipX > 0.015 && tipX < 0.021, "crown leans toward the artwork's offset tip");
  const cheek = [];
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(position.getY(i) - 0.81) < 0.0001 && position.getZ(i) > 0) {
      cheek.push(position.getX(i));
    }
  }
  assert.ok(cheek.some(x => cheek.every(other => Math.abs(x + other) > 0.003)),
    "left and right cheek folds are not mirrored");
  let previous = 0;
  for (let j = 1; j < points.length; j++) {
    const [y, radius] = points[j], [lastY, lastRadius] = points[j - 1];
    const angle = Math.atan2(lastRadius - radius, y - lastY);
    assert.ok(angle > previous && angle - previous < 0.15);
    previous = angle;
  }
  assert.ok(previous > 1.51);
  mesh.geometry.dispose();
  material.dispose();
});

test("Gold Chain wraps around the shoulders and back only for its 16 holders", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const holders = ghosts.filter(g => g.traits.some(i => traits[i].category === "Gold Chain"));
  assert.equal(holders.length, 16);
  for (const { id } of [...holders, { id: 168 }]) {
    const avatar = createPlayerGhost(id);
    const chain = avatar.group.getObjectByName("Gold Chain");
    assert.equal(!!chain, id !== 168);
    if (chain) {
      assert.equal(chain.parent.name, "Gold Chain Motion");
      assert.equal(chain.parent.parent, avatar.sheet.mesh);
      avatar.update(atRoom("living"), 1, 0.016, true, 0.5);
      assert.equal(chain.material.opacity, 0.5);
      const { position } = chain.geometry.attributes;
      const bounds = new THREE.Box3().setFromBufferAttribute(position);
      assert.ok(bounds.max.z > 0.2 && bounds.min.z < -0.2);
      assert.ok(bounds.max.x > 0.21 && bounds.min.x < -0.21);
      let disposed = false;
      chain.material.addEventListener("dispose", () => { disposed = true; });
      avatar.dispose();
      assert.ok(disposed);
    } else avatar.dispose();
  }
});

test("all head and back traits cast onto the sheet, excluding backpack light effects", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const { ghosts, traits } = require("../src/data/v2-rarity.json");
  const seen = new Set();
  for (const [index, trait] of traits.entries()) {
    if (!["Head Item", "Back Item", "Headband", "Antennae"].includes(trait.category)) continue;
    const id = ghosts.find(g => g.traits.includes(index)).id;
    if (seen.has(id)) continue;
    seen.add(id);
    const avatar = createPlayerGhost(id, undefined, { castShadow: true });
    assert.ok(avatar.sheet.mesh.receiveShadow);
    const sheet = avatar.sheet.mesh;
    for (const group of sheet.parent.children.slice(1, 3)) {
      group.traverse(part => {
        if (!part.isMesh) return;
        const solid = part.name !== "Backpack sparks and flames";
        assert.equal(part.castShadow, solid, trait.value + " " + part.name);
        assert.equal(part.receiveShadow, solid);
      });
    }
    avatar.dispose();
  }
});

test("clip-on tie casts through its cutout and the contact shadow follows its swing", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(633, undefined, { castShadow: true });
  const tie = avatar.group.getObjectByName("Clip On Tie");
  assert.ok(tie.castShadow && tie.material.alphaTest > 0);
  const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
  avatar.sheet.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.tiePrint.value, null);
  tie.material.map = new THREE.Texture();
  tie.material.visible = true;
  assert.equal(shader.uniforms.tiePrint.value, tie.material.map);
  const pose = atRoom("living");
  avatar.update(pose, 0, 0.016, false, 1);
  pose.x += 0.05;
  avatar.update(pose, 0.016, 0.016, false, 1);
  assert.ok(shader.uniforms.tieMotion.value.length() > 0);
  avatar.update(pose, 0.032, 0.016, true, 1);
  assert.equal(shader.uniforms.tieMotion.value.length(), 0);
  tie.material.map.dispose();
  avatar.dispose();
});

test("Gold Chain contact shadow follows the pivot on the cloth and is absent without the trait", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  for (const id of [626, 168]) {
    const avatar = createPlayerGhost(id);
    const shader = { ...THREE.ShaderLib.phong, uniforms: {} };
    avatar.sheet.material.onBeforeCompile(shader);
    const shadow = shader.uniforms.chainInverse;
    if (id === 168) {
      assert.equal(shadow, undefined);
    } else {
      assert.match(shader.fragmentShader, /uniform mat4 chainInverse/);
      const chain = avatar.group.getObjectByName("Gold Chain");
      const gold = { ...THREE.ShaderLib.phong, uniforms: {} };
      chain.material.onBeforeCompile(gold);
      const depth = { ...THREE.ShaderLib.depth, uniforms: {} };
      chain.customDepthMaterial.onBeforeCompile(depth);
      assert.match(depth.vertexShader, /transformed = mix\(position, held, shoulderWeight/);
      for (const name of ["leftShoulder", "rightShoulder", "chainInverse"]) {
        assert.equal(depth.uniforms[name], gold.uniforms[name]);
      }
      assert.equal(gold.uniforms.leftShoulder, shader.uniforms.leftShoulder);
      assert.equal(gold.uniforms.rightShoulder, shader.uniforms.rightShoulder);
      // Across the sleeve cap, the outside rim should lie lower than
      // the inside rim rather than standing vertically above the shoulder.
      const points = chain.geometry.attributes.position;
      for (const side of [-1, 1]) {
        const inner = [], outer = [];
        for (let i = 0; i < points.count; i++) {
          if (Math.abs(points.getZ(i)) > 0.02) continue;
          const x = side * points.getX(i);
          if (x > 0.19 && x < 0.21) inner.push(points.getY(i));
          if (x > 0.235) outer.push(points.getY(i));
        }
        assert.ok(inner.length && outer.length);
        assert.ok(Math.max(...outer) < Math.max(...inner) - 0.018);
      }
      const pivot = avatar.group.getObjectByName("Gold Chain Motion");
      const pose = atRoom("living");
      avatar.update(pose, 0, 0.016, false, 1);
      avatar.group.updateMatrixWorld(true);
      assert.match(shader.vertexShader, /worldToSheet \* \(modelMatrix \* vec4\(transformed/);
      assert.match(shader.fragmentShader, /chainPoint.y > 0.46/);
      const drape = shader.uniforms.chainDrape.value;
      const back = drape.at(-1);
      assert.ok(Math.abs(back.x - Math.PI * 0.2) < 0.001 && back.y > 0.70);
      const shoulders = new Set();
      avatar.group.traverse(part => {
        if (part.material !== avatar.sheet.material || part === avatar.sheet.mesh) return;
        const vertices = part.geometry.attributes.position;
        const toSheet = shader.uniforms.worldToSheet.value.clone().multiply(part.matrixWorld);
        for (let i = 0; i < vertices.count; i++) {
          const p = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(toSheet);
          // Both upper sleeves reach the shadow just below the top links.
          if (Math.abs(p.z) < 0.012 && Math.abs(p.y - 0.785) < 0.015 &&
              Math.abs(Math.abs(p.x) - 0.222) < 0.02) shoulders.add(Math.sign(p.x));
        }
      });
      assert.deepEqual(shoulders, new Set([-1, 1]));
      pose.x += 0.05;
      avatar.update(pose, 0.016, 0.016, false, 1);
      assert.ok(gold.uniforms.leftShoulder.value.x * gold.uniforms.rightShoulder.value.x < 0);
      assert.ok(!shadow.value.equals(new THREE.Matrix4()));
      const rest = new THREE.Vector3(0, 0.56, 0.201);
      const moved = rest.clone().sub(pivot.position).applyMatrix4(pivot.matrix);
      assert.ok(moved.applyMatrix4(shadow.value).distanceTo(rest) < 1e-6);
      avatar.update(pose, 0.032, 0.016, true, 1);
      assert.ok(shadow.value.equals(new THREE.Matrix4()));
    }
    avatar.dispose();
  }
});

test("the Gold Chain sways with walking and turning, then settles for reduced motion", () => {
  const { createPlayerGhost } = require("../src/lib/characters/player.ts");
  const avatar = createPlayerGhost(146);
  const pivot = avatar.group.getObjectByName("Gold Chain Motion");
  assert.ok(pivot);
  const pose = atRoom("living");
  avatar.update(pose, 0, 0.016, false, 1);
  pose.z += 0.1;
  avatar.update(pose, 0.016, 0.016, false, 1);
  for (let i = 0; i < 10; i++) {
    pose.z += 0.06;
    avatar.update(pose, 0.032 + i * 0.016, 0.016, false, 1);
  }
  assert.ok(Math.abs(pivot.rotation.x) + Math.abs(pivot.rotation.z) > 0.001);

  pose.x += 0.1;
  avatar.update(pose, 0.2, 0.016, false, 1);
  assert.ok(Math.abs(pivot.rotation.y) > 0.001);

  avatar.update(pose, 0.216, 0.016, true, 1);
  assert.equal(pivot.rotation.x, 0);
  assert.equal(pivot.rotation.y, 0);
  assert.equal(pivot.rotation.z, 0);
  avatar.dispose();
});
