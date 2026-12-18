const test = require("node:test");
const assert = require("node:assert/strict");
const THREE = require("three");
require("./load-typescript.cjs");
const { createAmmonsHouseModel } = require("../src/lib/ammons-house-model.ts");
const { createAmmonsInteriorModel } = require("../src/lib/ammons-interior-model.ts");
const { circuitDuration, createHouseGhost, patrolPosition } = require("../src/lib/ammons-ghost.ts");
const { advance, atRoom, currentRoom, floorHeight, rooms, stairs, viewPitch, walk, walkKey } = require("../src/lib/ammons-interior.ts");
const { houseHotspots } = require("../src/lib/ammons-house.ts");
const { garyStories } = require("../src/lib/gary-stories.ts");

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

test("all three accessible story points use the existing sourced Ammons story chapters", () => {
  const story = garyStories.find(item => item.id === "ammons-house");
  assert.equal(houseHotspots.length, 3);
  assert.equal(new Set(houseHotspots.map(item => item.id)).size, 3);
  for (const hotspot of houseHotspots) {
    assert.ok(story.sections[hotspot.section]?.paragraphs[0]);
    assert.ok(hotspot.position.every(Number.isFinite));
    assert.equal(new THREE.Vector3(...hotspot.normal).length(), 1);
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

test("the ghost's full patrol fits through the doorways, along the stairs and around the furniture", t => {
  const model = createAmmonsInteriorModel();
  t.after(() => model.dispose());
  const first = patrolPosition("living", 0, new THREE.Vector3());
  const prev = first.clone(), p = new THREE.Vector3();
  const visited = new Set();
  for (let i = 1; i <= 10000; i++) {
    patrolPosition("living", circuitDuration * i / 10000, p);
    assert.ok(p.distanceTo(prev) < 0.02, "no teleport between rooms or on the return trip");
    const pose = { x: p.x, z: p.z, downstairs: p.y === stairs.floor };
    visited.add(currentRoom(pose));
    assert.ok(Math.abs(floorHeight(pose) - p.y) < 0.001);
    for (const o of model.obstacles) {
      if (o.downstairs !== pose.downstairs) continue;
      const dx = Math.max(0, o.left - p.x, p.x - o.right);
      const dz = Math.max(0, o.back - p.z, p.z - o.front);
      assert.ok(Math.hypot(dx, dz) > 0.33, "leave room for the flared collar");
    }
    prev.copy(p);
  }
  assert.ok(p.distanceTo(first) < 0.001);
  assert.deepEqual(visited, new Set(Object.keys(rooms)));
});

test("every shortcut shows the ghost ahead of the viewer and reduced motion stops the patrol", t => {
  const ghost = createHouseGhost(new THREE.Texture());
  t.after(() => ghost.dispose());
  const eye = new THREE.Vector3();
  for (const name of Object.keys(rooms)) {
    const pose = atRoom(name);
    eye.set(pose.x, floorHeight(pose) + 1.51, pose.z);
    ghost.visit(name);
    ghost.update(0, eye, true);
    const p = ghost.group.position.clone();
    const direction = new THREE.Vector3(p.x - pose.x, 0, p.z - pose.z).normalize();
    assert.ok(direction.dot(new THREE.Vector3(Math.sin(pose.yaw), 0, -Math.cos(pose.yaw))) > 0.97, name);
    const cloth = ghost.group.getObjectByName("Tattered robe");
    const rest = cloth.morphTargetInfluences.slice();
    for (let i = 0; i < 45; i++) ghost.update(0.1, eye, true);
    assert.ok(p.equals(ghost.group.position));
    assert.deepEqual(cloth.morphTargetInfluences, rest);
    for (let i = 0; i < 45; i++) ghost.update(0.1, eye, false);
    assert.ok(p.distanceTo(ghost.group.position) > 0.1, name);
    assert.notDeepEqual(cloth.morphTargetInfluences, rest);
    eye.copy(ghost.group.position);
    eye.y += 1.51;
    ghost.update(0, eye, false);
    assert.equal(ghost.group.visible, false, "hide before the camera goes inside the mesh");
  }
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
