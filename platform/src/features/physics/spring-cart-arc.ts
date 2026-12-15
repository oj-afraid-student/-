import { ImpactInputError } from './impact-models';
import { slidingPlank } from './momentum-exchange';
import { motionTimeline } from './motion-stages';
import { physicsSceneSchema, type PhysicsSceneSpec } from './scene-spec';
import type { SpringCartArc } from './transport-schema';

type State = [x: number, y: number, vx: number, vy: number];
const show = (n: number) => Number(n.toFixed(4));

export function springCartArcTimeline(p: SpringCartArc) {
  const {
    massA: a,
    massB: b,
    gravity: g,
    radius: r,
    friction: mu,
    length: L,
    massRange: range,
  } = p;
  const dir = p.arcSide === 'right' ? 1 : -1;
  // At the critical point N=0. The smooth fixed guide is reversible, so
  // use the same constrained arc traversal as the descending-track solver.
  const top = Math.sqrt(g * r);
  const arc = motionTimeline({
    kind: 'motion_stages',
    mass: b,
    gravity: g,
    stages: [
      {
        kind: 'fixed_arc',
        radius: r,
        entryElevationDeg: 90,
        exitDirection: dir === 1 ? 'left' : 'right',
        entrySpeed: top,
        smooth: true,
        bottomSpeed: null,
        frictionWork: null,
      },
    ],
  });
  const uB = Math.sqrt(5 * g * r),
    uA = (b * uB) / a;
  const energyA = (a * uA * uA) / 2;
  const energy = energyA + (b * uB * uB) / 2;
  const pressure = b * (g + (uB * uB) / r);
  // Q is limited by either the relative kinetic energy or the available deck.
  const cap = mu * a * g * L;
  const threshold = energyA > cap ? (a * cap) / (energyA - cap) : Infinity;
  if (range && range[0] > range[1]) throw new ImpactInputError('请核对小车质量范围的上下限。');
  const M = p.cartMass ?? (range ? Math.min(range[1], Math.max(range[0], threshold)) : null);
  if (M == null || (range && (M < range[0] || M > range[1])))
    throw new ImpactInputError('请提供小车质量，并核对它是否在题设范围内。');

  const board = slidingPlank({
    kind: 'free_plank',
    shape: 'block',
    mass: a,
    boardMass: M,
    gravity: g,
    velocity: -dir * uA,
    boardVelocity: 0,
    length: L,
    friction: mu,
    representative: false,
  });
  const heat = board.heatAt(board.duration);
  const nearEdge = Math.abs(board.travel - L) < 1e-8;
  const endLabel = board.leaves
    ? 'A 到达车尾，开始滑离'
    : nearEdge
      ? 'A 在车尾恰好与车共速'
      : 'A 与小车共速，未滑离';

  // The unbound spring does work for one quarter cycle. Its unknown
  // compression and the two unspecified lengths are for display only.
  const size = Math.min(r * 0.26, L * 0.22, 0.2);
  const halfGap = 2 * size;
  const omega = (uA + uB) / (0.65 * r);
  const released = Math.PI / (2 * omega);
  // Choose the two free coasting distances so both requested intervals
  // finish on the same frame. No extrapolation past the cart edge or top.
  const duration = released + Math.max(board.duration, arc.duration) + r / Math.max(uA, uB);
  if (!Number.isFinite(duration) || duration > 20)
    throw new ImpactInputError('两条路径的演示时间超过 20 秒，请核对长度和单位。');
  const onCart = duration - board.duration;
  const bottom = duration - arc.duration;
  const coast = (v: number, t: number) => halfGap + v * (1 / omega + t - released);
  const edge = -dir * coast(uA, onCart);
  const base = dir * coast(uB, bottom);
  const cartCenter = edge - (dir * L) / 2;
  const start = board.sample(0);
  function launch(v: number, t: number): State {
    const dt = Math.max(0, t - released);
    const phase = Math.min(t, released) * omega;
    return [
      Math.sign(v) * halfGap + v * ((1 - Math.cos(phase)) / omega + dt),
      0,
      v * Math.sin(phase),
      0,
    ];
  }
  function onArc(t: number): State {
    const [x, y, vx, vy] = arc.sample(Math.max(0, duration - t)).m;
    return [base + x, y, -vx, -vy];
  }
  const slideTime = (t: number) => Math.min(board.duration, Math.max(0, t - onCart));
  return {
    duration,
    released,
    onCart,
    bottom,
    energy,
    pressure,
    heat,
    threshold,
    M,
    base,
    edge,
    size,
    events: [
      { t: 0, label: '剪断细绳，弹簧释放' },
      { t: released, label: '弹簧恢复原长，A、B 与弹簧脱离' },
      { t: onCart, label: 'A 滑上小车' },
      { t: bottom, label: 'B 到达最低点，压力 ' + show(pressure) + ' N' },
      { t: duration, label: endLabel + '。B 恰好通过最高点' },
    ].sort((a, b) => a.t - b.t),
    notes: [
      '最高点支持力为零，B 的速率为 √(gR) = ' +
        show(top) +
        ' m/s。最低点速率 √(5gR) = ' +
        show(uB) +
        ' m/s，压力 6m_B g = ' +
        show(pressure) +
        ' N。',
      '弹开时水平动量守恒。A 的速率为 ' +
        show(uA) +
        ' m/s，两物块动能之和等于初始弹性势能 ' +
        show(energy) +
        ' J。',
      '弹簧脱离后，A 与小车的水平总动量守恒。B 上弧后，轨道对 B 的水平分力会改变三者的总水平动量。',
      '相对滑动距离 ' +
        show(Math.min(board.travel, L)) +
        ' m。M = ' +
        show(M) +
        ' kg 时，' +
        endLabel +
        '，生热 ' +
        show(heat) +
        ' J。',
      'M 以 kg 计，Q = min(' +
        show(energyA) +
        'M/(M+' +
        show(a) +
        '), ' +
        show(cap) +
        ') J。' +
        (mu === 0
          ? '光滑车面不生热。'
          : Number.isFinite(threshold)
            ? '临界车质量为 ' + show(threshold) + ' kg，超过该值会滑离。'
            : '车长足够，物块在车上共速。'),
    ],
    springEnergy: (t: number) => (t < released ? energy * Math.cos(omega * t) ** 2 : 0),
    readings(t: number) {
      const frictionHeat = board.heatAt(slideTime(t));
      if (t < bottom) return { frictionHeat };
      const [, y] = onArc(t);
      return {
        frictionHeat,
        trackNormal: Math.max(0, b * ((uB * uB - 2 * g * y) / r + g * (1 - y / r))),
      };
    },
    sample(t: number): Record<string, State> {
      const { m, M } = board.sample(slideTime(t));
      return {
        A: t < onCart ? launch(-dir * uA, t) : [edge + m[0] - start.m[0], 0, m[2], 0],
        M: [cartCenter + M[0] - start.M[0], 0, M[2], 0],
        B: t < bottom ? launch(dir * uB, t) : onArc(t),
      };
    },
  };
}

