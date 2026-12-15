import { elasticHit, showValue as fmt, type PointState } from './event-motion';
import { movingArc } from './moving-arc';
import { physicsSceneSchema, type PhysicsSceneSpec, type SimulationEventLog } from './scene-spec';
import type { ArcTransfer } from './transport-schema';

const compressionFor = (radius: number) => 0.48 * radius;
export function transferSpring(radius: number, sign: number, startX: number, size: number) {
  const compression = compressionFor(radius);
  const tipX = startX + sign * (compression - size);
  return { tipX, wallX: tipX - sign * 1.15 * radius };
}

export function arcTransferTimeline(p: ArcTransfer) {
  const { massA: a, massB: b, arcMass: M, radius: R, gravity: g, entry } = p;
  const sign = p.direction === 'right' ? 1 : -1;
  const movingMass = a ?? b;
  // Invert the energy in the horizontal centre-of-mass frame first, then
  // invert the impulse. Neither a spring constant nor an approach length is needed.
  const factor = a ? (2 * a) / (a + b) : 1;
  const initial =
    entry.kind === 'energy'
      ? Math.sqrt((2 * entry.energy) / movingMass)
      : entry.kind === 'speed'
        ? entry.speed
        : Math.sqrt(2 * g * (entry.kind === 'top' ? R : entry.height) * (1 + b / M)) / factor;
  const { outgoing, target: v } = a ? elasticHit(a, b, initial) : { outgoing: 0, target: initial };
  const energy = (movingMass * initial ** 2) / 2;
  const arc = movingArc(b, M, R, g, v);
  const drift = arc.beta * v;
  const arcTime = (arc.flight ? 1 : 2) * arc.duration;
  const size = 0.085 * R;
  // Distances not given by the exercise only set the clock. Leave room for
  // the specified passage before any possible second impact with A or the spring.
  const run = a
    ? Math.max(0.85 * R, (Math.max(0, outgoing - drift) * arcTime + 2 * size) / (1 - outgoing / v))
    : 0.85 * R;
  const lead = a ? Math.max(0.95 * R, -outgoing * (run / v + arcTime) + 2 * size) : 0;
  const compression = compressionFor(R);
  const omega = initial / compression;
  const release = p.spring ? Math.PI / (2 * omega) : 0;
  const hit = release + lead / initial;
  const enter = hit + run / v,
    peak = enter + arc.duration,
    end = enter + arcTime;
  const duration = Math.min(20, end);
  const launchX = a ? -size - lead : size;
  const base = size + run;
  const state = (x: number, y = 0, vx = 0, vy = 0): PointState => [sign * x, y, sign * vx, vy];
  function launch(t: number): PointState {
    if (t < release)
      return state(launchX - compression * Math.cos(omega * t), 0, initial * Math.sin(omega * t));
    return state(launchX + initial * (t - release), 0, initial);
  }
  function contact(t: number) {
    return t <= peak ? arc.at(t - enter, true) : arc.at(t - peak, false);
  }
  function sample(t: number): Record<string, PointState> {
    const poses: Record<string, PointState> = { C: state(base) };
    if (a) poses.A = t < hit ? launch(t) : state(-size + outgoing * (t - hit), 0, outgoing);
    if (t < hit) poses.B = a ? state(size) : launch(t);
    else if (t < enter) poses.B = state(size + v * (t - hit), 0, v);
    else {
      const q = contact(t);
      const foot = base + drift * (t - enter) - arc.beta * q.x;
      const guideSpeed = drift - arc.beta * q.vx;
      poses.C = state(foot, 0, guideSpeed);
      poses.B = state(foot + q.x, q.y, guideSpeed + q.vx, q.vy);
    }
    return poses;
  }
  const endVelocity = sample(end).B;
  const exitSpeed = Math.hypot(endVelocity[2], endVelocity[3]);
  const pressure = b * (g + (v * v) / R);
  const events: SimulationEventLog[] = [];
  if (p.spring)
    events.push({ t: release, label: '弹簧恢复原长，' + (a ? 'A' : 'B') + ' 脱离弹簧' });
  if (a)
    events.push({
      t: hit,
      beforeT: hit - Math.min(1e-7, (hit - release) / 2),
      afterT: hit,
      label: 'A 与 B 弹性碰撞，B 获得 ' + fmt(v) + ' m/s',
    });
  events.push({ t: enter, label: 'B 第一次到达圆弧底端，压力 ' + fmt(pressure) + ' N' });
  if (!arc.flight)
    events.push({
      t: peak,
      label:
        (arc.rise === R ? 'B 恰好到达弧顶' : 'B 在弧内折返') + '，与 C 共速 ' + fmt(drift) + ' m/s',
    });
  events.push({
    t: end,
    label:
      (arc.flight ? 'B 从弧顶飞出' : 'B 返回底端，与 C 第一次分离') +
      '，速率 ' +
      fmt(exitSpeed) +
      ' m/s',
  });
  if (end > duration) events.push({ t: duration, label: '演示至 20 秒' });
  return {
    events: events.filter((e) => e.t <= duration),
    sample,
    duration,
    end,
    enter,
    hit,
    peak,
    release,
    energy,
    initial,
    pressure,
    exitSpeed,
    drift,
    v,
    size,
    rise: arc.rise,
    flight: arc.flight,
    springEnergy: p.spring
      ? (t: number) => (t >= release ? 0 : energy * Math.cos(omega * t) ** 2)
      : undefined,
    readings: (t: number) => (t < enter ? {} : { trackNormal: contact(t).normal }),
  };
}

