require("./load-typescript.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Group, SpotLight, Vector3 } = require("three");
const { characterLayer, buildingLayer, trackCeilingShadows } = require("../src/lib/exploration/ceiling-shadows.ts");
const { corridorFixtures, hospitalInteriorLighting, elevation } = require("../src/lib/st-marys/layout.ts");

function corridor(mobile) {
  const fixtures = new Group();
  const player = new Group();
  player.layers.enable(characterLayer);
  const { corridor } = hospitalInteriorLighting(true);
  const lamps = corridorFixtures.map(({y, z, dim}) => {
    const lamp = new SpotLight(corridor.color, dim ? corridor.dim : corridor.center, 6, .94, .8);
    lamp.name = "Hospital downlight";
    lamp.position.set(0, y - .045, z);
    fixtures.add(lamp);
    return lamp;
  });
  const tracker = trackCeilingShadows(fixtures, mobile);
  return { tracker, player, fixtures, lamps, light: tracker.projector };
}

test("hospital keeps one shadow covering feet and head between every pair of tubes on every storey", () => {
  const { tracker, player, fixtures, lamps, light } = corridor(false);
  assert.equal(light.intensity, 0, "projection must not add a moving pool of light");
  assert.equal(light.shadow.mapSize.width, 512);
  assert.ok(light.shadow.camera.layers.test(player.layers));
  fixtures.layers.enable(buildingLayer);
  assert.ok(!light.shadow.camera.layers.test(fixtures.layers));
  for (let level = 1; level <= 5; level++) {
    fixtures.position.y = elevation(level);
    let last;
    for (let step = -200; step <= 200; step++) {
      player.position.set(0, elevation(level), step / 20);
      tracker.update(player, 1/30);
      light.updateMatrixWorld();
      light.shadow.updateMatrices(light);
      const offset = light.position.clone().sub(player.position);
      if (last) assert.ok(offset.distanceTo(last) < .2, "no snap at a fixture handoff");
      last = offset;
      for (const y of [0, 1.65]) {
        const sample = new Vector3(0, y, 0).add(player.position).project(light.shadow.camera);
        assert.ok(sample.toArray().every(v => Math.abs(v) < 1));
      }
    }
  }
  assert.ok(lamps.every(lamp => !lamp.castShadow));
  tracker.dispose();
});

test("mobile uses a smaller map and retains coverage when a hallway light cuts out", () => {
  const { tracker, player, lamps, light } = corridor(true);
  assert.equal(light.shadow.mapSize.width, 256);
  assert.equal(light.shadow.mapSize.height, 256);
  player.position.z = 0;
  tracker.update(player, .1);
  assert.ok(Math.abs(light.position.z) < .001);
  lamps[2].intensity = 0;
  tracker.update(player, .1);
  assert.ok(light.position.z > 0);
  lamps.forEach(lamp => { lamp.intensity = 0; });
  tracker.update(player, 1);
  assert.equal(light.castShadow, true);
  assert.ok(Math.abs(light.position.z) < .001);
  const scene = new Group();
  scene.add(light);
  tracker.dispose();
  assert.equal(light.parent, null);
});
