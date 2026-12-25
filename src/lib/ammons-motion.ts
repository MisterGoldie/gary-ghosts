export function spring(value: number, velocity: number, target: number, dt: number) {
  velocity += ((target - value) * 64 - velocity * 16) * dt;
  return [value + velocity * dt, velocity] as const;
}
