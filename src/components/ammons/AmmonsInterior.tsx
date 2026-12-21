"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Box3, BufferGeometry, Frustum, Group, Material, MathUtils, Matrix4, Mesh, Object3D, PerspectiveCamera, Texture, TextureLoader, Vector3 } from "three";
import { USDLoader } from "three/addons/loaders/USDLoader.js";
import { weatherShoe } from "@/lib/ammons-weather";
import { LoadingManager } from "three";
import { createInteriorGesture, hitsClue, hitsLivingRoomBook, hitsPorchShoes } from "@/lib/ammons-book";
import { createHouseGhost } from "@/lib/ammons-ghost";
import type { HouseSceneProps } from "@/lib/ammons-house";
import { advance, atRoom, couchSeat, currentRoom, floorHeight, frontDoorArrival, stairs, viewPitch, type Walker, type WalkKey } from "@/lib/ammons-interior";
import { createAmmonsInteriorModel } from "@/lib/ammons-interior-model";
import { createPorchExit } from "@/lib/ammons-entry";
import { createSeatMotion } from "@/lib/ammons-seat";
import { handwriting } from "./book-handwriting";

const noteMessages = { living: "boo", basement: "JH39NC4" };
const clockBounds = new Box3().setFromCenterAndSize(new Vector3(0.74, 1.82, 2.81), new Vector3(0.72, 0.72, 0.18));
const paintingBounds = new Box3().setFromCenterAndSize(new Vector3(0.38, 2, -0.78), new Vector3(0.85, 0.85, 0.02));
const couchBounds = new Box3(new Vector3(-3.36, 0.1, 0.07), new Vector3(-2.3, 1.14, 2.27));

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