export function makeSpringCartArcScene(p: SpringCartArc): PhysicsSceneSpec {
  const motion = springCartArcTimeline(p);
  const { size, edge, base, M } = motion,
    range = p.massRange;
  const initial = motion.sample(0);
  const position = (id: string) => [initial[id][0], 0, 0];
  const railThickness = Math.min(0.05, p.radius * 0.11);
  return physicsSceneSchema.parse({
    title: '弹簧分离 · 滑上小车与半圆上行',
    summary: '压缩量与水平段长度未给。水平段随车质量调整，让两条路径同时演示至终点。',
    mechanism: { ...p, cartMass: M },
    gravity: p.gravity,
    dt: Math.max(0.002, Math.min(0.01, motion.duration / 220)),
    duration: Math.max(1, motion.duration),
    conservationNotes: motion.notes,
    bodies: [
      {
        id: 'A',
        kind: 'block',
        label: 'A',
        mass: p.massA,
        size: [size, size, size],
        position: position('A'),
        color: '#ff994b',
      },
      {
        id: 'B',
        kind: 'block',
        label: 'B',
        mass: p.massB,
        size: [size, size, size],
        position: position('B'),
        color: '#66d1ed',
      },
      {
        id: 'M',
        kind: 'plank',
        label: '小车 M',
        mass: M,
        length: p.length,
        thickness: 0.15,
        depth: Math.max(0.5, 2 * size),
        wheeled: true,
        topFriction: p.friction,
        position: position('M'),
        color: '#b88b52',
      },
      {
        id: 'rail',
        kind: 'block',
        label: '水平轨道',
        fixed: true,
        mass: 1,
        position: [(edge + base) / 2, -railThickness / 2, 0],
        size: [Math.abs(base - edge), railThickness, 2 * size],
        color: '#427a83',
      },
      {
        id: 'arc',
        kind: 'arc_track',
        label: '半圆轨道',
        radius: p.radius,
        movable: false,
        sweepDeg: 180,
        position: [base, 0, 0],
        facing: p.arcSide === 'right' ? 'left' : 'right',
      },
    ],
    parameters:
      range && range[0] !== range[1]
        ? [
            {
              id: 'cartMass',
              label: '小车质量 M',
              unit: 'kg',
              value: M,
              min: range[0],
              max: range[1],
              step: Math.min(0.05, (range[1] - range[0]) / 100),
              target: 'cart.mass',
            },
          ]
        : [],
  });
}
