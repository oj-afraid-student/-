import { ImpactInputError } from './impact-models';
import { physicsSceneSchema, type PhysicsSceneSpec, type SimulationEventLog } from './scene-spec';
import type { Exchange } from './transport-schema';

type State = [number, number, number, number];
type Sample = (t: number) => Record<string, State>;
type Motion = {
  title: string;
  duration: number;
  sample: Sample;
  events: SimulationEventLog[];
  notes: string[];
  support: Record<string, unknown>;
  springEnergy?: (t: number) => number;
  parameters?: PhysicsSceneSpec['parameters'];
};
const n = (v: number) => Number(v.toFixed(4));
const orange = '#fb9349',
  blue = '#45bad7';
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new ImpactInputError(message);
}
function board(mass: number, length: number, label: string) {
  return {
    kind: 'plank',
    mass,
    length,
    label,
    thickness: 0.22,
    depth: 0.8,
    wheeled: false,
    color: '#b8874a',
  };
}

export function slidingPlank(
  p: Extract<Exchange, { kind: 'free_plank' }>,
): Motion & { leaves: boolean; travel: number; heatAt: (t: number) => number } {
  const { mass: m, boardMass: M, gravity: g, velocity: v, boardVelocity: u } = p;
  const w = v - u,
    speed = Math.abs(w),
    sign = Math.sign(w);
  check(speed > 1e-8, '物块与板已共速，请给出有相对运动的初速度。');
  const mu = p.friction ?? (p.commonTime ? speed / ((1 + m / M) * g * p.commonTime) : null);
  check(mu !== null && mu <= 2, '请提供板面动摩擦因数，或给出从上板到共速的时间。');
  const a = mu * g,
    decel = a * (1 + m / M);
  const sync = speed / decel,
    travel = (speed * sync) / 2;
  if (p.commonTime != null)
    check(Math.abs(sync - p.commonTime) < 1e-4, '共速时间和动摩擦因数不一致，请核对数据。');
  const length = p.length ?? travel + (p.offset ?? 0) + 0.6;
  check(length <= 80, '请给出板长，或核对相对滑动距离。');
  const offset = p.offset ?? (sign > 0 ? 0 : length);
  const available = sign > 0 ? length - offset : offset;
  check(offset <= length && available > 0, '物块起点应在木板上，且相对初速度应指向板内。');
  const leaves = travel > available + 1e-8;
  check(!leaves || p.commonTime == null, '板长不足，物块会在指定的共速时刻之前滑离。');
  const duration = leaves
    ? (2 * available) / (speed + Math.sqrt(Math.max(0, speed ** 2 - 2 * decel * available)))
    : sync;
  const sample: Sample = (t) => ({
    m: [offset + v * t - (sign * a * t * t) / 2, 0, v - sign * a * t, 0],
    M: [
      length / 2 + u * t + (sign * a * m * t * t) / (2 * M),
      -0.11,
      u + (sign * a * m * t) / M,
      0,
    ],
  });
  const end = sample(duration);
  return {
    leaves,
    travel,
    heatAt: (t) => m * a * (speed * t - (decel * t * t) / 2),
    title: '滑块与自由木板',
    duration,
    sample,
    support: { ...board(M, length, '木板'), topFriction: mu },
    events: [{ t: duration, label: leaves ? '滑块到达板端，开始滑离' : '物块与木板达到共速' }],
    notes: [
      `向右为正。μ = ${n(mu)}，${n(duration)} s 后物块、木板速度分别为 ${n(end.m[2])}、${n(end.M[2])} m/s。`,
      `相对滑行 ${n(Math.min(available, travel))} m，摩擦生热 ${n(m * a * Math.min(available, travel))} J。系统水平动量守恒。`,
      ...(mu > 0
        ? [
            `共速所需最短滑行距离 ${n(travel)} m。${p.length == null ? '木板按足够长演示。' : '不滑离的最大相对初速 ' + n(Math.sqrt(2 * decel * available)) + ' m/s。'}`,
          ]
        : []),
    ],
    parameters: [
      {
        id: 'velocity',
        target: 'exchange.velocity',
        label: '物块初速度（向右为正）',
        unit: 'm/s',
        value: v,
        min: -60,
        max: 60,
        step: 0.1,
      },
      {
        id: 'friction',
        target: 'exchange.friction',
        label: '板面动摩擦因数',
        unit: '',
        value: mu,
        min: 0,
        max: 2,
        step: 0.01,
      },
    ],
  };
}
function walk(p: Extract<Exchange, { kind: 'relative_walk' }>): Motion {
  const { mass: m, distance: L, recoilDistance: d } = p;
  const M = p.boardMass ?? (d ? (m * (L - d)) / d : 0);
  check(M >= 0.01 && M <= 1000, '请给出船的质量，或给出小于行走距离的船后退距离。');
  const shift = (L * m) / (M + m),
    sign = p.direction === 'right' ? 1 : -1;
  if (d) check(Math.abs(d - shift) < 1e-4, '船的后退距离与质量比不一致。');
  const duration = p.time ?? 4;
  const sample: Sample = (t) => {
    // Only relative displacement is prescribed. Smooth start and stop, fixed centre of mass.
    const q = t / duration,
      s = sign * q * q * (3 - 2 * q),
      rate = (sign * 6 * q * (1 - q)) / duration;
    return {
      m: [(-sign * L) / 2 + (L - shift) * s, 0, (L - shift) * rate, 0],
      M: [-shift * s, -0.11, -shift * rate, 0],
    };
  };
  return {
    title: '人船模型与质心守恒',
    duration,
    sample,
    support: board(M, L, '船'),
    events: [{ t: duration, label: '相对行走结束，两者静止' }],
    notes: [
      `系统水平质心不动，船后退 mL/(m+M) = ${n(shift)} m，人相对地面前进 ${n(L - shift)} m。船质量 M = m(L−d)/d = ${n(M)} kg。`,
      `相对位移决定最终位置。速度曲线按平滑起停示意，历时 ${duration} s。`,
    ],
  };
}

