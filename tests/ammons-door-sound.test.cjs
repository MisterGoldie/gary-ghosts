require("./load-typescript.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createDoorEffects } = require("../src/lib/exploration/door-sound.ts");

function audioHarness() {
  const played = [];
  const node = () => ({
    gain: { setValueAtTime() {}, linearRampToValueAtTime() {} },
    playbackRate: {}, frequency: {},
    connect(next) { return next; }, disconnect() {},
    start(...args) { played.push([this.buffer, ...args]); },
    stop() { played.push(["stop"]); },
  });
  const context = {
    currentTime: 0, sampleRate: 8000, destination: {},
    createBuffer(_channels, length) {
      return { getChannelData: () => new Float32Array(length) };
    },
    createBufferSource: node, createGain: node, createBiquadFilter: node,
    async decodeAudioData(path) { return { path, duration: 3 }; },
  };
  return { context, played };
}

test("ready waits for the slowest recording and each action starts its own sound", async t => {
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  t.mock.method(globalThis, "fetch", async path => ({
    ok: true, arrayBuffer: async () => {
      if (path === "/dooropen.mp3") await slow;
      return path;
    },
  }));
  const { context, played } = audioHarness();
  const effects = createDoorEffects(context);
  let ready = false;
  effects.ready.then(() => { ready = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ready, false);
  release();
  await effects.ready;
  effects.playDoorPassage();
  effects.sip();
  effects.step();
  assert.deepEqual(played.slice(0, 3).map(([buffer]) => buffer.path),
    ["/dooropen.mp3", "/doorclose.mp3", "/coffeesound.mp3"]);
  assert.deepEqual(played[2].slice(1), [0, 0.56, 0.49]);
  const [, openStart, , openDuration] = played[0];
  assert.equal(openDuration, played[0][0].duration);
  assert.equal(played[1][1], openStart + openDuration + 0.2);
  assert.equal(played.length, 4);
  context.currentTime = 10;
  effects.playDoorPassage();
  assert.deepEqual(played.slice(4).map(([buffer, start]) => [buffer.path, start]),
    [["/dooropen.mp3", 10], ["/doorclose.mp3", 10 + openDuration + 0.2]]);
  effects.dispose();
  effects.step();
  effects.sip();
  assert.equal(played.length, 6);
});

test("hospital loads only the door recordings and retains footsteps", async t => {
  const files = [];
  t.mock.method(globalThis, "fetch", async path => {
    files.push(path);
    return { ok: true, arrayBuffer: async () => path };
  });
  const { context, played } = audioHarness();
  const effects = createDoorEffects(context, { doorOnly: true });
  await effects.ready;
  assert.deepEqual(files, ["/dooropen.mp3", "/doorclose.mp3", "/dooropen2.mp3", "/elevator.mp3"]);
  effects.playDoorPassage();
  effects.playRoomDoor();
  effects.insideElevator(true);
  effects.insideElevator(true);
  assert.deepEqual(played.map(([buffer]) => buffer.path), files);
  assert.equal(played[1][1], played[0][0].duration + .2);
  effects.step();
  effects.insideElevator(false);
  effects.insideElevator(false);
  assert.equal(played.length, 6);
  assert.deepEqual(played[5], ["stop"]);
  effects.dispose();
});

test("a missing recording rejects startup and a fresh attempt can succeed", async t => {
  let available = false;
  t.mock.method(globalThis, "fetch", async path => ({
    ok: available || path !== "/doorclose.mp3", arrayBuffer: async () => path,
  }));
  const { context } = audioHarness();
  const first = createDoorEffects(context);
  await assert.rejects(first.ready, /doorclose/);
  first.dispose();
  available = true;
  const retry = createDoorEffects(context);
  await retry.ready;
  retry.dispose();
});
