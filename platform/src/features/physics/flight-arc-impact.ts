import { angularPath } from './angular-path';
import { type PointState, showValue as fmt } from './event-motion';
import { physicsSceneSchema, type SimulationEventLog, type PhysicsSceneSpec } from './scene-spec';
import type { FlightArcImpact } from './transport-schema';

// Local positive x points towards B's take-off edge. θ is measured from
// the downward radius. The tangent at D makes the same angle with horizontal.
export function flightArcImpactTimeline(p: FlightArcImpact) {
  const { gravity: g, height: h, distance: x, radius: r, massB: m } = p;
  const sign = p.direction === 'right' ? 1 : -1;
  const theta = (p.angleDeg * Math.PI) / 180,
    cos = Math.cos(theta),
    sin = Math.sin(theta);
  const airA = Math.sqrt((2 * h) / g),
    a = x / airA;
  // N(C)=0, then conserve mechanical energy from D to C.
  const speedD = Math.sqrt(g * r * (3 + 2 * cos));
  const b = speedD * cos,
    airB = (speedD * sin) / g;
  const pressure = m * (speedD ** 2 / r + g * cos);
  // Elastic relative velocity and horizontal momentum fix both unknowns.
  const initial = a + b,
    massA = (m * b) / (initial + a);
  const arc = angularPath(
    -theta,
    speedD / r,
    Math.PI,
    (q) => (-g * Math.sin(q)) / r,
    Math.min(0.002, (0.012 * r) / speedD),
  );
  const timeB = airB + arc.duration;
  // Neither platform dimension is given. Choose free coasting lengths so
  // A lands just as B reaches C. Neither branch needs fictitious motion after it ends.
  const size = 0.095 * Math.min(r, h);
  const padding = (0.35 * Math.min(r, h)) / Math.max(a, b);
  const after = Math.max(airA, timeB) + padding;
  const left = -size - a * (after - airA),
    right = size + b * (after - timeB);
  const hit = (0.72 * (-size - left)) / initial;
  const finish = hit + after;
  const offA = finish - airA,
    offB = finish - timeB,
    entry = offB + airB;
  const dx = right + b * airB,
    dy = h - (g * airB ** 2) / 2;
  const cx = dx + r * sin,
    cy = dy + r * cos;
  let lo = 0,
    hi = arc.duration;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2;
    if (arc.at(mid)[0] < 0) lo = mid;
    else hi = mid;
  }
  const bottom = entry + hi;
  const duration = Math.min(20, finish);
  const atArc = (t: number) => arc.at(Math.max(0, t - entry))[0];
  const events: SimulationEventLog[] = [
    {
      t: hit,
      beforeT: hit - Math.min(1e-7, hit / 2),
      afterT: hit,
      label: '弹性碰撞，A 反向，B 以 ' + fmt(b) + ' m/s 前进',
    },
    { t: offA, label: 'A 离开平台，平抛速率 ' + fmt(a) + ' m/s' },
    { t: offB, label: 'B 离开平台，开始平抛' },
    { t: entry, label: 'B 沿切线进入 D 点，压力 ' + fmt(pressure) + ' N' },
    { t: bottom, label: 'B 经过最低点，压力 ' + fmt(6 * m * g) + ' N' },
    { t: finish, label: 'A 落地，B 恰好通过最高点 C，压力为零' },
  ];
  if (finish > duration) events.push({ t: duration, label: '演示至 20 秒' });
  const state = (x: number, y: number, vx: number, vy: number): PointState => [
    sign * x,
    y,
    sign * vx,
    vy,
  ];
  function sample(t: number) {
    if (t < hit)
      return { A: state(-size + initial * (t - hit), h, initial, 0), B: state(size, h, 0, 0) };
    const ta = Math.max(0, t - offA);
    const A = state(-size - a * (t - hit), h - (g * ta ** 2) / 2, -a, -g * ta);
    if (t < entry) {
      const tb = Math.max(0, t - offB);
      return { A, B: state(size + b * (t - hit), h - (g * tb ** 2) / 2, b, -g * tb) };
    }
    const q = atArc(t);
    const v = Math.sqrt(g * r * (3 + 2 * Math.cos(q)));
    return {
      A,
      B: state(cx + r * Math.sin(q), cy - r * Math.cos(q), v * Math.cos(q), v * Math.sin(q)),
    };
  }
  return {
    duration,
    hit,
    offA,
    offB,
    entry,
    bottom,
    finish,
    initial,
    massA,
    a,
    b,
    speedD,
    pressure,
    size,
    centerX: sign * cx,
    centerY: cy,
    width: right - left,
    platformX: (sign * (right + left)) / 2,
    sample,
    readings: (t: number) =>
      t < entry ? {} : { trackNormal: 3 * m * g * (1 + Math.cos(atArc(t))) },
    events: events.filter((e) => e.t <= duration).sort((a, b) => a.t - b.t),
  };
}

