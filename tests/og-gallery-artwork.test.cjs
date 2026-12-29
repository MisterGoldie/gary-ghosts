const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
require("./load-typescript.cjs");
const { ghostImageProps, ghostImageSources } = require("../src/lib/og-gallery-client.ts");

const cdn = "https://i.seadn.io/example/100.png";
const ipfs = "ipfs://QmPCx9HGKDqnJTXn2hsb1pCoQUeKm5LCLWMcJzLchywSxc/100.png";
const token = { tokenId: 100, metadata: { name: "Gary Ghosts #100", images: [cdn], attributes: [] } };
const preview = { source: cdn, src: "https://site.example" + ghostImageProps(cdn).srcSet.split(" ")[0] };
const metadata = { data: token.metadata, isError: false, refetch: () => {} };

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props?.children)];
}

// Run the real component's event handlers with deterministic hook state. Network
// image completion is controlled by each test so a slow or failed upgrade cannot
// accidentally pass because the larger image was already cached on the machine.
function componentHarness(name, initialProps, queries) {
  const hooks = [];
  let cursor = 0;
  let props = initialProps;
  const exports = {};
  const element = (type, props) => ({ type, props });
  const source = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, "../src/components/OwnedOgGallery.tsx"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(source + "\nexports.testComponents = { GhostArtwork, GhostCard, GhostDetails, ConnectedGallery };", {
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
        useCallback: fn => fn,
      };
      if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
      if (name === "@tanstack/react-query") return {
        useQuery: queries ?? (options => ({ ...metadata, data: options.initialData })),
        useQueryClient: () => ({ invalidateQueries() {} }),
      };
      if (name === "next/image") return {};
      if (name === "next/dynamic") return {
        __esModule: true,
        default: () => {
          function OwnedGhost3DPreview(props) { return element("owned-ghost-3d-preview", props); }
          return OwnedGhost3DPreview;
        },
      };
      if (name === "wagmi") return {};
      if (name === "./WalletButton") return {};
      if (name === "./GhostModelDownload") return { GhostModelDownload: "model-download" };
      if (name.startsWith("@/")) return require(path.resolve(__dirname, "../src", name.slice(2)));
      throw new Error("Unexpected component import: " + name);
    },
  });
  return {
    render(nextProps = props) {
      props = nextProps;
      cursor = 0;
      return exports.testComponents[name](props);
    },
  };
}

test("current-page ghosts request metadata on mount and their images load eagerly without scrolling", () => {
  const tokens = Array.from({ length: 13 }, (_, index) => ({ tokenId: index + 1, tokenURI: "ipfs://metadata/" + (index + 1) }));
  const gallery = componentHarness("ConnectedGallery", { address: "0x1111111111111111111111111111111111111111" }, () => ({
    data: { tokens, balance: tokens.length }, isError: false, isPending: false, isFetching: false,
  }));
  const cards = nodes(gallery.render()).filter(node => node.type?.name === "GhostCard");
  assert.equal(cards.length, 6);
  const requested = [];
  for (const card of cards) {
    const view = componentHarness("GhostCard", card.props, options => {
      if (options.enabled) requested.push(options.queryKey[3]);
      return metadata;
    });
    const artwork = nodes(view.render()).find(node => node.type?.name === "GhostArtwork");
    const imageView = componentHarness("GhostArtwork", artwork.props);
    const image = nodes(imageView.render()).find(node => node.type === "img");
    assert.equal(image.props.loading, "eager");
    assert.equal(image.props.fetchPriority, "high");
    assert.equal(image.props.width, 640);
  }
  assert.deepEqual(requested, [1, 2, 3, 4, 5, 6]);
});

test("a modal immediately displays the exact cached thumbnail without another responsive candidate", () => {
  const view = componentHarness("GhostArtwork", { token, metadata, expanded: true, preview });
  const images = nodes(view.render()).filter(node => node.type === "img");
  assert.equal(images.length, 2);
  assert.equal(images[0].props.src, preview.src);
  assert.equal(images[0].props.srcSet, undefined);
  assert.equal(images[0].props.loading, "eager");
  assert.ok(images[1].props.className.includes("opacity-0"));
  assert.match(images[1].props.srcSet, /1080w/);
  assert.equal(images[1].props.fetchPriority, "high");
});