function PorchShoes({ model }: { model: ReturnType<typeof createAmmonsInteriorModel> }) {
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

export default function AmmonsInterior({ night, visible, walkRef, onRoomChange, onReady, onReadNote, onReadBook, onInspectShoe,
  passage, entryShade, onThreshold, onSeatChange, onStep, onDoorOpen, onCoffeeSip }: HouseSceneProps) {
  const { camera, gl, invalidate, size } = useThree();
  const [model, setModel] = useState<ReturnType<typeof createAmmonsInteriorModel> | null>(null);
  const walker = useRef({ ...frontDoorArrival });
  const standing = useRef<Walker | null>(null);
  const seatMotion = useRef<ReturnType<typeof createSeatMotion> | null>(null);
  const leaving = passage === "exit";
  const exit = useRef<ReturnType<typeof createPorchExit> | null>(null);
  const exitDoorOpened = useRef(false);
  const elapsed = useRef(0);
  const stepDistance = useRef(0.3);
  const coffeeSipAt = useRef<number | null>(null);
  const room = useRef(currentRoom(walker.current));
  const keys = useRef(new Set<WalkKey>());
  const ghost = useRef<ReturnType<typeof createHouseGhost> | null>(null);
  const reducedMotion = useRef(false);

  useLayoutEffect(() => {
    const interior = createAmmonsInteriorModel();
    let disposed = false;
    const poster = new TextureLoader().load("/ammonposter.webp", art => {
      if (disposed) return;
      interior.setPoster(art);
      invalidate();
    });
    const texture = new TextureLoader().load("/livingroom.webp", art => {
      if (disposed) return;
      interior.setPainting(art);
      setModel(interior);
    }, undefined, () => {
      if (!disposed) setModel(interior);
    });
    return () => {
      disposed = true;
      poster.dispose();
      texture.dispose();
      interior.dispose();
    };
  }, [invalidate]);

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
      const fading = updateFootprints(step);
      const inKitchen = currentRoom(walker.current) === "kitchen";
      const doorsMoving = updateKitchenDoors(step, inKitchen);
      const buzzing = flies.update(step, inKitchen, camera.position);
      // Keep wandering even behind the viewer, but let the room sit idle
      // once the last visible frame has been cleared.
      view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      updateChair(step, view, camera.position);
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
    const texture = new TextureLoader().load("/ammons-ghost.webp?v=2", art => {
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
    const held = keys.current;
    const gesture = createInteriorGesture(
      (x, y, touch) => {
        const room = currentRoom(walker.current);
        const bounds = canvas.getBoundingClientRect();
        if (room === "porch" || room === "living") {
          const pair = model.group.getObjectByName("Scary Gary porch shoes");
          if (pair && hitsPorchShoes(camera, model.group, pair, x, y, bounds, touch)) return "shoes";
        }
        if (room === "kitchen") return hitsClue(camera, model.group, x, y, bounds, model.groceryBounds, model.refrigerator) && "groceries";
        if (room === "basement") return night && hitsClue(camera, model.group, x, y, bounds, model.noteBounds);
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
        const speed = 2.4 / Math.max(320, canvas.clientHeight);
        const pose = walker.current;
        pose.yaw += dx * speed;
        pose.pitch = MathUtils.clamp(pose.pitch - dy * speed, -1.25, 1.25);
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
          model.bookLift.reset();
          if (reducedMotion.current) onReadBook(target.story);
          else model.bookcase.start(target, performance.now(), handwriting.style.fontFamily);
          invalidate();
          return;
        }
        if (target === "coffee" && standing.current) {
          const now = performance.now();
          if (model.coffee.start(now)) coffeeSipAt.current = now + 950;
          invalidate();
          return;
        }
        if (target === "couch") {
          walkRef.current?.toggleSeat();
          return;
        }
        const room = currentRoom(walker.current);
        if (room !== "basement" && room !== "living") return;
        model.bookcase.reset();
        if (reducedMotion.current) {
          onReadNote(noteMessages[room]);
          return;
        }
        (room === "basement" ? model.noteLift : model.bookLift).start(performance.now());
        invalidate();
      },
      target => target === "shoes" || target === "records" ? 14 : 8,
    );
    function stop() {
      held.clear();
      gesture.cancel();
    }
    function startLook(event: PointerEvent) {
      if (seatMotion.current) return;
      if (!gesture.start(event)) return;
      canvas.closest<HTMLElement>(".ammons-viewer")?.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
    }
    walkRef.current = {
      toggleSeat() {
        if (seatMotion.current || currentRoom(walker.current) !== "living") return;
        stop();
        const from = walker.current;
        if (standing.current) {
          model.coffee.reset();
          coffeeSipAt.current = null;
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
        coffeeSipAt.current = null;
        stepDistance.current = 0.3;
        model.coffee.reset();
        seatMotion.current = null;
        standing.current = null;
        onSeatChange(false);
        model.bookLift.reset();
        model.bookcase.reset();
        model.noteLift.reset();
        walker.current = atRoom(destination);
        invalidate();
      },
      press(key) {
        if (seatMotion.current) return;
        if (standing.current && key !== "ArrowLeft" && key !== "ArrowRight") return;
        if (held.has(key)) return;
        held.add(key);
        // A single tap should also take a step, even between two rendered frames.
        const beforeX = walker.current.x;
        const beforeZ = walker.current.z;
        advance(walker.current, model.obstacles, held, 0.085);
        stepDistance.current += Math.hypot(walker.current.x - beforeX, walker.current.z - beforeZ);
        if (stepDistance.current >= 0.42) { onStep(); stepDistance.current = 0; }
        invalidate();
      },
      release(key) { held.delete(key); },
      stop,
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
      canvas.removeEventListener("pointerdown", startLook);
      canvas.removeEventListener("pointermove", gesture.move);
      canvas.removeEventListener("pointerup", gesture.end);
      canvas.removeEventListener("pointercancel", gesture.cancel);
      canvas.removeEventListener("lostpointercapture", gesture.cancel);
      window.removeEventListener("blur", stop);
    };
  }, [model, gl, camera, invalidate, onReady, onReadNote, onReadBook, onInspectShoe, onSeatChange, onStep, onCoffeeSip, walkRef, leaving, night]);

  useEffect(() => {
    if (visible) invalidate();
    else {
      model?.bookLift.reset();
      model?.bookcase.reset();
      model?.coffee.reset();
      coffeeSipAt.current = null;
      model?.noteLift.reset();
      walkRef.current?.stop();
    }
  }, [visible, invalidate, walkRef, model]);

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
    const held = keys.current;
    if (held.size) {
      const beforeX = pose.x;
      const beforeZ = pose.z;
      advance(pose, model.obstacles, held, Math.min(delta, 0.07));
      stepDistance.current += Math.hypot(pose.x - beforeX, pose.z - beforeZ);
      if (stepDistance.current >= 0.42) { onStep(); stepDistance.current = 0; }
      invalidate();
    }
    const next = currentRoom(pose);
    if (room.current !== next) {
      model.bookLift.reset();
      model.bookcase.reset();
      model.noteLift.reset();
      room.current = next;
      onRoomChange(next);
    }
    if (next === "living" && model.bookcase.update(performance.now(), camera, onReadBook)) invalidate();
    if ((night && next === "basement") || next === "living") {
      const lift = next === "basement" ? model.noteLift : model.bookLift;
      if (lift.update(performance.now(), () => onReadNote(noteMessages[next]))) invalidate();
    }
    const motion = seatMotion.current;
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
    camera.position.set(pose.x, standing.current ? 1.24 : floorHeight(pose) + 1.51, pose.z);
    camera.rotation.set(viewPitch(pose), -pose.yaw, 0, "YXZ");
    const now = performance.now();
    const coffeeAnimating = model.coffee.update(now, camera, reducedMotion.current);
    if (coffeeAnimating) invalidate();
    if (coffeeSipAt.current !== null && now >= coffeeSipAt.current) {
      coffeeSipAt.current = null;
      if (coffeeAnimating) onCoffeeSip();
    }
    if (reducedMotion.current) ghost.current?.update(0, camera.position, true);
  });

  return model ? (
    <>
      <primitive object={model.group} dispose={null} />
      <PorchShoes model={model} />
    </>
  ) : null;
}
