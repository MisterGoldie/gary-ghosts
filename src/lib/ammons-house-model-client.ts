"use client";

import {
  CanvasTexture, Group, InstancedMesh, Light, Material, Mesh, MeshLambertMaterial, MeshStandardMaterial, ObjectLoader, PlaneGeometry,
  Sprite, SpriteMaterial, Texture, type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Obstacle } from "./ammons-interior";
import { weatherSurfaces } from "./exploration/weather";

const extendedObjectLoader = ObjectLoader as typeof ObjectLoader & {
  registerGeometry(type: string, geometryClass: typeof RoundedBoxGeometry): void;
};
extendedObjectLoader.registerGeometry("RoundedBoxGeometry", RoundedBoxGeometry);

type JsonRecord = Record<string, unknown>;
type SerializedBounds = { min: [number, number, number]; max: [number, number, number] };
type InteriorMetadata = {
  frontDoor: string;
  refrigerator: string;
  obstacles: Obstacle[];
  chairObstacle: Obstacle;
  recordBounds: SerializedBounds;
  groceryBounds: SerializedBounds;
  coffeeBounds: SerializedBounds;
  books: { id: string; title: string; bounds: SerializedBounds }[];
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVector(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 && value.every(component => typeof component === "number" && Number.isFinite(component));
}

function isSerializedBounds(value: unknown): value is SerializedBounds {
  return isRecord(value) && isVector(value.min) && isVector(value.max);
}

function isObstacle(value: unknown): value is Obstacle {
  return isRecord(value) && ["left", "right", "back", "front"].every(key => typeof value[key] === "number")
    && typeof value.downstairs === "boolean";
}

function isInteriorMetadata(value: unknown): value is InteriorMetadata {
  return isRecord(value)
    && typeof value.frontDoor === "string"
    && typeof value.refrigerator === "string"
    && Array.isArray(value.obstacles) && value.obstacles.every(isObstacle)
    && isObstacle(value.chairObstacle)
    && isSerializedBounds(value.recordBounds)
    && isSerializedBounds(value.groceryBounds)
    && isSerializedBounds(value.coffeeBounds)
    && Array.isArray(value.books)
    && value.books.every(book => isRecord(book) && typeof book.id === "string" && typeof book.title === "string" && isSerializedBounds(book.bounds));
}

function parseScene(value: unknown) {
  if (!isRecord(value) || !isRecord(value.object) || typeof value.object.type !== "string") {
    throw new Error("The house scene response is invalid.");
  }
  const parsed = new ObjectLoader().parse(value as Parameters<ObjectLoader["parse"]>[0]);
  if (!(parsed instanceof Group)) throw new Error("The house scene response is not a group.");
  return parsed;
}

export function fetchAmmonsScene(scene: "exterior", wallet: string, signal: AbortSignal): Promise<{ group: Group; metadata: { door: string } }>;
export function fetchAmmonsScene(scene: "interior", wallet: string, signal: AbortSignal): Promise<{ group: Group; metadata: InteriorMetadata }>;
export async function fetchAmmonsScene(scene: "exterior" | "interior", wallet: string, signal: AbortSignal) {
  const response = await fetch(`/api/explore/ammons-house?scene=${scene}`, {
    cache: "no-store",
    credentials: "same-origin",
    headers: { "X-Wallet-Address": wallet },
    signal,
  });
  if (!response.ok) throw new Error(`House scene request failed (${response.status}).`);
  const payload: unknown = await response.json();
  if (!isRecord(payload) || !isRecord(payload.metadata)) throw new Error("The house scene response is invalid.");
  const group = parseScene(payload.scene);
  const textures = new Set<Texture>();
  const weather = weatherSurfaces(textures, { ceilingHeight: scene === "interior" ? 2.86 : 0 });
  const restored = new Set<Material>();
  group.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const material = object.material;
    if (!(material instanceof MeshStandardMaterial || material instanceof MeshLambertMaterial) || restored.has(material)) return;
    const profile = material.userData.ammonsWeather;
    if (profile) {
      weather([material], profile.wear, profile.rust, profile.relief);
      restored.add(material);
    }
  });
  sceneTextures.set(group, textures);
  if (scene === "exterior") {
    if (typeof payload.metadata.door !== "string") throw new Error("The exterior scene response is missing its door.");
    restoreExteriorArtwork(group);
    return { group, metadata: { door: payload.metadata.door } };
  }
  if (!isInteriorMetadata(payload.metadata)) throw new Error("The interior scene response is invalid.");
  return { group, metadata: payload.metadata };
}