test("the larger image replaces the thumbnail only on load and trait refreshes keep the working CDN", () => {
  const view = componentHarness("GhostArtwork", { token, metadata, expanded: true, preview });
  const before = nodes(view.render()).filter(node => node.type === "img");
  before[1].props.onLoad({ currentTarget: { currentSrc: before[1].props.src } });
  const ready = nodes(view.render()).filter(node => node.type === "img");
  assert.equal(ready.length, 1);
  assert.equal(ready[0].props.src, before[1].props.src);
  assert.ok(!ready[0].props.className.includes("opacity-0"));
  const updated = nodes(view.render({ token, metadata: { ...metadata, data: { ...token.metadata, images: [ipfs], attributes: [{ traitType: "Eyes", value: "Cyclops" }] } }, expanded: true, preview })).filter(node => node.type === "img");
  assert.equal(updated.length, 1);
  assert.equal(updated[0].props.src, ready[0].props.src);
  assert.ok(!updated[0].props.className.includes("opacity-0"));
});

test("the cached thumbnail remains visible even if every larger-image source fails", () => {
  const data = { ...metadata, data: { ...token.metadata, images: [cdn, ipfs] } };
  const view = componentHarness("GhostArtwork", { token, metadata: data, expanded: true, preview, allowRetry: true });
  const count = ghostImageSources(data.data.images, preview.source).length;
  for (let attempt = 0; attempt < count; attempt++) {
    const images = nodes(view.render()).filter(node => node.type === "img");
    assert.equal(images[0].props.src, preview.src);
    images[1].props.onError();
    images[1].props.onError(); // Duplicate browser errors cannot skip a source.
  }
  const final = nodes(view.render());
  const images = final.filter(node => node.type === "img");
  assert.equal(images.length, 1);
  assert.equal(images[0].props.src, preview.src);
  assert.equal(images[0].props.alt, token.metadata.name);
  assert.ok(!final.some(node => node.props?.children === "Artwork is temporarily unavailable."));
});

test("a modal opened before its thumbnail loads still uses the normal image and retry path", () => {
  const data = { ...metadata, data: { ...token.metadata, images: [cdn] } };
  let retries = 0;
  const view = componentHarness("GhostArtwork", { token, metadata: { ...data, refetch() { retries++; } }, expanded: true, allowRetry: true });
  let images = nodes(view.render()).filter(node => node.type === "img");
  assert.equal(images.length, 1);
  assert.ok(!images[0].props.className.includes("opacity-0"));
  images[0].props.onError();
  const retry = nodes(view.render()).find(node => node.type === "button" && node.props.children === "Retry artwork");
  assert.ok(retry);
  retry.props.onClick();
  images = nodes(view.render()).filter(node => node.type === "img");
  assert.equal(images.length, 1);
  assert.equal(retries, 1);
});

test("the card passes the browser's actual loaded thumbnail and its successful gateway to the modal", () => {
  let selected;
  const card = componentHarness("GhostCard", { token, onSelect(button, loaded) { selected = { button, loaded }; } });
  const cardNodes = nodes(card.render());
  const artwork = cardNodes.find(node => node.type?.name === "GhostArtwork");
  const imageView = componentHarness("GhostArtwork", artwork.props);
  const image = nodes(imageView.render()).find(node => node.type === "img");
  const cached = "https://site.example" + ghostImageProps(cdn).srcSet.split(" ")[0];
  image.props.onLoad({ currentTarget: { currentSrc: cached, src: image.props.src } });
  const button = cardNodes.find(node => node.type === "button");
  button.props.onClick({ currentTarget: button });
  assert.equal(selected.loaded.src, cached);
  assert.equal(selected.loaded.source, cdn);
  const modal = componentHarness("GhostDetails", { token, preview: selected.loaded, onClose() {} });
  const modalArtwork = nodes(modal.render()).find(node => node.type?.name === "GhostArtwork");
  assert.equal(modalArtwork.props.preview, selected.loaded);
  assert.equal(modalArtwork.props.token.tokenId, 100);
});

test("selecting another NFT cannot carry the previous NFT's cached image into its modal", () => {
  const other = { tokenId: 123, metadata: { ...token.metadata, name: "Gary Ghosts #123" } };
  const queries = () => ({ data: { tokens: [token, other], balance: 2 }, isError: false, isPending: false, isFetching: false });
  const view = componentHarness("ConnectedGallery", { address: "0x1111111111111111111111111111111111111111" }, queries);
  let cards = nodes(view.render()).filter(node => node.type?.name === "GhostCard");
  const button = { isConnected: true, focus() {} };
  cards[0].props.onSelect(button, preview);
  let modal = nodes(view.render()).find(node => node.type?.name === "GhostDetails");
  assert.equal(modal.props.token.tokenId, 100);
  assert.equal(modal.props.preview.src, preview.src);
  modal.props.onClose();
  cards = nodes(view.render()).filter(node => node.type?.name === "GhostCard");
  cards[1].props.onSelect(button);
  modal = nodes(view.render()).find(node => node.type?.name === "GhostDetails");
  assert.equal(modal.props.token.tokenId, 123);
  assert.equal(modal.props.preview, undefined);
});

