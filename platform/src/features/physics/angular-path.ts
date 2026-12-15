import { ImpactInputError } from './impact-models';
// Integrate angle and angular speed to first contact, resolving the crossing within the last step.
export function angularPath(
  q: number,
  w: number,
  end: number | { duration: number },
  accel: (q: number, w: number) => number,
  step = 0.002,
) {
  const sign = typeof end === 'number' ? Math.sign(end - q) : 0;
  const states = [[q, w]];
  function advance(h: number, angle = q, rate = w) {
    const q = angle,
      w = rate;
    const a = accel(q, w),
      w2 = w + (h * a) / 2,
      q2 = q + (h * w) / 2,
      a2 = accel(q2, w2);
    const w3 = w + (h * a2) / 2,
      a3 = accel(q + (h * w2) / 2, w3),
      w4 = w + h * a3;
    return [
      q + (h * (w + 2 * w2 + 2 * w3 + w4)) / 6,
      w + (h * (a + 2 * a2 + 2 * a3 + accel(q + h * w3, w4))) / 6,
    ];
  }
  while (states.length < 20000) {
    const next = advance(step);
    const elapsed = (states.length - 1) * step;
    if (typeof end === 'number' ? (next[0] - end) * sign >= 0 : elapsed + step >= end.duration) {
      let hi = step,
        lo = 0;
      if (typeof end === 'number') {
        for (let i = 0; i < 36; i++) {
          const mid = (lo + hi) / 2;
          if ((advance(mid)[0] - end) * sign >= 0) hi = mid;
          else lo = mid;
        }
      } else hi = end.duration - elapsed;
      const duration = elapsed + hi;
      const last = advance(hi);
      if (typeof end === 'number') last[0] = end;
      states.push(last);
      return {
        duration,
        at(t: number) {
          const i = Math.min(states.length - 2, Math.floor(Math.max(0, t) / step));
          if (t >= duration) return last;
          // Advance the fractional step with the same integrator. Interpolating
          // the velocity linearly creates an artificial loss of mechanical energy.
          return advance(Math.max(0, t - i * step), states[i][0], states[i][1]);
        },
      };
    }
    [q, w] = next;
    states.push(next);
  }
  throw new ImpactInputError('角运动超出可演示时长。');
}
