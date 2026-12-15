import { beltTimeline } from './belt-motion';
import { check, elasticHit, eventMotion, showValue as val, type PointState } from './event-motion';
import { motionTimeline } from './motion-stages';
import { physicsSceneSchema, type PhysicsSceneSpec } from './scene-spec';
import type { ReturnBelt } from './transport-schema';

export function returnBeltTimeline(p: ReturnBelt) {
  const { massA: A, massB: B, length: L, gravity: g, beltSpeed: u, friction: mu } = p;
  check(A > B, 'B 反向回到传送带要求静止的 A 比 B 重，请核对两块的质量。');
  const path = eventMotion<PointState>();
  const radius = p.entry.kind === 'drop' ? p.entry.height : 0;
  const gap = p.gap ?? Math.min(0.22, 0.18 * L);
  const size = Math.min(0.16, L * 0.15, radius ? radius * 0.2 : Infinity);
  const ratio = (A - B) / (A + B);
  const hits: { t: number; before: number; after: number; springSpeed: number }[] = [];
  // The curve is smooth. Its unknown shape changes the travel time only.
  // Traverse the same tangent arc backwards on a climb and forwards on return.
  function curve(height: number, climb: boolean) {
    check(
      radius > 0 && height <= radius + 1e-8,
      '反弹高度超出给定曲面，请补充曲面上端的运动条件。',
    );
    const angle = (Math.acos(Math.max(0, 1 - height / radius)) * 180) / Math.PI - 90;
    const arc = motionTimeline({
      kind: 'motion_stages',
      mass: B,
      gravity: g,
      stages: [
        {
          kind: 'fixed_arc',
          radius,
          entryElevationDeg: angle,
          exitDirection: 'left',
          smooth: true,
          entrySpeed: 0,
          bottomSpeed: null,
          frictionWork: null,
        },
      ],
    });
    path.add(arc.duration, (t) => {
      const [x, y, vx, vy] = arc.sample(climb ? Math.max(0, arc.duration - t) : t).m;
      return [L + x, y, climb ? -vx : vx, climb ? -vy : vy];
    });
    path.mark(climb ? 'B 到达曲面折返点' : 'B 从曲面进入传送带');
  }
  function cross(speed: number, toLeft: boolean) {
    const belt = beltTimeline({
      kind: 'belt_motion',
      direction: toLeft ? 'left' : 'right',
      angleDeg: 0,
      gravity: g,
      mass: B,
      shape: 'block',
      entry: { kind: 'speed', speed },
      length: L,
      friction: mu,
      beltSpeed: toLeft ? u : -u,
      representative: false,
      landingDrop: null,
    });
    const start = path.duration;
    path.add(belt.duration, (t) => {
      const [x, y, vx, vy] = belt.sample(t).m;
      return [(toLeft ? L : 0) + x, y, vx, vy];
    });
    for (const event of belt.events) {
      if (event.t === 0 || event.t === belt.duration) continue;
      path.events.push({
        t: start + event.t,
        label: event.label.includes('降至零') ? 'B 在带面停下，随后向左折返' : event.label,
      });
    }
    return { speed: belt.exitSpeed, far: belt.sample(belt.exit).m[0] * (toLeft ? -1 : 1) > L / 2 };
  }
  function coast(speed: number, right: boolean) {
    path.add(gap / speed, (t) => [
      right ? -gap + speed * t : -speed * t,
      0,
      right ? speed : -speed,
      0,
    ]);
  }
  if (radius) curve(radius, false);
  let incoming = cross(
    p.entry.kind === 'drop' ? Math.sqrt(2 * g * radius) : p.entry.speed,
    true,
  ).speed;
  const first = incoming;
  // If k is absent, finish one half-cycle before B can return. An
  // on-belt reversal takes at least gap/v + v/(μg) before the return.
  // For a far-edge exit the outbound trip alone takes ≥ (gap + L)/v.
  const firstRebound = first * ratio;
  const halfPeriod = p.stiffness
    ? Math.PI * Math.sqrt(A / p.stiffness)
    : Math.min(0.4, 1.8 * Math.sqrt(gap / (mu * g)), (gap + L) / firstRebound);
  const omega = Math.PI / halfPeriod;
  const stiffness = A * omega * omega;
  const firstStop = firstRebound ** 2 / (2 * mu * g);
  for (let i = 1; i <= p.count; i++) {
    check(incoming > 0, 'B 未到达弹簧端，无法发生下一次碰撞。');
    coast(incoming, false);
    const t = path.duration;
    const last = hits.at(-1);
    if (last)
      check(
        t - last.t >= halfPeriod - 1e-8,
        'B 返回时 A 尚未回到平衡位置，请核对弹簧劲度系数或带端间距。',
      );
    const hit = elasticHit(B, A, -incoming);
    path.mark('第 ' + i + ' 次弹性碰撞，B 向右 ' + val(hit.outgoing) + ' m/s', true);
    hits.push({ t, before: incoming, after: hit.outgoing, springSpeed: hit.target });
    path.events.push({ t: t + halfPeriod, label: 'A 第 ' + i + ' 次回到平衡位置，锁定' });
    // At the last requested impact show B's outgoing velocity, without
    // simulating a potentially very long coast to a further collision.
    if (i === p.count && gap / hit.outgoing >= halfPeriod) {
      const span = halfPeriod;
      path.add(span, (h) => [-gap + hit.outgoing * h, 0, hit.outgoing, 0]);
      break;
    }
    coast(hit.outgoing, true);
    const back = cross(hit.outgoing, false);
    if (back.far) {
      if (back.speed > 1e-7) {
        const height = back.speed ** 2 / (2 * g);
        curve(height, true);
        curve(height, false);
      }
      incoming = cross(back.speed, true).speed;
    } else incoming = back.speed;
  }
  const springAt = (t: number) => {
    const hit = hits.findLast((h) => h.t <= t);
    if (!hit) return { dx: 0, v: 0, locked: false };
    const dt = t - hit.t;
    if (t >= hit.t + halfPeriod) {
      const next = hits.find((h) => h.t > t);
      return { dx: 0, v: 0, locked: !next || next.t - t > 1.1e-7 };
    }
    return {
      dx: (hit.springSpeed * Math.sin(omega * dt)) / omega,
      v: hit.springSpeed * Math.cos(omega * dt),
      locked: false,
    };
  };
  const last = hits.at(-1)!;
  const geometric = firstStop <= L + 1e-9 && firstRebound <= u + 1e-9;
  const notes = [
    'B 进入带面时速率 ' +
      val(p.entry.kind === 'drop' ? Math.sqrt(2 * g * radius) : p.entry.speed) +
      ' m/s。相对带面滑动时加速度大小 ' +
      val(mu * g) +
      ' m/s²，首次碰前速率 ' +
      val(first) +
      ' m/s。',
    '对心弹性碰撞后，B 反向，速率变为碰前的 (M−m)/(M+m) 倍。首次反弹速率 ' +
      val(firstRebound) +
      ' m/s。',
    '首次反弹的制动距离 ' +
      val(firstStop) +
      ' m，带长 ' +
      val(L) +
      ' m。' +
      (firstStop < L - 1e-9
        ? 'B 在传送带上折返，无法到达右侧曲面。'
        : firstStop > L + 1e-9
          ? 'B 能冲上右侧曲面。'
          : 'B 恰好在带端停下。'),
    'A 回到平衡位置时锁定，锁定装置吸收动能。下次碰撞前解除锁定，A 仍静止。',
    geometric
      ? 'B 每次折返都未超过带速，回到碰撞点的速率不变。第 n 次碰后速率为 ' +
        val(first) +
        ' × [(M−m)/(M+m)]ⁿ m/s。'
      : 'B 返回时须重新计算带面滑动、共速和曲面折返，不能直接沿用等比数列。',
    '第 ' +
      hits.length +
      ' 次碰撞，B 碰前 ' +
      val(last.before) +
      ' m/s，碰后 ' +
      val(last.after) +
      ' m/s。',
  ];
  return {
    duration: path.duration,
    events: path.events.filter((e) => e.t <= path.duration).sort((a, b) => a.t - b.t),
    notes,
    gap,
    size,
    radius,
    hits,
    firstStop,
    halfPeriod,
    stiffness,
    geometric,
    sample(t: number): Record<string, PointState> {
      const spring = springAt(t);
      return { B: path.at(t), A: [-gap - size + spring.dx, 0, spring.v, 0] };
    },
    springEnergy: (t: number) => (stiffness * springAt(t).dx ** 2) / 2,
    readings: (t: number) => ({ springLocked: springAt(t).locked }),
  };
}

