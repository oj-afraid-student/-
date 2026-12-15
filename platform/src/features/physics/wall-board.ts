import { angularPath } from './angular-path';
import { check, elasticHit, eventMotion, showValue as val, type PointState } from './event-motion';
import type { WallBoard } from './transport-schema';
import { physicsSceneSchema, type PhysicsSceneSpec } from './scene-spec';

function pendulum(p: WallBoard) {
  if (p.entry.kind !== 'moving_pendulum') return null;
  const { massA: a, massC: c, length: L } = p.entry;
  const beta = a / (a + c),
    alpha = 1 - beta;
  // q is measured from the downward vertical towards the release side.
  // Eliminate the free pivot using conservation of horizontal momentum.
  const acceleration = (q: number, w: number) => {
    const cos = Math.cos(q);
    return (-Math.sin(q) * (p.gravity / L + beta * cos * w * w)) / (1 - beta * cos * cos);
  };
  const fall = angularPath(Math.PI / 2, 0, 0, acceleration);
  const incident = Math.sqrt(2 * p.gravity * L * alpha);
  const pivot = (incident * a) / c;
  const hit = elasticHit(a, p.massB, -incident);
  const drift = (a * hit.outgoing + c * pivot) / (a + c);
  const omega = (hit.outgoing - pivot) / L;
  check(
    0.5 * alpha * (omega * L) ** 2 <= p.gravity * L + 1e-8,
    '碰后细绳可能松弛，请核对摆长和各物体质量。',
  );
  function after(dt: number) {
    const swing = angularPath(0, omega, { duration: dt }, acceleration);
    return (t: number, offset: number, sign: number): Record<string, PointState> => {
      const elapsed = t - fall.duration;
      const [q, w] = elapsed < 0 ? fall.at(t) : swing.at(elapsed);
      const cm = offset + drift * Math.max(0, elapsed),
        speed = elapsed < 0 ? 0 : drift;
      const dx = L * Math.sin(q),
        vx = L * w * Math.cos(q);
      return {
        A: [sign * (cm + alpha * dx), L * (1 - Math.cos(q)), sign * (speed + alpha * vx), dx * w],
        C: [sign * (cm - beta * dx), L, sign * (speed - beta * vx), 0],
      };
    };
  }
  return { after, incident, pivot, shift: beta * L, speed: -hit.target, impact: fall.duration };
}

export function wallBoardTimeline(p: WallBoard) {
  const pend = pendulum(p);
  const { massB: b, boardMass: M, gravity: g, friction: mu } = p;
  const u = p.entry.kind === 'speed' ? p.entry.speed : pend!.speed;
  const sign = p.wallSide === 'left' ? 1 : -1;
  const a = mu * g,
    d = (a * b) / M;
  // Positive here means towards the wall. Before sticking, every rebound
  // returns Q to the same turning point. Its impacts occur at (2i-1)τ.
  // At rest u=2naτ and x=dτ²/2. For equal masses a common-speed
  // interval can precede the last reflection, so the limit is not unique.
  const coefficient = (d / 2) * (u / (2 * a)) ** 2;
  const gap = p.gap ?? coefficient / p.count ** 2;
  check(p.gap != null || b <= M, '物块比木板重，按完全弹性反射不能在有限次碰撞后同时静止。');
  const size = Math.min(0.31, Math.max(0.12, (0.08 * u * u) / (2 * a)));
  type Pair = { B: PointState; Q: PointState };
  const motion = eventMotion<Pair>();
  let xb = 0,
    xq = 0,
    vb = u,
    vq = 0,
    hits = 0;
  function advance(dt: number, ab: number, aq: number) {
    const x = xb,
      y = xq,
      v = vb,
      w = vq;
    motion.add(dt, (t) => ({
      B: [-sign * (x + v * t + (ab * t * t) / 2), 0, -sign * (v + ab * t), 0],
      Q: [-sign * (y + w * t + (aq * t * t) / 2), 0, -sign * (w + aq * t), 0],
    }));
    xb += v * dt + (ab * dt * dt) / 2;
    xq += w * dt + (aq * dt * dt) / 2;
    vb += ab * dt;
    vq += aq * dt;
  }
  if (pend) {
    vb = 0;
    advance(pend.impact, 0, 0);
    motion.mark('A 在最低点与 B 弹性碰撞，B 得到 ' + val(u) + ' m/s', true);
    vb = u;
  }
  // Race contact against velocity matching. A board moving away from P
  // first turns around under friction, then reaches P again.
  while (true) {
    check(hits < 128, '挡板碰撞次数过多，请核对间距或减少演示次数。');
    const sliding = vb - vq > 1e-9;
    const sync = sliding ? (vb - vq) / (a + d) : Infinity;
    const remaining = Math.max(0, gap - xq);
    const incoming = Math.sqrt(vq * vq + 2 * d * remaining);
    const wall = sliding
      ? vq < 0
        ? (incoming - vq) / d
        : (2 * remaining) / (incoming + vq)
      : vq > 1e-9
        ? remaining / vq
        : Infinity;
    if (!Number.isFinite(wall) && !sliding) break;
    if (wall <= sync + 1e-10) {
      advance(wall, sliding ? -a : 0, sliding ? d : 0);
      xq = gap;
      hits++;
      motion.mark('Q 第 ' + hits + ' 次撞 P，反向速率 ' + val(vq) + ' m/s', true);
      vq = -vq;
    } else {
      advance(sync, -a, d);
      const common = (b * vb + M * vq) / (b + M);
      vb = vq = Math.abs(common) < 1e-9 ? 0 : common;
      motion.mark(
        vb === 0
          ? 'B 与 Q 都静止'
          : vb < 0
            ? 'B 与 Q 共速，离开挡板'
            : 'B 与 Q 共速，继续向挡板运动',
      );
    }
  }
  check(p.gap != null || (hits === p.count && vb === 0), '无法满足给定碰撞次数后的静止条件。');
  const boardLength = Math.max(1, xb - xq + size * 2);
  const center = sign * (size / 2 - boardLength / 2);
  const swing = pend?.after(motion.duration - pend.impact);
  const notes = [
    ...(pend
      ? [
          '释放到最低点水平质心不动。滑块 C 移动 s = m_A L/(m_A + m_C) = ' +
            val(pend.shift) +
            ' m。',
          '碰前 A 的速率 ' +
            val(pend.incident) +
            ' m/s，C 的速率 ' +
            val(pend.pivot) +
            ' m/s。碰撞时间极短，细绳竖直，A 和 B 的水平动量守恒。',
        ]
      : []),
    'B 的初始滑动速率 u = ' +
      val(u) +
      ' m/s。滑动期间 B 的加速度大小为 ' +
      val(a) +
      ' m/s²，木板为 ' +
      val(d) +
      ' m/s²。',
    'Q 撞 P 时瞬时反向，B 速度连续。每次反射后重新比较下一次触壁和共速的时刻。',
    ...(p.gap == null
      ? [
          b < M
            ? '设首次触壁用时 τ，后续触壁间隔为 2τ。同时静止要求 u = 2nμgτ，所以 x = ' +
              val(coefficient) +
              '/n² m。'
            : '等质量时 x ≥ ' +
              val(coefficient) +
              '/n² m。若 n > 1，还需 x < ' +
              val(coefficient) +
              '/(n−1)² m。演示取下界。',
        ]
      : []),
    '当前 x = ' +
      val(gap) +
      ' m，Q 撞 P 共 ' +
      hits +
      ' 次。' +
      (vb === 0 ? '最终同时静止。' : '最终共速 ' + val(Math.abs(vb)) + ' m/s。'),
  ];
  return {
    duration: motion.duration,
    events: motion.events,
    notes,
    gap,
    hits,
    u,
    size,
    boardLength,
    center,
    pend,
    readings(t: number) {
      const { B, Q } = motion.at(t);
      return { frictionHeat: Math.max(0, mu * b * g * sign * (Q[0] - B[0])) };
    },
    sample(t: number): Record<string, PointState> {
      const { B, Q } = motion.at(t);
      Q[0] += center;
      return { B, Q, ...swing?.(t, size, sign) };
    },
  };
}

