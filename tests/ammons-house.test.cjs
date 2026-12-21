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
const { advance, atRoom, currentRoom, floorHeight, frontDoorArrival, rooms, stairs, viewPitch, walk, walkKey } = require("../src/lib/ammons-interior.ts");
const { hasAmmonsHouseAccess, houseChapters, isHouseSessionForWallet } = require("../src/lib/ammons-house.ts");
const { garyStories } = require("../src/lib/gary-stories.ts");
const { createInteriorGesture, hitsClue, hitsLivingRoomBook } = require("../src/lib/ammons-book.ts");

test("daylight hides the basement note and cancels a pending reveal", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const note = model.group.getObjectByName("Basement note");
  const rest = note.position.clone();
  model.setNight(true);
  model.noteLift.start(0);
  model.noteLift.update(900, assert.fail);
  model.setNight(false);
  assert.equal(note.visible, false);
  assert.ok(note.position.equals(rest));
  model.setNight(true);
  assert.equal(note.visible, true);
  assert.equal(model.noteLift.update(1600, assert.fail), false);
});

test("the basement note is reachable beside the heater, unfolds and reveals once", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const note = model.group.getObjectByName("Basement note");
  const flap = note.getObjectByName("Note flap");
  const rest = note.position.clone();
  const paper = new THREE.Box3().setFromObject(note);
  assert.ok(paper.min.y >= stairs.floor && paper.max.y < stairs.floor + 0.04);
  assert.ok(paper.min.x > -3.55 && paper.max.x < -3.1 && paper.min.z > 2.6 && paper.max.z < 3);
  for (const width of [360, 1080]) {
    const bounds = { left: 0, top: 0, width, height: 600 };
    const camera = new THREE.PerspectiveCamera(70, width / 600, 0.035, 70);
    function tap(x, z) {
      camera.position.set(x, -1.21, z);
      camera.lookAt(paper.getCenter(new THREE.Vector3()));
      return hitsClue(camera, model.group, width / 2, 300, bounds, model.noteBounds);
    }
    assert.equal(tap(-2.8, 0.6), false);
    assert.equal(tap(-2, 2.73), true);
  }
  let reveals = 0;
  const tick = ms => model.noteLift.update(ms, () => reveals++);
  model.noteLift.start(0);
  tick(1200);
  assert.ok(note.position.y > rest.y + 0.2);
  assert.equal(flap.rotation.x, 0);
  assert.equal(reveals, 0);
  tick(1500);
  tick(2400);
  assert.equal(reveals, 1);
  assert.deepEqual(note.position, rest);
  assert.ok(flap.rotation.x > 3);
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

test("the 3D house requires a connected wallet with a verified OG or V2 balance", () => {
  assert.equal(hasAmmonsHouseAccess(false, [1n, undefined]), false);
  assert.equal(hasAmmonsHouseAccess(true, [undefined, undefined]), false);
  assert.equal(hasAmmonsHouseAccess(true, [0n, 0n]), false);
  assert.equal(hasAmmonsHouseAccess(true, [0n, 1n]), true);
  assert.equal(hasAmmonsHouseAccess(true, [1n, undefined]), true);
});

test("a server session only unlocks the wallet address it verified", () => {
  assert.equal(isHouseSessionForWallet(undefined, "0xabc"), false);
  assert.equal(isHouseSessionForWallet("0xabc", undefined), false);
  assert.equal(isHouseSessionForWallet("0xabc", "0xdef"), false);
  assert.equal(isHouseSessionForWallet("0xAbC", "0xaBc"), true);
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
  const light = model.group.children.find(item => item.isHemisphereLight);
  model.setNight(true);
  const night = light.intensity;
  model.setNight(false);
  assert.ok(light.intensity > night);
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
    const bounds = new THREE.Box3().setFromObject(part, true);
    assert.ok(bounds.max.z - bounds.min.z > 0.12, name);
  }
  assert.ok(triangles < 35000);
  const disposed = new Set();
  for (const resource of resources) resource.addEventListener("dispose", () => disposed.add(resource));
  ghost.dispose();
  art.dispose();
  assert.equal(disposed.size, resources.size);
  assert.equal(ghost.group.children.length, 0);
});
