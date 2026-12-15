import { angularPath } from './angular-path';

// A particle and a free guide share horizontal momentum. q is the angle
// from the downward radius. All positions here are relative to the guide.
export function movingArc(
  mass: number,
  guideMass: number,
  radius: number,
  g: number,
  entry: number,
) {
  const alpha = guideMass / (mass + guideMass),
    beta = mass / (mass + guideMass);
  const height = (alpha * entry ** 2) / (2 * g);
  // A top boundary computed by inversion can miss R by a rounding error.
  const rise = Math.abs(height - radius) < radius * 1e-10 ? radius : height;
  const flight = rise > radius;
  const top = rise >= radius ? Math.PI / 2 : 2 * Math.asin(Math.sqrt(rise / (2 * radius)));
  const vertical = flight ? Math.sqrt(2 * g * (rise - radius)) : 0;
  // Integrate downwards so a turning point at zero speed is an exact state.
  const down = angularPath(
    top,
    -vertical / radius,
    0,
    (q, w) =>
      (-Math.sin(q) * (g / radius + beta * Math.cos(q) * w * w)) /
      (alpha + beta * Math.sin(q) ** 2),
    Math.min(0.002, (0.03 * radius) / entry),
  );
  const duration = down.duration;
  function at(time: number, up: boolean) {
    const t = up ? duration - time : time;
    const q = t <= 1e-12 ? top : t >= duration - 1e-12 ? 0 : down.at(t)[0];
    const y = q === top ? Math.min(rise, radius) : 2 * radius * Math.sin(q / 2) ** 2;
    const v =
      (up ? 1 : -1) *
      Math.sqrt(Math.max(0, 2 * g * (rise - y)) / (alpha + beta * Math.sin(q) ** 2));
    // Horizontal acceleration of the guide contributes to the radial acceleration.
    const normal =
      (mass * (g * Math.cos(q) + (v * v) / radius)) / (1 + (mass / guideMass) * Math.sin(q) ** 2);
    return { x: radius * Math.sin(q), y, vx: v * Math.cos(q), vy: v * Math.sin(q), normal };
  }
  return { rise, flight, vertical, alpha, beta, duration, at };
}
