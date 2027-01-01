"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Box3, BufferGeometry, Frustum, Group, Material, MathUtils, Matrix4, Mesh, Object3D, PerspectiveCamera, Texture, TextureLoader, Vector3 } from "three";
import { USDLoader } from "three/addons/loaders/USDLoader.js";
import { weatherShoe } from "@/lib/ammons-weather";
import { LoadingManager, SRGBColorSpace } from "three";
import { bookBounds, hitsClue, hitsLivingRoomBook, hitsPorchShoes } from "@/lib/ammons-book";
import { createHouseGhost } from "@/lib/ammons-ghost";
import { usePlayer } from "@/components/exploration/usePlayer";
import { useWalking } from "@/components/exploration/useWalking";
import { WindowLightEffects } from "@/components/exploration/WindowLightEffects";
import { readController } from "@/lib/exploration/movement";
import { look } from "@/lib/exploration/movement";
import { createInteriorGesture } from "@/lib/exploration/gesture";
import type { HouseSceneProps } from "@/lib/ammons-house";
import { advance, atRoom, housePose, couchSeat, currentRoom, floorHeight, frontDoorArrival, stairs, viewPitch, walk, type Walker } from "@/lib/ammons-interior";
import { createAmmonsInteriorRuntime } from "@/lib/ammons-interior-runtime";
import { disposeAmmonsScene, fetchAmmonsScene } from "@/lib/ammons-house-model-client";
import { setHouseShadows } from "@/lib/exploration/ceiling-shadows";
import { createPorchExit } from "@/lib/ammons-entry";
import { createSeatMotion } from "@/lib/ammons-seat";
import { handwriting } from "./book-handwriting";

const bookMessage = "boo";
const clockBounds = new Box3().setFromCenterAndSize(new Vector3(0.74, 1.82, 2.81), new Vector3(0.72, 0.72, 0.18));
const paintingBounds = new Box3().setFromCenterAndSize(new Vector3(0.38, 2, -0.78), new Vector3(0.85, 0.85, 0.02));
const couchBounds = new Box3(new Vector3(-3.36, 0.1, 0.07), new Vector3(-2.3, 1.14, 2.27));
const couchRange = .8;
function nearCouch(p: Walker) {
  return Math.hypot(p.x-MathUtils.clamp(p.x,couchBounds.min.x,couchBounds.max.x),
    p.z-MathUtils.clamp(p.z,couchBounds.min.z,couchBounds.max.z)) <= couchRange;
}

function disposeModel(root: Object3D) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
  });
  textures.forEach(texture => texture.dispose());
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
}

function PorchShoes({ model }: { model: ReturnType<typeof createAmmonsInteriorRuntime> }) {
  const { invalidate } = useThree();

  useEffect(() => {
    let disposed = false;
    let pair: Group | null = null;
    let wear: Texture | undefined;
    const manager = new LoadingManager();
    manager.onLoad = () => { if (!disposed) invalidate(); };
    const loader = new USDLoader(manager);
    loader.load("/Scary%20Gary%20Chuck%20-%203D%20-%20Black%20Canvas.usdz", source => {
      if (disposed) {
        disposeModel(source);
        return;
      }

      const sourceBounds = new Box3().setFromObject(source, true);
      const sourceSize = sourceBounds.getSize(new Vector3());
      const length = Math.max(sourceSize.x, sourceSize.z);
      if (!Number.isFinite(length) || length <= 0) {
        console.error("The porch shoe USDZ contains no usable geometry.");
        disposeModel(source);
        return;
      }

      source.rotation.y = sourceSize.x > sourceSize.z ? Math.PI / 2 : 0;
      source.scale.setScalar(0.34 / length);
      source.updateMatrixWorld(true);
      const shoeBounds = new Box3().setFromObject(source, true);
      source.position.set(
        -(shoeBounds.min.x + shoeBounds.max.x) / 2,
        -shoeBounds.min.y,
        -(shoeBounds.min.z + shoeBounds.max.z) / 2,
      );
      wear = weatherShoe(source);
      source.traverse(object => {
        if (object instanceof Mesh) {
          object.castShadow = true;
          object.receiveShadow = true;
        }
      });

      pair = new Group();
      pair.name = "Scary Gary porch shoes";
      pair.position.set(0.48, 0, 4.58);
      const left = source.clone(true);
      const right = source.clone(true);
      left.position.x -= 0.09;
      right.position.x += 0.09;
      right.rotation.y += 0.06;
      pair.add(left, right);
      model.group.add(pair);
      pair.userData.bounds = new Box3().setFromObject(pair, true).expandByScalar(0.055);
      invalidate();
    }, undefined, error => {
      if (!disposed) console.error("Unable to load the Scary Gary porch shoes.", error);
    });

    return () => {
      disposed = true;
      if (pair) {
        wear?.dispose();
        pair.removeFromParent();
        disposeModel(pair);
      }
    };
  }, [model, invalidate]);

  return null;
}

