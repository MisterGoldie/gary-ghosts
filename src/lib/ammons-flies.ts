import * as THREE from "three";

// One batch for the bodies, heads and two beating wings of the entire swarm.
export function createKitchenFlies(geometry: THREE.BufferGeometry, material: THREE.Material, random = Math.random) {
  const flies = Array.from({ length: 22 }, () => ({
    phase: random() * Math.PI * 2,
    speed: 3 + random() * 4,
    radius: 0.12 + random() * 0.26,
    delay: random() * 1.4,
  }));
  const mesh = new THREE.InstancedMesh(geometry, material, flies.length * 4);
  mesh.name = "Kitchen flies";
  mesh.visible = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(-1.55, 1.5, -3.45), 2);
  const colors = [0x18130e, 0x090806, 0x827f70, 0x827f70].map(hex => new THREE.Color(hex));
  for (let i = 0; i < flies.length; i++) {
    colors.forEach((color, j) => mesh.setColorAt(i * 4 + j, color));
  }

  const body = new THREE.Object3D();
  const piece = new THREE.Matrix4();
  let time = -4 - random() * 6;
  let duration = 0, origin = 0, direction = 1;
  function update(seconds: number, inKitchen: boolean, eye: THREE.Vector3) {
    if (!mesh.visible && !inKitchen) return false;
    time += seconds;
    if (time < 0) return false;
    if (!mesh.visible) {
      mesh.visible = true;
      duration = 9 + random() * 5;
      origin = random() < 0.5 ? -2.56 : -0.65;
      direction = origin < -1 ? 1 : -1;
      mesh.count = 4 * (14 + Math.floor(random() * 9));
    }
    if (time >= duration) {
      mesh.visible = false;
      time = -26 - random() * 28;
      return true; // Clear the final frame in the demand-rendered room.
    }

    // Drift away from the counter, then scatter back in staggered bursts.
    const drift = Math.sin(Math.PI * time / duration);
    for (let i = 0; i < mesh.count / 4; i++) {
      const { phase, speed, radius, delay } = flies[i];
      const age = Math.min(time - delay, duration - time - (1.4 - delay));
      const spread = THREE.MathUtils.smootherstep(age, 0, 1.8);
      const t = time * speed + phase;
      const x = origin + direction * drift * 0.92 + radius * Math.sin(t) + 0.045 * Math.sin(3.7 * t);
      const y = 1.04 + spread * (0.48 + radius * 0.69 * Math.sin(1.31 * t) + 0.04 * Math.sin(4.1 * t));
      const z = -3.82 + spread * (0.74 + 0.32 * Math.cos(0.85 * t + phase) + 0.18 * Math.sin(time * 1.4));
      body.position.set(x, y, z);
      const size = THREE.MathUtils.smoothstep(age, 0, 0.45) * THREE.MathUtils.smoothstep(body.position.distanceTo(eye), 0.18, 0.55);
      body.scale.setScalar(size);
      body.rotation.set(-0.35 * Math.cos(1.31 * t), Math.atan2(radius * Math.cos(t), -0.272 * Math.sin(0.85 * t + phase)), 0, "YXZ");
      body.updateMatrix();
      mesh.setMatrixAt(4 * i, piece.makeScale(0.015, 0.014, 0.023).premultiply(body.matrix));
      mesh.setMatrixAt(4 * i + 1, piece.makeScale(0.012, 0.012, 0.012).setPosition(0, 0.002, 0.011).premultiply(body.matrix));
      const flap = 0.45 + 0.65 * Math.sin(73 * time + phase);
      for (let wing = 0; wing < 2; wing++) {
        const side = wing ? 1 : -1;
        piece.makeRotationZ(side * flap).scale(wingSize);
        piece.setPosition(side * 0.011 * Math.cos(flap), 0.004 + 0.011 * Math.sin(flap), -0.004);
        mesh.setMatrixAt(4 * i + 2 + wing, piece.premultiply(body.matrix));
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    return true;
  }
  const wingSize = new THREE.Vector3(0.02, 0.002, 0.009);
  return { mesh, update };
}
