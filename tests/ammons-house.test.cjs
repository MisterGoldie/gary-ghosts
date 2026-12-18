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
  model.dispose()