test("V2 ghost details pair its 2D artwork with the matching token's 3D model", () => {
  const view = componentHarness("GhostDetails", {
    token: { ...token, tokenId: 399 },
    address: "0x123",
    collection: "V2",
    onClose() {},
  });
  let tree = nodes(view.render());
  const download = tree.find(node => node.type === "model-download");
  assert.equal(download.props.tokenId,399);
  assert.equal(download.props.address,"0x123");
  const toggle = tree.find(node => node.type === "button" && node.props.children === "3D model");
  assert.ok(toggle);
  assert.equal(toggle.props["aria-pressed"], false);
  toggle.props.onClick();
  tree = nodes(view.render());
  const model = tree.find(node => node.type?.name === "OwnedGhost3DPreview");
  assert.ok(model);
  assert.equal(model.props.tokenId, 399);
  assert.equal(model.props.name, token.metadata.name);
  assert.equal(tree.find(node => node.type === "button" && node.props.children === "3D model").props["aria-pressed"], true);
  tree.find(node => node.type === "button" && node.props.children === "2D artwork").props.onClick();
  tree = nodes(view.render());
  assert.ok(tree.some(node => node.type?.name === "GhostArtwork"));
  assert.ok(!tree.some(node => node.type?.name === "OwnedGhost3DPreview"));
});

test("OG ghost details stay on their existing 2D artwork without a mismatched V2 model", () => {
  const view = componentHarness("GhostDetails", { token, collection: "OG", onClose() {} });
  const tree = nodes(view.render());
  assert.ok(!tree.some(node => node.type === "model-download"));
  assert.ok(!tree.some(node => node.type === "button" && node.props.children === "3D model"));
  assert.ok(tree.some(node => node.type?.name === "GhostArtwork"));
});

test("V2 token zero stays on its 2D artwork because no matching 3D model is defined", () => {
  const view = componentHarness("GhostDetails", {
    token: { ...token, tokenId: 0 },
    collection: "V2",
    onClose() {},
  });
  const tree = nodes(view.render());
  assert.ok(!tree.some(node => node.type === "model-download"));
  assert.ok(!tree.some(node => node.type === "button" && node.props.children === "3D model"));
  assert.ok(tree.some(node => node.type?.name === "GhostArtwork"));
});

test("all 750 V2 models resolve their background by token ID, including special editions", () => {
  const { previewBackground } = require("../src/lib/v2-preview-background.ts");
  const { ghosts } = require("../src/data/v2-rarity.json");
  assert.equal(ghosts.length, 750);
  const layers = new Set();
  for (const { id } of ghosts) {
    const background = previewBackground(id);
    assert.ok(background, "Missing background for #" + id);
    const image = background.match(/url\(\/([^)]*)\)/);
    if (![288, 484, 675].includes(id)) {
      assert.ok(image?.[1].startsWith("ghost-backgrounds/"));
      layers.add(image[1]);
    }
    if (image) assert.ok(fs.existsSync(path.join(__dirname, "../public", image[1])));
  }
  assert.equal(layers.size, 19);
  for (const [id, layer] of [[384, "sazon-eyes"], [633, "sazon-skull"], [447, "sazon-venom"], [336, "green-gradient"]]) {
    assert.equal(previewBackground(id), "url(/ghost-backgrounds/" + layer + ".webp) center / cover");
  }
  assert.equal(previewBackground(399), "url(/ghost-backgrounds/infared.webp) center / cover");
  assert.equal(previewBackground(415), "url(/ghost-backgrounds/zima-blue.webp) center / cover");
  assert.equal(previewBackground(146), "url(/ghost-backgrounds/infared.webp) center / cover");
  assert.equal(previewBackground(168), "url(/ghost-backgrounds/mint-green.webp) center / cover");
  assert.match(previewBackground(288), /sideprofilebg/);
  assert.match(previewBackground(484), /standardbg/);
  assert.equal(previewBackground(0), undefined);
});
