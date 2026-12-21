require("./load-typescript.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

test("coffee sips play the supplied MP3 through the unlocked house audio context", async () => {
  const sources = [];
  const decoded = { duration: 1.4 };
  let loaded;
  const bufferLoaded = new Promise(resolve => { loaded = resolve; });

  class AudioNode {
    gain = { value: 1 };
    connect() { return this; }
    disconnect() {}
    start() { this.started = true; }
  }

  class AudioContext {
    sampleRate = 8000;
    currentTime = 0;
    destination = {};
    createBuffer(_channels, length) {
      return { getChannelData: () => new Float32Array(length) };
    }
    createBufferSource() {
      const source = new AudioNode();
      sources.push(source);
      return source;
    }
    createGain() { return new AudioNode(); }
    decodeAudioData() { loaded(); return Promise.resolve(decoded); }
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
  }

  const exports = {};
  const source = ts.transpileModule(fs.readFileSync("src/lib/ammons-door-sound.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const requests = [];
  vm.runInNewContext(source, {
    exports,
    window: { AudioContext },
    fetch: async path => {
      requests.push(path);
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
    },
    console,
  });

  const effects = exports.createDoorEffects();
  await bufferLoaded;
  await Promise.resolve();
  effects.sip();
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(requests, ["/coffeesound.mp3"]);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].buffer, decoded);
  assert.equal(sources[0].started, true);
  effects.dispose();
});