function wedge(p: Extract<Exchange, { kind: 'free_wedge' }>): Motion {
  const { mass: m, boardMass: M, length: L, gravity: g } = p;
  const rad = (p.angleDeg * Math.PI) / 180,
    sin = Math.sin(rad),
    cos = Math.cos(rad);
  const dx = (p.direction === 'right' ? 1 : -1) * cos;
  const accel = ((M + m) * g * sin) / (M + m * sin * sin);
  const duration = Math.sqrt((2 * L) / accel);
  const sample: Sample = (t) => {
    const s = (accel * t * t) / 2,
      v = accel * t,
      ratio = (m * dx) / (M + m);
    return {
      m: [-ratio * s + dx * (s - L), (L - s) * sin, (dx - ratio) * v, -sin * v],
      M: [-ratio * s, 0, -ratio * v, 0],
    };
  };
  return {
    title: '滑块与可动光滑斜面',
    duration,
    sample,
    support: {
      kind: 'incline',
      length: L,
      label: '可动斜面',
      friction: 0,
      angleDeg: p.angleDeg,
      facing: p.direction,
    },
    events: [{ t: duration, label: '滑块到达斜面底端' }],
    notes: [
      `水平方向质心不动，斜面移动 ${n((m * L * cos) / (m + M))} m。支持力有竖直分量，系统竖直动量不守恒。`,
      `滑块相对斜面的加速度 ${n(accel)} m/s²，历时 ${n(duration)} s。系统机械能守恒。`,
    ],
  };
}

