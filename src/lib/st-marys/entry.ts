import { MathUtils, Spherical, Vector3, type Object3D, type PerspectiveCamera } from "three";

export const streetTarget: [number, number, number] = [0, 9, 1];

export function createHospitalEntry(camera: PerspectiveCamera, doors: Object3D[]) {
  const target = new Vector3(...streetTarget);
  const start = new Spherical().setFromVector3(camera.position.clone().sub(target));
  const fov = camera.fov;
  const aim = new Vector3();
  const { lerp, smootherstep } = MathUtils;
  const turn = Math.abs(start.theta);
  const approach = 1.55 + turn * .45 + Math.max(0, Math.log(start.radius / 55)) * .36;
  const turnDelay = approach * Math.min(1, turn / 1.6);
  const duration = approach + 2.65;
  const doorZ = doors[0].position.z;

  function pose(seconds: number) {
    // Clear the wings before descending under the portico. A logarithmic
    // dolly keeps the approach smooth even when starting far above the site.
    const align = smootherstep(seconds, 0, approach * .84);
    const descend = smootherstep(seconds, turnDelay * .44, approach);
    const close = smootherstep(seconds, approach * .5, approach + .5);
    const orbitRadius = Math.exp(lerp(Math.log(start.radius), Math.log(36), descend));
    const radius = lerp(orbitRadius, doorZ + 3.6 - target.z, close);
    camera.position.setFromSphericalCoords(radius, lerp(start.phi, Math.PI/2, descend),
      start.theta * (1-align)).add(target);
    const t = seconds - approach;
    const walk = smootherstep(t, .48, 2.92);
    const ground = smootherstep(seconds, turnDelay * .58, approach);
    camera.position.y += (1.91 - target.y) * ground + .035 * Math.sin(walk * Math.PI * 6);
    camera.position.z -= 6.6 * walk;
    aim.set(0, lerp(target.y, 2.2, descend) - .23*walk, lerp(target.z, doorZ - 1, align) - 5*walk);
    camera.lookAt(aim);
    camera.fov = lerp(fov, 68, close);
    camera.updateProjectionMatrix();

    for (const door of doors) {
      const offset = door.position.x > 0 ? .11 : 0;
      door.rotation.y = -Math.sign(door.position.x) * 1.53 * smootherstep(t, offset, 1.34 + offset);
    }
    return smootherstep(seconds, duration - .57, duration);
  }

  return {
    duration, pose,
    isOpen: () => Math.abs(doors[0].rotation.y) > .005,
    reset() { for (const door of doors) door.rotation.y = 0; },
  };
}