export function makeWallBoardScene(p: WallBoard): PhysicsSceneSpec {
  const m = wallBoardTimeline(p);
  const { size, center, boardLength: len } = m;
  const sign = p.wallSide === 'left' ? 1 : -1;
  const start = m.sample(0),
    end = m.sample(m.duration);
  const pos = (id: string) => [start[id][0], start[id][1], 0];
  const left = Math.min(start.C?.[0] ?? 0, end.C?.[0] ?? 0) - size * 2;
  const right = Math.max(start.C?.[0] ?? 0, end.C?.[0] ?? 0, start.A?.[0] ?? 0) + size * 2;
  const swing = p.entry.kind === 'moving_pendulum' ? p.entry : null;
  return physicsSceneSchema.parse({
    title: swing ? '可动悬点摆 · 碰撞与木板反弹' : '滑块与木板 · 多次撞挡板',
    summary:
      '木板足够长，图中按滑动距离留出余量。' +
      (p.gap == null ? '由选定的碰撞次数反推挡板距离。' : ''),
    mechanism: p,
    gravity: p.gravity,
    duration: Math.max(1, m.duration),
    dt: Math.max(0.002, Math.min(0.01, m.duration / 400)),
    conservationNotes: m.notes,
    bodies: [
      {
        kind: 'block',
        id: 'B',
        label: 'B',
        mass: p.massB,
        size: [size, size, size],
        position: pos('B'),
        color: '#ff9745',
      },
      {
        kind: 'plank',
        id: 'Q',
        label: '木板 Q',
        mass: p.boardMass,
        position: [center, 0, 0],
        length: len,
        thickness: 0.2,
        depth: 0.55,
        wheeled: false,
        topFriction: p.friction,
        color: '#b98951',
      },
      {
        kind: 'block',
        id: 'P',
        label: 'P',
        fixed: true,
        mass: 1,
        position: [center - sign * (len / 2 + m.gap + 0.05), 0.12, 0],
        size: [0.1, 0.64, 0.66],
        color: '#74a8ae',
      },
      ...(swing
        ? [
            {
              kind: 'ball',
              id: 'A',
              label: 'A',
              mass: swing.massA,
              radius: size / 2,
              position: pos('A'),
              color: '#7ae3d8',
            },
            {
              kind: 'block',
              id: 'C',
              label: 'C',
              mass: swing.massC,
              size: [size * 1.25, size * 0.82, size],
              position: pos('C'),
              color: '#ad99e4',
            },
            {
              kind: 'block',
              id: 'rod',
              label: '水平杆',
              mass: 1,
              fixed: true,
              size: [right - left, 0.065, 0.07],
              position: [(left + right) / 2, swing.length + size / 2, -0.07],
              color: '#619399',
            },
          ]
        : []),
    ],
    connectors: swing
      ? [
          {
            kind: 'rod',
            id: 'AC',
            label: '轻绳',
            bodyA: 'A',
            bodyB: 'C',
            length: swing.length,
            rigid: false,
          },
        ]
      : [],
    parameters:
      p.gap == null
        ? [
            {
              id: 'count',
              label: '木板撞挡板次数 n',
              value: p.count,
              min: 1,
              max: Math.max(10, p.count),
              step: 1,
              target: 'wall.count',
            },
          ]
        : [],
  });
}
