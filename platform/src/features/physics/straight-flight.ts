import type { StraightPlan as Plan } from './straight-flight-schema';
import { ImpactInputError } from './impact-models';
import { physicsSceneSchema } from './scene-spec';

type Motion = [number, number, number, number];
export function straightTimeline(p: Plan) {
  const sign = p.direction === 'right' ? 1 : -1;
  const angle = (Math.PI * p.angleDeg) / 180;
  const dx = sign * Math.cos(angle),
    dy = Math.sin(angle);
  const length = p.segments.reduce((sum, s) => sum + s.length, 0);
  let v = p.speed,
    start = 0,
    end = 0;
  const phases: { end: number; at: (t: number) => Motion }[] = [];
  const events: { t: number; label: string }[] = [];
  for (const segment of p.segments) {
    const accel =
      p.gravity * (-dy - segment.friction * Math.cos(angle)) + segment.appliedForce / p.mass;
    const v2 = v * v + 2 * accel * segment.length;
    if (v2 < -1e-8 || (v === 0 && accel <= 0))
      throw new ImpactInputError('物体无法按给定受力通过这段轨道，请核对初速、摩擦或距离。');
    const u = v,
      s0 = start,
      next = Math.sqrt(Math.max(0, v2));
    const dt = (2 * segment.length) / (u + next);
    end += dt;
    phases.push({
      end,
      at(t) {
        const s = s0 - length + u * t + (accel * t * t) / 2;
        return [dx * s, dy * s, dx * (u + accel * t), dy * (u + accel * t)];
      },
    });
    v = next;
    start += segment.length;
    events.push({
      t: end,
      label: `通过第 ${events.length + 1} 段，速度 ${Number(v.toFixed(4))} m/s`,
    });
  }
  const drop = p.landingDrop;
  if (drop !== null) {
    const vx = v * dx,
      vy = v * dy;
    const dt = (vy + Math.sqrt(vy * vy + 2 * p.gravity * drop)) / p.gravity;
    if (dt <= 0) throw new ImpactInputError('该抛出方向无法与给定落点高度形成一段飞行。');
    end += dt;
    phases.push({
      end,
      at: (t) => [vx * t, vy * t - (p.gravity * t * t) / 2, vx, vy - p.gravity * t],
    });
    events.push({
      t: end,
      label: `到达给定高度，水平射程 ${Number(Math.abs(vx * dt).toFixed(4))} m`,
    });
  }
  if (!phases.length || end > 20)
    throw new ImpactInputError('请给出可演示的轨道长度或抛体落差，过程须在 20 秒内。');
  if (
    length &&
    p.angleDeg !== 0 &&
    (Math.abs(p.angleDeg) < 5 || Math.abs(p.angleDeg) > 75 || length < 1 || length > 16)
  )
    throw new ImpactInputError(
      '当前轨道支持水平直道或 5° 至 75° 的固定斜面，斜面长度支持 1 至 16 m。',
    );
  const sample = (t: number): Record<string, Motion> => {
    const index = phases.findIndex((s) => t <= s.end);
    const i = index < 0 ? phases.length - 1 : index;
    return { m: phases[i].at(Math.min(t, end) - (phases[i - 1]?.end ?? 0)) };
  };
  return { duration: end, events, sample, length, sign };
}
export function makeStraightScene(p: Plan) {
  const motion = straightTimeline(p);
  const { length, sign } = motion;
  const start = motion.sample(0).m;
  const hasFlight = p.landingDrop !== null;
  const support =
    length && p.angleDeg !== 0
      ? {
          kind: 'incline',
          id: 'support',
          label: '斜面',
          angleDeg: Math.abs(p.angleDeg),
          length,
          facing: p.angleDeg < 0 ? p.direction : sign === 1 ? 'left' : 'right',
          position: p.angleDeg < 0 ? [0, 0, 0] : [start[0], start[1], 0],
        }
      : length
        ? {
            kind: 'block',
            id: 'support',
            label: '水平轨道',
            fixed: true,
            mass: 1,
            size: [length, 0.1, 0.5],
            position: [(-sign * length) / 2, -0.05, 0],
            color: '#477884',
          }
        : null;
  return physicsSceneSchema.parse({
    mechanism: p,
    title: [
      length ? (p.angleDeg === 0 ? '水平分段运动' : '固定斜面运动') : '',
      hasFlight ? '抛体运动' : '',
    ]
      .filter(Boolean)
      .join(' → '),
    gravity: p.gravity,
    dt: 0.01,
    duration: Math.max(1, motion.duration),
    ground: { y: Math.min(start[1] - 0.1, -(p.landingDrop ?? 0) - 0.08) },
    bodies: [
      {
        ...(p.shape === 'ball'
          ? { kind: 'ball', radius: 0.16 / 2 }
          : { kind: 'block', size: [0.16, 0.16, 0.16] }),
        id: 'm',
        label: p.shape === 'ball' ? '小球' : '物块',
        mass: p.mass,
        position: [start[0], start[1], 0],
        color: '#f3a45d',
      },
      ...(support ? [support] : []),
    ],
    conservationNotes: motion.events.slice(-6).map((e) => e.label),
  });
}
