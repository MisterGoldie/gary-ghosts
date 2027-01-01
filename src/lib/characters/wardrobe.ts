import { SRGBColorSpace, TextureLoader, type Texture } from "three";
import { buildPlayerGhost, createPlayerMotion, type createPlayerGhost } from "./player";

type Avatar = ReturnType<typeof createPlayerGhost>;
type Choice = number | undefined;
type Artwork = { texture: Texture; loaded: Promise<Texture | null>; users: number };
type Slot = {
  id: Choice;
  avatar?: Avatar;
  ready: boolean;
  cancel: () => void;
  promote?: () => void;
  urls: Set<string>;
  disposed: boolean;
};

// One walker, one spare. The spare is either the previous selection or the
// next owned model being assembled off scene. Nothing survives leaving the tour.
export function createWardrobe(show: (avatar: Avatar | null) => void, redraw: () => void,
  anisotropy: number, loader = new TextureLoader()) {
  const motion = createPlayerMotion();
  const textures = new Map<string, Artwork>();
  let current: Slot | undefined, spare: Slot | undefined;
  let selected: Choice, next: Choice;
  let warmup: ReturnType<typeof setTimeout> | undefined;

  function release(slot?: Slot) {
    if (!slot) return;
    slot.disposed = true;
    slot.cancel();
    for (const url of slot.urls) {
      const item = textures.get(url)!;
      if (--item.users === 0) {
        textures.delete(url);
        item.texture.dispose();
      }
    }
    slot.avatar?.dispose();
  }

  function load(slot: Slot, url: string | undefined, apply?: (texture: Texture) => void) {
    if (!url) return;
    let resource = textures.get(url);
    if (!resource) {
      let texture!: Texture;
      const loaded = new Promise<Texture | null>(resolve => {
        texture = loader.load(url, resolve, undefined, () => resolve(null));
      });
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = anisotropy;
      resource = { texture, loaded, users: 0 };
      textures.set(url, resource);
    }
    if (!slot.urls.has(url)) {
      slot.urls.add(url);
      resource.users++;
    }
    if (!apply) return;
    return resource.loaded.then(texture => {
      if (!texture || slot.disposed) return;
      apply(texture);
      if (current === slot) redraw();
    });
  }

  function warmNext() {
    clearTimeout(warmup);
    if (!current || current.id !== selected || next === undefined || spare?.id === next ||
        globalThis.document?.hidden ||
        (globalThis.navigator as Navigator & {connection?: {saveData?:boolean}})?.connection?.saveData) return;
    warmup = setTimeout(() => {
      if (globalThis.document?.hidden || next === undefined) return;
      release(spare);
      spare = prepare(next);
    }, spare?.id === undefined ? 400 : 1000);
  }

  function swap(slot: Slot) {
    if (slot.disposed || slot !== spare || slot.id !== selected || !slot.avatar) return;
    spare = current;
    current = slot;
    show(slot.avatar);
    if (slot.ready) warmNext();
  }

  function dress(slot: Slot, avatar: Avatar) {
    slot.avatar = avatar;
    const sheet = avatar.sheet;
    const artwork = [
      load(slot, sheet.eyeUrl, texture => { sheet.eyeArt.value = texture; }),
      load(slot, sheet.mouthUrl, texture => { sheet.mouthArt.value = texture; }),
      ...avatar.layers.map(({ url, material }) => load(slot, url, texture => {
        material.map = texture;
        if (material === sheet.material && avatar.glitchMaterial) {
          avatar.glitchMaterial.map = texture;
          avatar.glitchMaterial.visible = true;
          avatar.glitchMaterial.needsUpdate = true;
        }
        material.visible = true;
        material.needsUpdate = true;
      })),
    ];
    // Only time out a foreground request. A slow background fetch must
    // never reveal a partially dressed ghost on its own.
    let timeout: ReturnType<typeof setTimeout> | undefined;
    slot.cancel = () => clearTimeout(timeout);
    slot.promote = () => {
      if (!current) swap(slot);
      else if (!timeout) timeout = setTimeout(() => {
        timeout = undefined;
        swap(slot);
      }, 1500);
    };
    if (slot.id === selected) slot.promote();
    void Promise.all(artwork).then(() => {
      clearTimeout(timeout);
      if (slot.disposed) return;
      slot.promote = undefined;
      slot.ready = true;
      if (current === slot) warmNext();
      else swap(slot);
    });
  }

  function prepare(id: Choice) {
    const slot: Slot = { id, ready: false, disposed: false, cancel: () => {}, urls: new Set() };
    const build = buildPlayerGhost(id, motion, { floorShadow: true, castShadow: true });
    const step = () => {
      if (slot.disposed) return;
      const start = performance.now();
      do {
        const part = build.next();
        if (part.done) return dress(slot, part.value);
        part.value?.forEach(url => load(slot, url));
      } while (performance.now() - start < 6);
      schedule();
    };
    function schedule() {
      if (id !== selected && typeof requestIdleCallback === "function") {
        const idle = requestIdleCallback(step);
        slot.cancel = () => cancelIdleCallback(idle);
      } else {
        // Yield to input and rendering without waiting a full frame per part.
        const timer = setTimeout(step, id === selected ? 0 : 40);
        slot.cancel = () => clearTimeout(timer);
      }
    }
    slot.promote = () => {
      slot.cancel();
      schedule();
    };
    schedule();
    return slot;
  }

  return {
    select(id: Choice, owned: readonly { tokenId: number }[]) {
      clearTimeout(warmup);
      const index = owned.findIndex(t => t.tokenId === id);
      selected = index < 0 ? undefined : id;
      next = index < 0 ? undefined : owned[index + 1]?.tokenId;
      const stale = (slot: Slot) => slot.id !== undefined && !owned.some(t => t.tokenId === slot.id);
      if (current && stale(current)) {
        show(null);
        release(current);
        current = undefined;
      }
      if (spare && stale(spare)) {
        release(spare);
        spare = undefined;
      }
      if (current && current.id === selected) {
        if (current.ready) warmNext();
        return;
      }
      if (spare && spare.id === selected) {
        if (spare.ready) swap(spare);
        else spare.promote?.();
        return;
      }
      release(spare);
      spare = prepare(selected);
    },
    dispose() {
      clearTimeout(warmup);
      show(null);
      release(current);
      release(spare);
    },
  };
}
