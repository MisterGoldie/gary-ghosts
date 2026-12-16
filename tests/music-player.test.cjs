const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const tick = () => new Promise(resolve => setImmediate(resolve));

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props?.children)];
}

function visibleText(tree) {
  if (Array.isArray(tree)) return tree.map(visibleText).join("");
  if (typeof tree === "string") return tree;
  return tree && typeof tree === "object" ? visibleText(tree.props?.children) : "";
}

function fixture() {
  const hooks = [], effects = new Map();
  let cursor = 0, events;
  const exports = {};
  const view = { hydrated: true };
  const element = (type, props) => ({ type, props });
  const source = ts.transpileModule(fs.readFileSync("src/components/MusicPlayer.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(source, {
    exports, Error,
    require(name) {
      if (name === "react") return {
        useRef(initial) {
          const index = cursor++;
          if (!(index in hooks)) hooks[index] = { current: initial };
          return hooks[index];
        },
        useState(initial) {
          const index = cursor++;
          if (!(index in hooks)) hooks[index] = initial;
          return [hooks[index], value => { hooks[index] = typeof value === "function" ? value(hooks[index]) : value; }];
        },
        useEffect(effect) { const index = cursor++; if (!effects.has(index)) effects.set(index, effect); },
      };
      if (name === "react/jsx-runtime") return { jsx: element, jsxs: element, Fragment: "fragment" };
      if (name === "@/lib/useHydrated") return { useHydrated: () => view.hydrated };
      throw new Error("Unexpected music import: " + name);
    },
  });
  const media = {
    paused: true, currentTime: 0, error: null, playCalls: 0, pauseCalls: 0, loadCalls: 0,
    play() { this.playCalls++; this.paused = false; events.onPlay(); return Promise.resolve(); },
    pause() { this.pauseCalls++; this.paused = true; events.onPause(); },
    load() { this.loadCalls++; this.error = null; },
  };
  view.media = media;
  view.render = () => {
    cursor = 0;
    const tree = exports.MusicPlayer();
    const audio = nodes(tree).find(node => node.type === "audio");
    audio.props.ref.current = media;
    events = audio.props;
    return tree;
  };
  view.button = () => nodes(view.render()).find(node => node.type === "button");
  view.audio = () => nodes(view.render()).find(node => node.type === "audio");
  view.mount = () => { view.render(); const cleanups = [...effects.values()].map(effect => effect()); return () => cleanups.forEach(cleanup => cleanup?.()); };
  return view;
}

test("the player uses the verified MP3 and waits for a user click before loading or playing", () => {
  const view = fixture();
  const unmount = view.mount();
  const audio = view.audio();
  assert.equal(audio.props.preload, "none");
  assert.notEqual(audio.props.autoPlay, true);
  assert.ok(fs.existsSync(path.join("public", decodeURIComponent(audio.props.src))));
  assert.equal(view.media.playCalls, 0);
  assert.equal(view.media.loadCalls, 0);
  unmount();
});

test("the compact icon button has an accessible song label and no visible text", () => {
  const view = fixture();
  const button = view.button();
  assert.equal(visibleText(button), "");
  assert.equal(button.props["aria-pressed"], false);
  assert.match(button.props["aria-label"], /^Play song: Gary Ghosts - LastTrain$/);
  assert.ok(nodes(button).find(node => node.type === "svg" && node.props["aria-hidden"] === "true"));
});

test("play, pause and resume use the same audio element and retain the playback position", async () => {
  const view = fixture();
  view.button().props.onClick();
  await tick();
  assert.equal(view.media.playCalls, 1);
  assert.equal(view.button().props["aria-pressed"], true);
  assert.match(view.button().props["aria-label"], /^Pause song/);
  view.media.currentTime = 23;
  view.button().props.onClick();
  await tick();
  assert.equal(view.media.pauseCalls, 1);
  assert.equal(view.button().props["aria-pressed"], false);
  view.button().props.onClick();
  await tick();
  assert.equal(view.media.playCalls, 2);
  assert.equal(view.media.currentTime, 23);
});

test("native pause and end events keep the icon in sync with playback", async () => {
  const view = fixture();
  view.button().props.onClick();
  await tick();
  view.audio().props.onPause();
  assert.equal(view.button().props["aria-pressed"], false);
  view.audio().props.onPlay();
  assert.equal(view.button().props["aria-pressed"], true);
  view.audio().props.onEnded();
  assert.equal(view.button().props["aria-pressed"], false);
});

test("blocked playback shows an error instead of claiming the song is playing", async () => {
  const view = fixture();
  view.media.play = () => Promise.reject(new Error("Playback denied"));
  view.button().props.onClick();
  await tick();
  assert.equal(view.button().props["aria-pressed"], false);
  assert.ok(nodes(view.render()).find(node => node.props?.role === "alert"));
});

test("a failed media request can be reloaded and retried", async () => {
  const view = fixture();
  view.button().props.onClick();
  await tick();
  view.media.error = { code: 2 };
  view.audio().props.onError();
  assert.ok(nodes(view.render()).find(node => node.props?.role === "alert"));
  view.button().props.onClick();
  await tick();
  assert.equal(view.media.loadCalls, 1);
  assert.equal(view.button().props["aria-pressed"], true);
  assert.equal(nodes(view.render()).filter(node => node.props?.role === "alert").length, 0);
});

test("pausing a pending start and playing again ignores the old request's rejection", async () => {
  const view = fixture();
  const normalPlay = view.media.play.bind(view.media);
  let rejectOld;
  view.media.play = () => {
    view.media.paused = false;
    view.audio().props.onPlay();
    return new Promise((resolve, reject) => { rejectOld = reject; });
  };
  view.button().props.onClick();
  view.button().props.onClick();
  assert.equal(view.media.paused, true);
  view.media.play = normalPlay;
  view.button().props.onClick();
  rejectOld(new Error("Old request was interrupted"));
  await tick();
  assert.equal(view.button().props["aria-pressed"], true);
  assert.equal(nodes(view.render()).filter(node => node.props?.role === "alert").length, 0);
});

test("the player stops its audio on unmount and is disabled before hydration", () => {
  const view = fixture();
  view.hydrated = false;
  assert.equal(view.button().props.disabled, true);
  view.hydrated = true;
  const unmount = view.mount();
  assert.equal(view.button().props.disabled, false);
  unmount();
  assert.equal(view.media.pauseCalls, 1);
});
