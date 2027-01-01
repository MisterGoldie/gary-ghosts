require("./load-typescript.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Group, SpotLight } = require("three");
const { characterLayer, trackCeilingShadows } = require("../src/lib/exploration/ceiling-shadows.ts");

test("hospital ceiling shadows follow the ghost across floors and switch away from failed lights", () => {
  const fixtures = new Group();
  const player = new Group();
  player.layers.enable(characterLayer);
  const lamps = [-1, 1].map(x => {
    const lamp = new SpotLight(0xffffff, 4, 5, 1.08, 0.8);
    lamp.name = "Hospital downlight";
    lamp.position.set(x, 3, 0);
    lamp.target.position.set(x, 0, 0);
    fixtures.add(lamp, lamp.target);
    return lamp;
  });
  const tracker = trackCeilingShadows(fixtures);
  player.position.x = -1;
  tracker.update(player);
  const shadow = lamps[0].shadow;
  assert.deepEqual(lamps.map(l => l.castShadow), [true, false]);
  assert.ok(shadow.camera.layers.test(player.layers));
  assert.ok(!shadow.camera.layers.test(fixtures.layers));
  player.position.x = 0.001;
  tracker.update(player);
  assert.equal(lamps[0].castShadow, true, "no rapid switching at the midpoint");
  player.position.set(1, 12, 0);
  fixtures.position.y = 12;
  tracker.update(player);
  assert.deepEqual(lamps.map(l => l.castShadow), [false, true]);
  assert.equal(lamps[1].shadow, shadow);
  lamps[1].intensity = 0;
  tracker.update(player);
  assert.deepEqual(lamps.map(l => l.castShadow), [true, false]);
  tracker.dispose();
  assert.ok(lamps.every(lamp => !lamp.castShadow));
});
