const test = require("node:test");
const assert = require("node:assert/strict");
const { Texture } = require("three");
require("./load-typescript.cjs");
const { createWardrobe } = require("../src/lib/characters/wardrobe.ts");

function tour(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const idle = new Set();
  const { requestIdleCallback, cancelIdleCallback } = global;
  global.requestIdleCallback = fn => { idle.add(fn); return fn; };
  global.cancelIdleCallback = fn => idle.delete(fn);
  t.after(() => {
    Object.assign(global, { requestIdleCallback, cancelIdleCallback });
  });
  function drain() {
    t.mock.timers.tick(1);
  }
  function drainIdle() {
    for (const fn of idle) {
      idle.delete(fn);
      fn();
    }
  }
  const shown = [], requests = [];
  const wardrobe = createWardrobe(avatar => shown.push(avatar), () => {}, 4, {
    load(url, resolve) {
      const texture = new Texture();
      const request = { url, finish: () => resolve(texture), disposals: 0 };
      texture.addEventListener("dispose", () => request.disposals++);
      requests.push(request);
      return texture;
    },
  });
  const owned = [415, 626, 125].map(tokenId => ({ tokenId }));
  const select = (id, options = owned) => wardrobe.select(id, options);
  async function finish(batch = requests) {
    batch.forEach(request => request.finish());
    await new Promise(resolve => setImmediate(resolve));
  }
  t.after(() => {
    wardrobe.dispose();
    t.mock.timers.tick(5000);
    assert.equal(idle.size, 0);
    assert.ok(requests.every(request => request.disposals === 1));
  });
  return { select, idle, drain, drainIdle, shown, requests, finish };
}

test("wardrobe avatars cast dynamic shadows without turning their contact plane into a caster", async t => {
  const { select, drain, shown, finish } = tour(t);
  select(415);
  drain();
  await finish();
  const avatar = shown[0];
  const contact = avatar.group.getObjectByName("Player contact shadow");
  let casters = 0;
  avatar.group.traverse(object => { if (object.isMesh && object.castShadow) casters++; });
  assert.ok(casters > 0);
  assert.equal(contact.visible, true);
  assert.equal(contact.castShadow, false);
  const pose = { x: 0, z: 0, floor: 0, yaw: 0, pitch: 0 };
  avatar.update(pose, 0, 0.016, false, 1, undefined, undefined, 0);
  const groundedOpacity = contact.material.opacity;
  avatar.update({ ...pose, onSteps: true }, 0.008, 0.016, false, 1, undefined, undefined, 0);
  assert.equal(contact.visible, true);
  avatar.update(pose, 0.016, 0.016, false, 1, undefined, undefined, 1);
  assert.ok(contact.material.opacity < groundedOpacity);
});

test("a prepared next ghost and a quick switch back require no builds or requests", async t => {
  const { select, drain, drainIdle, idle, shown, requests, finish } = tour(t);
  select(415);
  drain();
  await finish();
  const first = shown[0];
  assert.equal(first.group.name, "Gary Ghost #415");
  t.mock.timers.tick(500);
  assert.equal(idle.size, 1);
  drainIdle();
  await finish();
  assert.equal(shown.length, 1);
  const count = requests.length;
  assert.ok(count > 0);
  assert.equal(new Set(requests.map(r => r.url)).size, count);
  select(626);
  assert.equal(shown.at(-1).group.name, "Gary Ghost #626");
  select(415);
  assert.equal(shown.at(-1), first);
  drain();
  assert.equal(requests.length, count);
});

test("foreground selection takes priority and superseded artwork cannot replace the latest ghost", async t => {
  const { select, drain, idle, shown, requests, finish } = tour(t);
  select(415);
  drain();
  await finish();
  t.mock.timers.tick(500);
  const start = requests.length;
  select(626);
  assert.equal(idle.size, 0);
  drain();
  const late = requests.slice(start);
  assert.ok(late.length > 0);
  select(125);
  drain();
  assert.equal(shown.length, 1);
  await finish(requests.slice(start + late.length));
  assert.equal(shown.at(-1).group.name, "Gary Ghost #125");
  await finish(late);
  t.mock.timers.tick(1600);
  assert.equal(shown.length, 2);
  assert.ok(late.every(r => r.disposals === 1));
});

test("losing the wallet clears both the visible and pending owned ghost", async t => {
  const { select, drain, shown, requests, finish } = tour(t);
  select(415);
  drain();
  select(626);
  drain();
  select(undefined, []);
  assert.equal(shown.at(-1), null);
  await finish();
  assert.ok(requests.every(r => r.disposals === 1));
  drain();
  await finish();
  assert.equal(shown.at(-1).group.name, "Gary Ghost");
});