export default function AmmonsInterior({ wallet, night, visible, thirdPerson, avatarId, avatarOptions, walkRef, onRoomChange, onReady, onReadNote, onReadBook, onInspectShoe,
  passage, entryShade, onThreshold, onControllerPrompt, onNearCouch, onSeatChange, onStep, onDoorOpen, onCoffeeSip, onUnavailable }: HouseSceneProps) {
  const { camera, scene, gl, invalidate, size } = useThree();
  const [model, setModel] = useState<ReturnType<typeof createAmmonsInteriorRuntime> | null>(null);
  const walker = useRef({ ...frontDoorArrival });
  const standing = useRef<Walker | null>(null);
  const seatMotion = useRef<ReturnType<typeof createSeatMotion> | null>(null);
  const leaving = passage === "exit";
  const exit = useRef<ReturnType<typeof createPorchExit> | null>(null);
  const exitDoorOpened = useRef(false);
  const elapsed = useRef(0);
  const nearby = useRef<((pressed?: boolean) => string) | null>(null);
  const room = useRef(currentRoom(walker.current));
  const couchInReach = useRef<boolean | undefined>(undefined);
  const ghost = useRef<ReturnType<typeof createHouseGhost> | null>(null);
  const reducedMotion = useRef(false);
  const { player, follow } = usePlayer(model?.group ?? null, thirdPerson && !leaving, avatarId, avatarOptions);
  const walking = useWalking(walker, model?.obstacles, advance, onStep, player);

  useLayoutEffect(() => {
    let disposed = false;
    let root: Group | undefined;
    let interior: ReturnType<typeof createAmmonsInteriorRuntime> | undefined;
    let poster: Texture | undefined;
    let painting: Texture | undefined;
    const controller = new AbortController();
    setModel(null);
    void fetchAmmonsScene("interior", wallet, controller.signal).then(result => {
      root = result.group;
      interior = createAmmonsInteriorRuntime(result.group, result.metadata);
      const loader = new TextureLoader();
      poster = loader.load("/ammonposter.webp", art => {
        if (disposed) { art.dispose(); return; }
        interior?.setPoster(art);
        invalidate();
      }, undefined, error => {
        if (!disposed) console.error("Unable to load the Ammons basement poster.", error);
      });
      painting = loader.load("/livingroom.webp", art => {
        if (disposed) { art.dispose(); return; }
        interior?.setPainting(art);
        setModel(interior ?? null);
      }, undefined, error => {
        if (!disposed) {
          console.error("Unable to load the Ammons living room painting.", error);
          setModel(interior ?? null);
        }
      });
    }).catch(error => {
      if (!disposed && !controller.signal.aborted) {
        console.error("Unable to load the authorized Ammons house interior.", error);
        if (root) disposeAmmonsScene(root);
        onUnavailable();
      }
    });
    return () => {
      disposed = true;
      controller.abort();
      if (interior) interior.dispose();
      else if (root) disposeAmmonsScene(root);
      poster?.dispose();
      painting?.dispose();
    };
  }, [wallet, invalidate, onUnavailable]);

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const { fov, near } = camera;
    camera.fov = MathUtils.clamp(86 - 13 * size.width / size.height, 57, 79);
    camera.near = 0.035;
    camera.updateProjectionMatrix();
    return () => {
      camera.fov = fov;
      camera.near = near;
      camera.updateProjectionMatrix();
    };
  }, [camera, size.width, size.height]);

  useLayoutEffect(() => {
    if (model) setHouseShadows(model.group, thirdPerson && !leaving);
    invalidate();
  }, [model, thirdPerson, leaving, invalidate]);

  useLayoutEffect(() => {
    model?.setNight(night);
    invalidate();
  }, [model, night, invalidate]);

  useEffect(() => {
    if (!model) return;
    let disposed = false;
    let inView = true;
    let timer: number | undefined;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const view = new Frustum(), projection = new Matrix4();
    const bounds = new Box3();
    const trail = new Box3(new Vector3(2.55, stairs.floor, stairs.bottomZ), new Vector3(3, 0, stairs.topZ));
    const kitchen = new Box3(new Vector3(-3.35, 0, -4.2), new Vector3(1.85, 2.65, -2.4));
    const { updateFootprints, updateKitchenDoors, updateChair, flies } = model;
    // Include the curled hood tip when the ghost turns sideways at the edge of the view.
    const ghostSize = new Vector3(0.96, 2.12, 0.96);
    let lastDraw = false;
    let previous = 0;
    function tick() {
      const spirit = ghost.current;
      const now = performance.now();
      const seconds = (now - previous) / 1000;
      previous = now;
      const step = Math.min(seconds, 0.1);
      if (player.current && !standing.current) invalidate();
      const fading = updateFootprints(step);
      const inKitchen = currentRoom(walker.current) === "kitchen";
      const doorsMoving = updateKitchenDoors(step, inKitchen);
      const buzzing = flies.update(step, inKitchen, camera.position);
      // Keep wandering even behind the viewer, but let the room sit idle
      // once the last visible frame has been cleared.
      view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      updateChair(step, view, player.current?.group.position ?? camera.position);
      if (fading && view.intersectsBox(trail)) invalidate();
      if ((doorsMoving || buzzing) && view.intersectsBox(kitchen)) invalidate();
      if (!spirit) return;
      spirit.update(seconds, camera.position, false);
      bounds.setFromCenterAndSize(spirit.group.position, ghostSize);
      bounds.min.y += 1;
      bounds.max.y += 1;
      const draw = spirit.group.visible && view.intersectsBox(bounds);
      if (draw || lastDraw) invalidate();
      lastDraw = draw;
    }
    function schedule() {
      if (disposed) return;
      window.clearInterval(timer);
      reducedMotion.current = motion.matches;
      if (motion.matches) flies.mesh.visible = false;
      if (inView && !document.hidden && !motion.matches) {
        previous = performance.now();
        timer = window.setInterval(tick, 1000 / 30);
      }
      invalidate();
    }
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      schedule();
    });
    observer?.observe(gl.domElement);
    motion.addEventListener("change", schedule);
    document.addEventListener("visibilitychange", schedule);
    schedule();
    const texture = new TextureLoader().load("/ghost-items/hooded-ghost.webp?v=2", art => {
      if (disposed) return;
      const spirit = createHouseGhost(art);
      ghost.current = spirit;
      model.group.add(spirit.group);
      schedule();
    });
    return () => {
      disposed = true;
      observer?.disconnect();
      window.clearInterval(timer);
      motion.removeEventListener("change", schedule);
      document.removeEventListener("visibilitychange", schedule);
      ghost.current?.group.removeFromParent();
      ghost.current?.dispose();
      ghost.current = null;
      texture.dispose();
    };
  }, [model, gl, invalidate, camera]);

  useLayoutEffect(() => {
    if (!leaving || !model || !(camera instanceof PerspectiveCamera)) return;
    exit.current = createPorchExit(camera, model.frontDoor, walker.current);
    exitDoorOpened.current = false;
    elapsed.current = 0;
    invalidate();
  }, [leaving, model, camera, invalidate]);

  useEffect(() => {
    if (!model || leaving) return;
    const canvas = gl.domElement;
    type HouseTarget = boolean | typeof model.bookcase.books[number] | "shoes" | "groceries" | "clock" | "painting" | "records" | "coffee" | "couch";
    const gesture = createInteriorGesture<HouseTarget>(
      (x, y, touch) => {
        const room = currentRoom(walker.current);
        const bounds = canvas.getBoundingClientRect();
        if (room === "porch" || room === "living") {
          const pair = model.group.getObjectByName("Scary Gary porch shoes");
          if (pair && hitsPorchShoes(camera, model.group, pair, x, y, bounds, touch)) return "shoes";
        }
        if (room === "kitchen") return hitsClue(camera, model.group, x, y, bounds, model.groceryBounds, model.refrigerator) && "groceries";
        if (room !== "living") return false;
        if (night && hitsClue(camera, model.group, x, y, bounds, clockBounds)) return "clock";
        if (hitsClue(camera, model.group, x, y, bounds, paintingBounds)) return "painting";
        if (hitsClue(camera, model.group, x, y, bounds, model.recordBounds)) return "records";
        const book = model.bookcase.books.find(item => hitsClue(camera, model.group, x, y, bounds, item.bounds));
        if (book) return book;
        if (standing.current && hitsClue(camera, model.group, x, y, bounds, model.coffee.bounds)) return "coffee";
        if (room === "living" && !standing.current && hitsClue(camera, model.group, x, y, bounds, couchBounds)) return "couch";
        return room === "living" && hitsLivingRoomBook(camera, model.group, x, y, bounds);
      },
      (dx, dy) => {
        look(walker.current, dx, dy, canvas.clientHeight);
        invalidate();
      },
      target => {
        if (target === "clock") {
          onReadNote("3:03 AM");
          return;
        }
        if (target === "painting") {
          onReadNote("Nice painting");
          return;
        }
        if (target === "records") {
          stop();
          document.querySelector<HTMLDialogElement>("#ammons-records")?.showModal();
          return;
        }
        if (target === "shoes") {
          const shoe = model.group.getObjectByName("Scary Gary porch shoes")?.children[0];
          if (shoe) {
            stop();
            onInspectShoe(shoe);
          }
          return;
        }
        if (target === "groceries") {
          onReadNote("groceries");
          return;
        }
        if (typeof target === "object") {
          stop();
          model.bookLift.reset();
          if (reducedMotion.current) onReadBook(target.story);
          else model.bookcase.start(target, performance.now(), handwriting.style.fontFamily);
          invalidate();
          return;
        }
        if (target === "coffee" && standing.current) {
          const now = performance.now();
          model.coffee.start(now);
          invalidate();
          return;
        }
        if (target === "couch") {
          walkRef.current?.toggleSeat();
          return;
        }
        if (currentRoom(walker.current) !== "living") return;
        model.bookcase.reset();
        if (reducedMotion.current) {
          onReadNote(bookMessage);
          return;
        }
        model.bookLift.start(performance.now());
        invalidate();
      },
      target => target === "shoes" || target === "records" ? 14 : 8,
    );
    function stop() {
      walking.stop();
      gesture.cancel();
    }
    function startLook(event: PointerEvent) {
      if (seatMotion.current || model?.bookcase.busy) return;
      if (!gesture.start(event)) return;
      canvas.closest<HTMLElement>(".tour-viewer")?.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
    }
    walkRef.current = {
      toggleSeat() {
        if (!standing.current && !nearCouch(walker.current)) return;
        if (seatMotion.current || model.bookcase.busy || currentRoom(walker.current) !== "living") return;
        stop();
        const from = walker.current;
        if (standing.current) {
          model.coffee.reset();
          walker.current = standing.current;
          standing.current = null;
        } else {
          standing.current = walker.current;
          walker.current = { ...couchSeat };
        }
        if (!reducedMotion.current) seatMotion.current = createSeatMotion(from, walker.current, !!standing.current);
        onSeatChange(!!standing.current);
        invalidate();
      },
      visit(destination) {
        stop();
        player.current?.reset();
        follow.current?.reset();
        walking.reset();
        model.coffee.reset();
        seatMotion.current = null;
        standing.current = null;
        onSeatChange(false);
        model.bookLift.reset();
        model.bookcase.reset();
        walker.current = atRoom(destination);
        // First-person bookmarks sit against walls. Leave space behind the
        // player on room jumps, without moving them when toggling the view.
        if (player.current) walk(walker.current, model.obstacles, 1.23, 0);
        invalidate();
      },
      press(key) {
        if (seatMotion.current || model.bookcase.busy) return;
        if (standing.current && key !== "ArrowLeft" && key !== "ArrowRight") return;
        walking.press(key);
        invalidate();
      },
      release: walking.release,
      stop,
    };
    nearby.current = pressed => {
      const p = walker.current;
      const room = currentRoom(p);
      type Target = Parameters<typeof gesture.select>[0];
      let best = Infinity, label = "";
      let target: Target;
      function offer(item: Target, text: string, box: Box3, range = .95) {
        const dx = MathUtils.clamp(p.x, box.min.x, box.max.x) - p.x;
        const dz = MathUtils.clamp(p.z, box.min.z, box.max.z) - p.z;
        const distance = Math.hypot(dx,dz);
        if (distance > range) return;
        const center = box.getCenter(new Vector3()).project(camera);
        if (center.z > 1 || center.z < -1 || Math.abs(center.x)>1.2) return;
        const score = distance * .35 + Math.hypot(center.x, center.y * .55);
        if (score >= best) return;
        best = score;
        target = item;
        label = text;
      }
      if (pressed !== undefined) {
        if (room === "porch" || room === "living") {
          const shoes = model.group.getObjectByName("Scary Gary porch shoes")?.userData.bounds;
          if (shoes) offer("shoes", "Inspect shoes", shoes, 1);
        }
        if (room === "kitchen") {
          model.refrigerator.updateWorldMatrix(true,false);
          offer("groceries", "Read note", model.groceryBounds.clone().applyMatrix4(model.refrigerator.matrixWorld));
        }
        if (room === "living") {
          if (night) offer("clock","Check time",clockBounds);
          offer("painting","View painting",paintingBounds);
          offer("records","Play records",model.recordBounds);
          for (const book of model.bookcase.books) offer(book, "Read " + book.story.title, book.bounds);
          if (standing.current) offer("coffee","Drink coffee",model.coffee.bounds,2);
          else {
            offer(true,"Open book",bookBounds);
            offer("couch","Sit on couch",couchBounds,couchRange);
          }
          if (!target && standing.current) label = "Stand up";
        }
      }
      gesture.select(target,pressed);
      return label;
    };
    canvas.addEventListener("pointerdown", startLook);
    canvas.addEventListener("pointermove", gesture.move);
    canvas.addEventListener("pointerup", gesture.end);
    canvas.addEventListener("pointercancel", gesture.cancel);
    canvas.addEventListener("lostpointercapture", gesture.cancel);
    window.addEventListener("blur", stop);
    if (!leaving) onReady();
    return () => {
      stop();
      walkRef.current = null;
      nearby.current = null;
      canvas.removeEventListener("pointerdown", startLook);
      canvas.removeEventListener("pointermove", gesture.move);
      canvas.removeEventListener("pointerup", gesture.end);
      canvas.removeEventListener("pointercancel", gesture.cancel);
      canvas.removeEventListener("lostpointercapture", gesture.cancel);
      window.removeEventListener("blur", stop);
    };
  }, [model, gl, camera, invalidate, onReady, onReadNote, onReadBook, onInspectShoe, onSeatChange, walking, onCoffeeSip, walkRef, leaving, night]);

  useEffect(() => {
    if (visible) invalidate();
    else {
      model?.bookLift.reset();
      model?.bookcase.reset();
      model?.coffee.reset();
      walkRef.current?.stop();
    }
  }, [visible, invalidate, walkRef, model]);

  // Wake the on-demand renderer when an idle controller starts moving.
  useEffect(() => {
    if (!visible || passage || !model || !navigator.getGamepads) return;
    let frame = 0, nextCheck = 0, controller = false, label = "";
    let previous: boolean | undefined;
    let backReleased = false;
    function show(next: string) {
      if (next !== label) onControllerPrompt(label = next);
    }
    function pointer() { controller = false; show(""); }
    function poll(now: number) {
      frame = requestAnimationFrame(poll);
      const input = seatMotion.current || model?.bookcase.busy ? undefined : readController(true);
      if (input?.move || input?.view) invalidate();
      const pad = input?.menu ? undefined : input;
      // Require a release after a modal closes so the same B press can't stand us up.
      const stand = standing.current && backReleased && pad?.back;
      backReleased = pad?.back === false;
      if (stand) {
        show("");
        nearby.current?.(undefined);
        walkRef.current?.toggleSeat();
        return;
      }
      if (pad?.move || pad?.view || pad?.select) controller = true;
      const single = walking.jump.poll(standing.current || pad?.open ? undefined : pad?.select, now);
      if (walking.jump.arc(now)) invalidate();
      const pressed = standing.current ? pad?.select : single;
      const changed = previous !== pressed;
      previous = pressed;
      if (!changed && (!controller || !pad || now < nextCheck)) return;
      nextCheck = now + 100;
      const action = nearby.current?.(pressed);
      show(controller && action ? action : "");
    }
    window.addEventListener("pointerdown", pointer);
    frame = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", pointer);
      show("");
    };
  }, [visible, passage, model, invalidate, onControllerPrompt, walkRef, walking]);

  useFrame((_, delta) => {
    if (!model) return;
    if (leaving) {
      if (!visible || !exit.current) return;
      elapsed.current += Math.min(delta, 0.06);
      const opacity = exit.current.pose(elapsed.current);
      if (!exitDoorOpened.current && model.frontDoor.rotation.y < -0.04) {
        exitDoorOpened.current = true;
        onDoorOpen();
      }
      entryShade.current?.style.setProperty("--shade", String(opacity));
      if (elapsed.current >= exit.current.duration) {
        exit.current = null;
        onThreshold(false);
      } else invalidate();
      return;
    }
    const pose = walker.current;
    if (walking.update(delta, visible && !seatMotion.current && !model.bookcase.busy, !!standing.current)) invalidate();
    const next = currentRoom(pose);
    const close = next === "living" && nearCouch(pose);
    if (couchInReach.current !== close) onNearCouch(couchInReach.current = close);
    if (room.current !== next) {
      model.bookLift.reset();
      model.bookcase.reset();
      room.current = next;
      onRoomChange(next);
    }
    if (next === "living" && model.bookLift.update(performance.now(), () => onReadNote(bookMessage))) invalidate();
    const motion = seatMotion.current;
    const avatar = player.current;
    if (avatar && (motion || standing.current)) {
      avatar.group.visible = false;
      avatar.reset();
      follow.current?.reset();
    }
    if (motion && visible && !reducedMotion.current) {
      motion.elapsed += Math.min(delta, 0.06);
      if (motion.elapsed < motion.duration) {
        const frame = motion.sample(motion.elapsed);
        camera.position.set(frame.x, frame.height, frame.z);
        camera.rotation.set(frame.pitch, -frame.yaw, 0, "YXZ");
        invalidate();
        return;
      }
    }
    seatMotion.current = null;
    const now = performance.now();
    const jump = standing.current ? 0 : walking.jump.arc(now);
    if (jump) invalidate();
    if (avatar && follow.current && !standing.current) {
      const dt = Math.min(delta, 0.07);
      const grounded = housePose(pose);
      const opacity = follow.current.place(camera, grounded, dt, reducedMotion.current);
      const landed = avatar.update(grounded, now / 1000, dt, reducedMotion.current, opacity * model.bookcase.avatarOpacity(now), undefined, undefined, jump);
      if (landed) onStep();
    } else {
      camera.position.set(pose.x, standing.current ? 1.24 : floorHeight(pose) + 1.51 + (reducedMotion.current ? 0 : .32*jump), pose.z);
      camera.rotation.set(viewPitch(pose), -pose.yaw, 0, "YXZ");
    }
    // Aim at this frame's camera after the third-person follow adjustment.
    if (next === "living" && model.bookcase.update(now, camera, onReadBook)) invalidate();
    const coffeeAnimating = model.coffee.update(now, camera, reducedMotion.current, onCoffeeSip);
    if (coffeeAnimating) invalidate();
    if (reducedMotion.current) ghost.current?.update(0, camera.position, true);
  });

  return model ? (
    <>
      <primitive object={model.group} dispose={null} />
      <WindowLightEffects interior="ammons" active={visible} reduced={reducedMotion} night={night}/>
      <PorchShoes model={model} />
    </>
  ) : null;
}
