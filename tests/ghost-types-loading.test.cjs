const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
require("./load-typescript.cjs");
const { ghostTypeImageProps } = require("../src/lib/ghost-types-artwork.ts");

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props?.children)];
}

function harness(component = "GhostArtwork") {
  const hooks = [];
  let cursor = 0;
  const exports = {};
  const element = (type, props, key) => ({ type, props, key });
  const source = ts.transpileModule(fs.readFileSync("src/components/GhostTypes.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(source + "\nexports.components = { GhostArtwork, GhostTypes, ghostTypes };", {
    exports,
    require(name) {
      if (name === "react") return {
        useState(initial) {
          const index = cursor++;
          if (!(index in hooks)) hooks[index] = typeof initial === "function" ? initial() : initial;
          return [hooks[index], value => { hooks[index] = typeof value === "function" ? value(hooks[index]) : value; }];
        },
        useRef(initial) {
          const index = cursor++;
          if (!(index in hooks)) hooks[index] = { current: initial };
          return hooks[index];
        },
        useEffect() {},
      };
      if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
      if (name.endsWith(".webp")) return { default: { src: "/_next/static/media/" + path.basename(name) } };
      if (name === "@/lib/ghost-types-artwork") return { ghostTypeImageProps };
      throw new Error("Unexpected import: " + name);
    },
  });
  return {
    ghosts: exports.components.ghostTypes,
    render(props) { cursor = 0; return exports.components[component](props); },
  };
}

const images = tree => nodes(tree).filter(node => node.type === "img");
const upgrade = tree => nodes(tree).find(node => node.props?.className?.includes("transition-opacity"));
const load = (image, currentSrc = image.props.src) => image.props.onLoad({ currentTarget: { currentSrc, src: image.props.src } });
const preview = {
  foreground: "https://garyghosts.xyz/_next/image?url=foreground&w=384&q=75",
  background: "https://garyghosts.xyz/_next/image?url=background&w=384&q=60",
};

test("card foregrounds are capped at 640 pixels and backgrounds at 384 pixels", () => {
  for (const background of [false, true]) {
    const props = ghostTypeImageProps({ src: "/_next/static/media/ghost.webp" }, { background });
    assert.deepEqual(props.srcSet.split(", ").map(item => Number(item.match(/ (\d+)w$/)[1])), background ? [256, 384] : [256, 384, 640]);
    assert.equal(new URL(props.src, "https://example.com").searchParams.get("w"), background ? "384" : "640");
    assert.equal(new URL(props.src, "https://example.com").searchParams.get("q"), background ? "60" : "75");
    assert.equal(props.loading, "eager");
    assert.equal(props.fetchPriority, "auto");
  }
  assert.equal(ghostTypeImageProps({ src: "/ghost.webp" }, { expanded: true }).width, 1080);
  assert.equal(ghostTypeImageProps({ src: "/ghost.webp" }, { expanded: true, background: true }).width, 828);
});

test("every ghost uses its requested background, including standardbg.webp", () => {
  const view = harness();
  assert.deepEqual(Array.from(view.ghosts, ghost => path.basename(ghost.background.src)),
    ["artistbg.webp", "boxingbg.webp", "responsiblebg.webp", "standardbg.webp", "childbg.webp", "sideprofilebg.webp"]);
});

test("a card reveals the complete pair only after both images load and records the actual cached URLs", () => {
  const view = harness();
  const completed = [];
  const props = { ghost: view.ghosts[0], onReady: artwork => completed.push(artwork) };
  const initial = view.render(props);
  const [background, foreground] = images(initial);
  assert.match(upgrade(initial).props.className, /opacity-0/);
  assert.match(background.props.className, /opacity-75/);
  assert.doesNotMatch(foreground.props.className, /opacity-/);
  load(foreground, preview.foreground);
  assert.match(upgrade(view.render(props)).props.className, /opacity-0/);
  assert.equal(completed.length, 0);
  load(background, preview.background);
  const ready = view.render(props);
  assert.match(upgrade(ready).props.className, /opacity-100/);
  assert.equal(ready.props["aria-busy"], false);
  assert.deepEqual({ ...completed[0] }, preview);
});