export function makeFlightArcImpactScene(p: FlightArcImpact): PhysicsSceneSpec {
  const motion = flightArcImpactTimeline(p);
  const { size, pressure, speedD, massA, initial, a, b } = motion;
  const start = motion.sample(0);
  const parameters = [
    ['height', '平台高度 h', 'm', 0.1, 3, 0.05],
    ['distance', '落点水平距离 x', 'm', 0.05, 2, 0.05],
    ['radius', '轨道半径 R', 'm', 0.1, 2, 0.05],
    ['angleDeg', '入弧角 θ', '°', 5, 85, 1],
    ['massB', 'B 的质量', 'kg', 0.2, 8, 0.1],
    ['gravity', '重力加速度 g', 'm/s²', 1, 20, 0.1],
  ] as const;
  const position = (id: 'A' | 'B') => [start[id][0], p.height, 0];
  const summary =
    '平台宽度与碰撞位置按示意选取，使 A 落地和 B 过顶同帧。两球离台后的时长分别计算。';
  return physicsSceneSchema.parse({
    mechanism: p,
    gravity: p.gravity,
    duration: Math.max(1, motion.duration),
    dt: 0.004,
    title: '两球弹性碰撞 · 平抛与竖直圆弧',
    summary,
    ...(motion.finish > motion.duration
      ? { partial: true, preview: '部分演示 · 仅显示前 20 秒。' }
      : p.assumptions.length
        ? { preview: '示意演示 · ' + p.assumptions.join('，') + '。' + summary }
        : {}),
    bodies: [
      {
        kind: 'ball',
        id: 'A',
        label: 'A',
        radius: size,
        position: position('A'),
        mass: massA,
        color: '#ffb14a',
      },
      {
        kind: 'ball',
        id: 'B',
        label: 'B',
        radius: size,
        position: position('B'),
        mass: p.massB,
        color: '#35d8b5',
      },
      {
        kind: 'block',
        id: 'platform',
        fixed: true,
        label: '平台',
        mass: 1,
        size: [motion.width, 1.4 * size, 2.2 * size],
        position: [motion.platformX, p.height - 0.7 * size, 0],
        color: '#508ba0',
      },
      {
        kind: 'arc_track',
        id: 'arc',
        label: '轨道',
        movable: false,
        radius: p.radius,
        position: [motion.centerX, motion.centerY - p.radius, 0],
        sweepDeg: 180,
        facing: p.direction === 'right' ? 'left' : 'right',
      },
    ],
    parameters: parameters.map(([id, label, unit, min, max, step]) => ({
      id,
      label,
      unit,
      value: p[id],
      min: Math.min(min, p[id]),
      max: Math.max(max, p[id]),
      step,
      target: 'flight.' + id,
    })),
    conservationNotes: [
      'A 平抛时间 √(2h/g)，碰后速度大小 ' +
        fmt(a) +
        ' m/s，向' +
        (p.direction === 'right' ? '左' : '右') +
        '。',
      'B 恰好过顶，C 点支持力为零。由机械能守恒，D 点速率 √[gR(3 + 2 cos θ)] = ' +
        fmt(speedD) +
        ' m/s。',
      'D 点压力 m₂(v_D²/R + g cos θ) = ' +
        fmt(pressure) +
        ' N。由切线方向，B 碰后速率 v_D cos θ = ' +
        fmt(b) +
        ' m/s。',
      '碰撞瞬间动量与动能守恒，A 碰前速率 ' +
        fmt(initial) +
        ' m/s，质量 ' +
        fmt(massA) +
        ' kg。入弧后轨道有水平作用力。',
    ],
  });
}