export function makeArcTransferScene(p: ArcTransfer): PhysicsSceneSpec {
  const m = arcTransferTimeline(p);
  const start = m.sample(0);
  const { radius: R, gravity: g, massA, massB, arcMass, entry } = p;
  const pos = (id: string) => [start[id][0], 0, 0];
  const ball = (id: string, mass: number, color: string) => ({
    kind: 'ball',
    id,
    label: id,
    mass,
    radius: m.size,
    color,
    position: pos(id),
  });
  const param = (id: string, label: string, value: number, unit: string, max: number) => ({
    id,
    label,
    value,
    unit,
    min: id === 'gravity' ? 1 : Math.min(value, Math.max(0.01, Math.min(value / 2, 0.2))),
    max: Math.max(max, value),
    step: value < 0.2 ? 0.005 : 0.05,
    target: 'transfer.' + id,
  });
  const notes = [
    (entry.kind === 'top' || entry.kind === 'rise' ? '由最高处相对静止反推，' : '') +
      'B 在圆弧底端的初速度大小为 ' +
      fmt(m.v) +
      ' m/s。B 与 C 水平动量守恒。',
    ...(massA ? ['A 与静止的 B 弹性正碰，碰前 A 的速率为 ' + fmt(m.initial) + ' m/s。'] : []),
    ...(p.spring
      ? [
          '释放前弹性势能等于' +
            (massA ? 'A 碰前' : 'B 脱离弹簧时') +
            '的动能，为 ' +
            fmt(m.energy) +
            ' J。',
        ]
      : []),
    'B 初入圆弧时，压力 N = m_B(g + v_B²/R) = ' + fmt(m.pressure) + ' N。',
    ...(!m.flight
      ? ['相对静止时 B 与 C 对地速度相同，大小为 ' + fmt(m.drift) + ' m/s。随后 B 沿弧面返回。']
      : []),
    '第一次分离时 B 的对地速率为 ' + fmt(m.exitSpeed) + ' m/s。',
  ];
  return physicsSceneSchema.parse({
    mechanism: p,
    gravity: g,
    dt: 0.004,
    duration: Math.max(1, m.duration),
    title: [p.spring ? '弹簧释放' : '', massA ? '弹性碰撞' : '', '可动圆弧']
      .filter(Boolean)
      .join(' · '),
    summary:
      '圆弧体 C 可水平移动。' +
      (p.spring ? '弹簧压缩量与' : '') +
      '水平间距按示意选取，演示至 B 与 C 第一次分离。',
    ...(m.duration < m.end
      ? { partial: true, preview: '仅显示前 20 秒。' }
      : p.assumptions.length
        ? { preview: '示意演示 · ' + p.assumptions.join('，') }
        : {}),
    bodies: [
      ...(massA ? [ball('A', massA, '#5ac3ff')] : []),
      ball('B', massB, '#ff9960'),
      {
        id: 'C',
        kind: 'arc_track',
        label: 'C',
        radius: R,
        position: pos('C'),
        facing: p.direction === 'right' ? 'left' : 'right',
        mass: arcMass,
        movable: true,
      },
    ],
    parameters: [
      ...(massA ? [param('massA', 'A 的质量', massA, 'kg', 8)] : []),
      param('massB', 'B 的质量', massB, 'kg', 6),
      param('arcMass', 'C 的质量', arcMass, 'kg', 10),
      param('radius', '圆弧半径', R, 'm', 3),
      param('gravity', '重力加速度', g, 'm/s²', 20),
      ...(entry.kind === 'speed' ? [param('speed', '入射速率', entry.speed, 'm/s', 12)] : []),
      ...(entry.kind === 'energy' ? [param('energy', '弹性势能', entry.energy, 'J', 40)] : []),
      ...(entry.kind === 'rise' ? [param('height', '最大上升高度', entry.height, 'm', 3)] : []),
    ],
    conservationNotes: notes,
  });
}