export function makeReturnBeltScene(p: ReturnBelt): PhysicsSceneSpec {
  const m = returnBeltTimeline(p);
  const { radius: r, size, gap, stiffness } = m;
  const start = m.sample(0);
  const rest = Math.max(0.65, (Math.abs(m.hits[0].springSpeed) * m.halfPeriod) / Math.PI + 0.35);
  const anchor = -gap - size - rest;
  const block = (id: string, mass: number, color: string) => ({
    id,
    kind: 'block',
    label: id,
    mass,
    color,
    size: [size, size, size],
    position: [start[id][0], start[id][1], 0],
  });
  const assumptions = [
    r ? '光滑曲面用同高度的四分之一圆弧示意。' : '',
    p.gap == null ? '带端间距取 ' + val(gap) + ' m。' : '',
    p.stiffness == null ? '弹簧半周期取 ' + val(m.halfPeriod) + ' s。' : '',
  ].join('');
  return physicsSceneSchema.parse({
    title: '传送带折返 · 弹性碰撞与弹簧锁定',
    summary: assumptions,
    gravity: p.gravity,
    mechanism: p,
    dt: Math.max(0.002, Math.min(0.012, m.duration / 450)),
    duration: Math.max(1, m.duration),
    conservationNotes: m.notes,
    bodies: [
      block('A', p.massA, '#fd944e'),
      block('B', p.massB, '#66d8eb'),
      {
        id: 'anchor',
        kind: 'block',
        label: '固定端',
        fixed: true,
        mass: 1,
        size: [0.06, 0.4, 0.4],
        position: [anchor, 0.14, 0],
      },
      {
        id: 'rail',
        kind: 'block',
        label: '光滑台面',
        fixed: true,
        mass: 1,
        size: [-anchor, 0.08, 0.54],
        position: [anchor / 2, -0.04, 0],
        color: '#60969a',
      },
      {
        id: 'belt',
        kind: 'conveyor',
        label: '传送带',
        length: p.length,
        speed: -p.beltSpeed,
        friction: p.friction,
        position: [p.length / 2, 0, 0],
      },
      ...(r
        ? [
            {
              id: 'arc',
              kind: 'arc_track',
              label: '光滑曲面',
              movable: false,
              sweepDeg: 90,
              radius: r,
              position: [p.length, 0, 0],
              facing: 'left',
            },
          ]
        : []),
    ],
    connectors: [
      {
        kind: 'spring',
        id: 'spring',
        label: '弹簧',
        bodyA: 'anchor',
        bodyB: 'A',
        stiffness,
        restLength: rest,
      },
    ],
    parameters: [
      {
        id: 'count',
        label: '演示碰撞次数 n',
        value: p.count,
        min: 1,
        max: Math.max(p.count, 5),
        step: 1,
        target: 'belt.count',
      },
    ],
  });
}