function restoreExteriorArtwork(group: Group) {
  function signTexture(label: string) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create the street sign artwork.");
    context.fillStyle = "#285c49";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#e7e6d3";
    context.lineWidth = 6;
    context.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "bold 37px sans-serif";
    context.fillText(label, canvas.width / 2, canvas.height / 2);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = "srgb";
    texture.anisotropy = 4;
    return texture;
  }

  for (const [name, label] of [["Carolina St street sign", "CAROLINA ST"], ["E 39th Ave street sign", "E 39TH AVE"]]) {
    const map = signTexture(label);
    const material = new MeshStandardMaterial({ map, roughness: 0.92 });
    for (const side of ["front", "back"]) {
      const face = group.getObjectByName(`${name} ${side}`);
      if (face instanceof Mesh) face.material = material;
    }
  }

  if (!group.getObjectByName("3860 address plaque")) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create the address plaque artwork.");
    context.fillStyle = "#d8d1b9";
    context.fillRect(0, 0, 64, 256);
    context.fillStyle = "#292f2a";
    context.textAlign = "center";
    context.font = "bold 47px serif";
    [..."3860"].forEach((digit, index) => context.fillText(digit, 32, 53 + index * 59));
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = "srgb";
    const plaque = new Mesh(new PlaneGeometry(0.13, 0.52), new MeshStandardMaterial({ map: texture, roughness: 0.92 }));
    plaque.name = "3860 address plaque";
    plaque.position.set(2.37, 2.3, 3.9);
    plaque.castShadow = false;
    group.add(plaque);
  }

  if (!group.getObjectByName("Ground mist")) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create the ground mist texture.");
    const gradient = context.createRadialGradient(64, 32, 2, 64, 32, 60);
    gradient.addColorStop(0, "rgba(214,221,214,0.64)");
    gradient.addColorStop(0.48, "rgba(176,189,181,0.29)");
    gradient.addColorStop(1, "rgba(160,172,164,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 64);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = "srgb";
    for (const position of [[-2.4, 0.51, 4.2], [2.8, 0.54, 3.4], [-3.4, 0.49, -3.9]] as const) {
      const material = new SpriteMaterial({ map: texture, opacity: 0.18, depthWrite: false, toneMapped: false });
      material.name = "Ammons exterior mist";
      const sprite = new Sprite(material);
      sprite.name = "Ground mist";
      sprite.position.set(position[0], position[1], position[2]);
      sprite.scale.set(6.4, 0.65, 1);
      group.add(sprite);
    }
  }
}

export function setAmmonsExteriorNight(group: Group, night: boolean) {
  group.traverse(object => {
    const materials = object instanceof Mesh ? (Array.isArray(object.material) ? object.material : [object.material]) : [];
    for (const material of materials) {
      if (material.name === "Ammons exterior glass" && material instanceof MeshStandardMaterial) material.emissiveIntensity = night ? 0.42 : 0.015;
      if (material.name === "Ammons exterior curtain" && material instanceof MeshStandardMaterial) material.emissiveIntensity = night ? 0.19 : 0;
    }
    if ("intensity" in object && object.name === "Ammons exterior porch light") object.intensity = night ? 3.2 : 0;
    if (object instanceof Sprite && object.name === "Ground mist" && object.material instanceof SpriteMaterial) {
      object.material.opacity = night ? 0.18 : 0.035;
    }
  });
}

const sceneTextures = new WeakMap<Object3D, Set<Texture>>();

export function disposeAmmonsScene(root: Object3D) {
  const geometries = new Set<Mesh["geometry"]>();
  const materials = new Set<Material>();
  const textures = sceneTextures.get(root) ?? new Set<Texture>();
  sceneTextures.delete(root);
  root.traverse(object => {
    if (object instanceof Light) object.dispose();
    if (!(object instanceof Mesh || object instanceof Sprite)) return;
    if (object instanceof Mesh) geometries.add(object.geometry);
    if (object instanceof InstancedMesh) object.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
  });
  textures.forEach(texture => texture.dispose());
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
}

export type { InteriorMetadata, SerializedBounds };
