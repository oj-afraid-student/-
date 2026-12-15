import { ImpactInputError } from './impact-models';
import type { SimulationEventLog } from './scene-spec';

export type PointState = [x: number, y: number, vx: number, vy: number];
export const showValue = (x: number) => Number(x.toPrecision(6));
export function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new ImpactInputError(reason);
}

// Independent paths share a clock. At an impulse the later segment owns
// the common endpoint, with a separate observation just before contact.
export function eventMotion<T>() {
  const segments: { start: number; at: (t: number) => T }[] = [];
  const events: SimulationEventLog[] = [];
  let end = 0;
  return {
    get duration() {
      return end;
    },
    events,
    add(dt: number, at: (t: number) => T) {
      check(
        Number.isFinite(dt) && dt >= 0 && end + dt <= 20 + 1e-8,
        '运动超出 20 秒演示范围，请减少演示次数或核对物理量。',
      );
      segments.push({ start: end, at });
      end += dt;
    },
    mark(label: string, impact = false) {
      const dt = Math.min(1e-7, (end - (segments.at(-1)?.start ?? 0)) / 4);
      events.push(
        impact && dt > 0 ? { t: end, beforeT: end - dt, afterT: end, label } : { t: end, label },
      );
    },
    at(t: number) {
      const seg = segments.findLast((s) => s.start <= t) ?? segments[0];
      return seg.at(Math.max(0, Math.min(end, t) - seg.start));
    },
  };
}

export function elasticHit(movingMass: number, targetMass: number, incoming: number) {
  const impulse = (2 * movingMass * targetMass * incoming) / (movingMass + targetMass);
  return { outgoing: incoming - impulse / movingMass, target: impulse / targetMass };
}