test("a background arriving first cannot flash ahead of the character", () => {
  const view = harness();
  const props = { ghost: view.ghosts[1] };
  const [background, foreground] = images(view.render(props));
  load(background);
  assert.match(upgrade(view.render(props)).props.className, /opacity-0/);
  load(foreground);
  assert.match(upgrade(view.render(props)).props.className, /opacity-100/);
});

test("images loaded before hydration reveal without waiting for another load event", () => {
  const view = harness();
  const completed = [];
  const props = { ghost: view.ghosts[0], onReady: artwork => completed.push(artwork) };
  const initial = images(view.render(props));
  for (const image of initial) image.props.ref({ complete: true, naturalWidth: 384, currentSrc: image.props.src });
  const ready = view.render(props);
  assert.match(upgrade(ready).props.className, /opacity-100/);
  assert.equal(completed.length, 1);
  for (const image of images(ready)) image.props.ref({ complete: true, naturalWidth: 384, currentSrc: image.props.src });
  assert.equal(completed.length, 1, "cached ref callbacks must not repeatedly update state");
});

test("an image that failed before hydration offers a retry instead of loading forever", () => {
  const view = harness();
  const props = { ghost: view.ghosts[0], expanded: true };
  const first = images(view.render(props))[0];
  first.props.ref({ complete: true, naturalWidth: 0, currentSrc: first.props.src });
  assert.ok(nodes(view.render(props)).find(node => node.type === "button"));
});

test("the modal immediately reuses the exact loaded pair while both larger images are pending", () => {
  const view = harness();
  const props = { ghost: view.ghosts[0], expanded: true, preview };
  const initial = view.render(props);
  const initialImages = images(initial);
  assert.equal(initialImages.length, 4);
  assert.equal(initialImages[0].props.src, preview.background);
  assert.equal(initialImages[1].props.src, preview.foreground);
  assert.equal(initialImages[0].props.srcSet, undefined);
  assert.equal(initialImages[1].props.srcSet, undefined);
  assert.equal(initial.props["aria-busy"], false);
  load(initialImages[3]);
  assert.equal(images(view.render(props)).length, 4);
  load(initialImages[2]);
  const ready = view.render(props);
  assert.equal(images(ready).length, 2);
  assert.match(upgrade(ready).props.className, /opacity-100/);
});

test("failed larger-image requests keep the working cached pair visible", () => {
  const view = harness();
  const props = { ghost: view.ghosts[0], expanded: true, preview };
  const initial = images(view.render(props));
  initial[2].props.onError();
  initial[3].props.onError();
  const afterFailure = view.render(props);
  assert.equal(images(afterFailure)[0].props.src, preview.background);
  assert.equal(images(afterFailure)[1].props.src, preview.foreground);
  assert.equal(nodes(afterFailure).filter(node => node.type === "button").length, 0);
});

test("retrying a failed modal resets both layers and ignores late events from the old attempt", () => {
  const view = harness();
  const props = { ghost: view.ghosts[0], expanded: true };
  const initialImages = images(view.render(props));
  initialImages[0].props.onError();
  const retry = nodes(view.render(props)).find(node => node.type === "button");
  assert.ok(retry);
  retry.props.onClick();
  load(initialImages[0]);
  load(initialImages[1]);
  const retrying = view.render(props);
  assert.match(upgrade(retrying).props.className, /opacity-0/);
  for (const image of images(retrying)) load(image);
  assert.match(upgrade(view.render(props)).props.className, /opacity-100/);
});

test("opening a ghost passes its loaded card artwork to the expanded view", () => {
  const view = harness("GhostTypes");
  const initial = view.render();
  const cardArtwork = nodes(initial).find(node => node.type?.name === "GhostArtwork");
  cardArtwork.props.onReady(preview);
  const card = nodes(initial).find(node => node.type === "button" && node.props.className.includes("ghost-type-card"));
  card.props.onClick({ currentTarget: {} });
  const expanded = nodes(view.render()).find(node => node.type?.name === "GhostArtwork" && node.props.expanded);
  assert.equal(expanded.props.preview, preview);
  assert.equal(expanded.key, view.ghosts[0].id);
});

test("a ghost without a background can still reveal its foreground", () => {
  const view = harness();
  const props = { ghost: { ...view.ghosts[0], background: undefined } };
  const initial = images(view.render(props));
  assert.equal(initial.length, 1);
  load(initial[0]);
  assert.match(upgrade(view.render(props)).props.className, /opacity-100/);
});