function split(p: Extract<Exchange, { kind: 'separation' }>): Motion {
  const { massA: m, massB: M, initialSpeed: u, release } = p;
  const reduced = (m * M) / (m + M);
  const J =
    release.kind === 'energy'
      ? Math.sqrt(2 * reduced * release.value)
      : release.kind === 'relativeSpeed'
        ? reduced * release.value
        : release.kind === 'velocityA'
          ? m * (u - release.value)
          : release.kind === 'velocityB'
            ? M * (release.value - u)
            : release.value;
  check(J > 0, '请按初始位置区分左右物体并核对分离速度方向。');
  const a = u - J / m,
    b = u + J / M,
    E = (J * J) / (2 * reduced);
  const t0 = 0.3,
    duration = t0 + Math.min(1.5, 8 / (b - a));
  const sample: Sample = (t) => ({
    A: [u * Math.min(0, t - t0) + a * Math.max(0, t - t0) - 0.18, 0.18, t < t0 ? u : a, 0],
    B: [u * Math.min(0, t - t0) + b * Math.max(0, t - t0) + 0.18, 0.18, t < t0 ? u : b, 0],
  });
  return {
    title: p.spring ? '压缩弹簧释放与分离' : '两物体反冲分离',
    duration,
    sample,
    support: { kind: 'block', label: 'B', mass: M, size: [0.36, 0.36, 0.4], color: blue },
    events: [{ t: t0, beforeT: t0 - 1e-6, afterT: t0, label: '内力冲量使两物体分离' }],
    springEnergy: p.spring ? (t) => (t < t0 ? E : 0) : undefined,
    notes: [
      `分离前后动量守恒。向右为正，左、右两物体的速度分别为 ${n(a)}、${n(b)} m/s。`,
      `两物体分别受到 −${n(J)} 与 +${n(J)} N·s 的冲量，动能增加 ${n(E)} J。释放过程按瞬时冲量演示。`,
    ],
    parameters: [
      {
        id: 'energy',
        target: 'exchange.energy',
        label: '释放能量',
        unit: 'J',
        value: E,
        min: Math.min(0.01, E),
        max: Math.min(100000, Math.max(10, E * 2)),
        step: 0.01,
      },
    ],
  };
}
export function exchangeTimeline(p: Exchange) {
  const result =
    p.kind === 'free_plank'
      ? slidingPlank(p)
      : p.kind === 'relative_walk'
        ? walk(p)
        : p.kind === 'free_wedge'
          ? wedge(p)
          : split(p);
  check(
    result.duration > 0 && result.duration <= 20,
    '该运动超出 20 秒演示范围，请核对速度及距离。',
  );
  if (p.representative)
    result.notes.push('符号条件按代表值演示，保留题中给定的比例。图中数值仅表示这一组条件。');
  return result;
}

export function makeExchangeScene(p: Exchange): PhysicsSceneSpec {
  const motion = exchangeTimeline(p),
    initial = motion.sample(0);
  const pair = p.kind === 'separation',
    first = pair ? 'A' : 'm',
    second = pair ? 'B' : 'M';
  const pose = (id: string) => ({
    id,
    position: [initial[id][0], initial[id][1], 0],
    velocity: [initial[id][2], initial[id][3], 0],
  });
  const onSlope = p.kind === 'free_wedge';
  return physicsSceneSchema.parse({
    title: motion.title,
    mechanism: p,
    duration: Math.max(1, motion.duration),
    dt: 0.01,
    gravity: 'gravity' in p ? p.gravity : 10,
    ground: { y: pair || onSlope ? 0 : -0.22 },
    bodies: [
      {
        ...('shape' in p && p.shape === 'ball'
          ? { kind: 'ball', radius: 0.16 }
          : {
              kind: 'block',
              size: pair
                ? [0.36, 0.36, 0.4]
                : p.kind === 'relative_walk'
                  ? [0.26, 0.58, 0.3]
                  : [0.32, 0.32, 0.36],
            }),
        ...pose(first),
        mass: pair ? p.massA : p.mass,
        label: pair ? 'A' : p.kind === 'relative_walk' ? '人' : '物体',
        color: orange,
      },
      {
        ...motion.support,
        ...(onSlope
          ? { id: second, position: [initial[second][0], initial[second][1], 0] }
          : pose(second)),
      },
    ],
    parameters: motion.parameters ?? [],
    conservationNotes: motion.notes,
  });
}
