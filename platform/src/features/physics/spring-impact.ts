import { ImpactInputError } from './impact-models';
import { physicsSceneSchema, type SimulationEventLog } from './scene-spec';
import type { InclineSpringImpact, Bumper, VerticalSpringImpact } from './spring-impact-schema';

type Motion = [number, number, number, number];
const fmt = (v: number) => Number(v.toFixed(4));
const impactEvent = (t: number, label: string): SimulationEventLog => ({
  t,
  beforeT: t - Math.min(1e-7, t / 100),
  afterT: t,
  label,
});
function check(ok: boolean, message: string) {
  if (!ok) throw new ImpactInputError(message);
}

// Motion following a sticking impact at the supported body's loaded equilibrium.
function springCompression(
  supportedMass: number,
  incomingMass: number,
  gAlong: number,
  k: number,
  incoming: number,
) {
  const mass = supportedMass + incomingMass;
  const common = (incomingMass * incoming) / mass,
    w = Math.sqrt(k / mass);
  // s = -shift + amplitude cos(wt + phase) during compressive contact.
  const shift = (incomingMass * gAlong) / k;
  const amplitude = Math.hypot(shift, common / w),
    phase = Math.atan2(common / w, shift);
  const maxDown = shift + amplitude,
    minTime = (Math.PI - phase) / w;
  const highest = amplitude - shift;
  const coupled = (t: number) => ({
    s: -shift + amplitude * Math.cos(w * t + phase),
    v: -w * amplitude * Math.sin(w * t + phase),
  });
  return { w, phase, amplitude, shift, maxDown, minTime, highest, common, coupled };
}

// s is measured uphill from the equilibrium of A alone. Only the instantaneous
// collision conserves the pair's momentum; the spring and gravity then act on it.
export function inclineSpringTimeline(p: InclineSpringImpact) {
  const angle = (p.angleDeg * Math.PI) / 180,
    sin = Math.sin(angle),
    cos = Math.cos(angle);
  const gAlong = p.gravity * sin;
  check(p.compression !== null || p.stiffness !== null, '请给出静止压缩量或弹簧劲度系数。');
  const ell = p.compression ?? (p.massA * gAlong) / p.stiffness!;
  const k = (p.massA * gAlong) / ell;
  check(
    p.stiffness === null || Math.abs(p.stiffness - k) <= 0.002 * k,
    '静止时应满足 kℓ = m_A g sinθ，请核对量纲和已知条件。',
  );
  const d = p.release.from === 'natural_length' ? ell : p.release.distance;
  const incoming = Math.sqrt(p.initialDownSpeed ** 2 + 2 * gAlong * d);
  const hit = (2 * d) / (incoming + p.initialDownSpeed);
  const { w, phase, amplitude, shift, maxDown, minTime, highest, common, coupled } =
    springCompression(p.massA, p.massB, gAlong, k, incoming);
  // At equality the normal force merely touches zero. Separation requires
  // an interval of tensile force, impossible for unbonded blocks.
  const separates = p.contact === 'unbonded' && highest > ell + 1e-10 * Math.max(1, ell);
  const topTime = (2 * Math.PI - phase) / w;
  const end = separates
    ? (2 * Math.PI - Math.acos((ell + shift) / amplitude) - phase) / w
    : (2 * Math.PI) / w;
  const duration = hit + end;
  check(duration <= 20, '该组参数的首个振动周期超过 20 s 的演示范围。');
  const events: SimulationEventLog[] = [
    impactEvent(hit, 'B 碰到 A，瞬间共速'),
    { t: hit + minTime, label: '弹簧压缩到最短' },
  ];
  if (separates) events.push({ t: duration, label: '接触力降到零，两物块开始分离' });
  else events.push({ t: hit + topTime, label: '反向上行到最高点' });
  // Display length and finite block widths are offsets only. They leave the
  // textbook displacement, spring compression, velocities and impulses intact.
  const size = Math.min(0.34, Math.max(0.06, ell * 0.42));
  const initialLength = Math.max(0.3, maxDown + size * 1.5);
  const rampLength = initialLength + Math.max(d, highest) + size * 3;
  const sign = p.uphill === 'right' ? 1 : -1;
  const pos = (s: number, v: number, offset: number): Motion => [
    sign * ((initialLength + s + offset) * cos - (size / 2) * sin),
    (initialLength + s + offset) * sin + (size / 2) * cos,
    sign * v * cos,
    v * sin,
  ];
  const sample = (t: number): Record<string, Motion> => {
    if (t < hit)
      return {
        A: pos(0, 0, 0),
        B: pos(
          d - p.initialDownSpeed * t - (gAlong * t * t) / 2,
          -p.initialDownSpeed - gAlong * t,
          size,
        ),
      };
    const { s, v } = coupled(t - hit);
    return { A: pos(s, v, 0), B: pos(s, v, size) };
  };
  const springEnergy = (t: number) => 0.5 * k * (ell - (t < hit ? 0 : coupled(t - hit).s)) ** 2;
  const notes = [
    '沿斜面分析。A 原来静止，kℓ = m_A g sinθ。只有碰撞瞬间可忽略外力冲量。',
    `碰前 B 速率 ${fmt(incoming)} m/s，碰后共同速率 ${fmt(common)} m/s。相对碰撞点最大下移 ${fmt(maxDown / ell)}ℓ。`,
    separates
      ? '两块上行至弹簧原长时开始分离，演示截至首次分离。'
      : p.contact === 'bonded'
        ? '两物块粘连，共同振动。'
        : `共同上行的最高位置比碰撞点高 ${fmt(highest / ell)}ℓ；弹簧始终无需拉着 B，两块持续接触。`,
  ];
  const summary = p.representative
    ? `符号题演示取 m_A=${p.massA} kg，m_B=${p.massB} kg，θ=${p.angleDeg}°，ℓ=${fmt(ell)} m，g=${p.gravity} m/s²。`
    : '';
  return {
    sample,
    springEnergy,
    duration,
    events,
    notes,
    summary,
    size,
    initialLength,
    rampLength,
    k,
    ell,
    sign,
    sin,
    cos,
  };
}

// Relative motion of two free carts coupled only during spring compression.
// The centre of mass moves uniformly, and relative energy becomes spring energy.
export function bumperTimeline(p: Bumper) {
  const relative = p.velocityA - p.velocityB;
  check(relative > 0, 'A 在 B 左侧，初速度必须使两车接近。');
  const total = p.massA + p.massB,
    mu = (p.massA * p.massB) / total;
  const cm = (p.massA * p.velocityA + p.massB * p.velocityB) / total;
  const k = p.stiffness ?? 40,
    w = Math.sqrt(k / mu),
    duration = Math.PI / w;
  const amp = relative / w,
    rest = amp + 0.7;
  check(duration <= 20, '弹簧接触时间超过演示范围。');
  const sample = (t: number): Record<string, Motion> => {
    const dist = rest - amp * Math.sin(w * t),
      dv = relative * Math.cos(w * t);
    return {
      A: [cm * t - (p.massB / total) * dist, 0.16, cm + (p.massB / total) * dv, 0],
      B: [cm * t + (p.massA / total) * dist, 0.16, cm - (p.massA / total) * dv, 0],
    };
  };
  const maxEnergy = 0.5 * mu * relative ** 2;
  return {
    sample,
    springEnergy: (t: number) => maxEnergy * Math.sin(w * t) ** 2,
    duration,
    events: [
      { t: duration / 2, label: '两车共速，弹性势能最大' },
      { t: duration, label: '恢复原长，两车脱离接触' },
    ],
    notes: [`最大弹性势能 ${fmt(maxEnergy)} J，共速 ${fmt(cm)} m/s。两车水平总动量保持不变。`],
    summary:
      p.stiffness === null
        ? '题目未给劲度系数，接触时间按 k = 40 N/m 演示；最大弹性势能由相对初速度和质量确定。'
        : '',
    rest,
    k,
  };
}

export function makeSpringImpactScene(p: InclineSpringImpact | Bumper) {
  const inclined = p.kind === 'incline_spring_impact';
  const m = inclined ? inclineSpringTimeline(p) : bumperTimeline(p);
  const start = m.sample(0);
  const size = 'size' in m ? m.size : 0.32;
  const bodies: unknown[] = ['A', 'B'].map((id, i) => ({
    kind: 'block',
    id,
    label: id,
    mass: i ? p.massB : p.massA,
    size: [size, size, size],
    position: [start[id][0], start[id][1], 0],
    velocity: [start[id][2], start[id][3], 0],
    color: i ? '#40c5df' : '#eb9860',
  }));
  if (inclined && 'initialLength' in m) {
    bodies.push(
      {
        kind: 'incline',
        id: 'ramp',
        label: '光滑斜面',
        length: Math.max(1, m.rampLength),
        angleDeg: p.angleDeg,
        position: [0, 0, 0],
        facing: p.uphill === 'right' ? 'left' : 'right',
        friction: 0,
      },
      {
        kind: 'block',
        id: 'anchor',
        label: '固定端',
        fixed: true,
        mass: 1,
        size: [size / 3, size, size],
        position: [(-m.sign * m.sin * size) / 2, (m.cos * size) / 2, 0],
      },
    );
  }
  return physicsSceneSchema.parse({
    mechanism: p,
    title: inclined ? '斜面弹簧与两物块碰撞' : '两车与弹簧缓冲碰撞',
    summary: m.summary,
    gravity: inclined ? p.gravity : 10,
    duration: Math.max(1, m.duration),
    dt: Math.max(0.002, Math.min(0.02, m.duration / 250)),
    bodies,
    connectors: [
      {
        kind: 'spring',
        id: 'spring',
        label: '轻弹簧',
        bodyA: inclined ? 'anchor' : 'A',
        bodyB: inclined ? 'A' : 'B',
        stiffness: m.k,
        restLength: 'initialLength' in m ? m.initialLength + m.ell : m.rest,
      },
    ],
    conservationNotes: m.notes,
  });
}

// A mass drops onto a stationary spring-supported plate. Stop at the first
// turning point, with the spring still in compression throughout the shown motion.
export function verticalSpringTimeline(p: VerticalSpringImpact) {
  const { plateMass, fallingMass, gravity: g, dropHeight: h, travelToLowest: x } = p;
  const total = plateMass + fallingMass,
    incoming = Math.sqrt(2 * g * h),
    hit = incoming / g;
  const v = (fallingMass * incoming) / total;
  check(p.stiffness !== null || x !== null, '请给出弹簧劲度系数或碰后到最低点的下移距离。');
  // k*x²/2 = fallingMass*g*x + total*v²/2 after subtracting the preload.
  const k = p.stiffness ?? (2 * fallingMass * g * x! + total * v * v) / (x! * x!);
  const motion = springCompression(plateMass, fallingMass, g, k, incoming);
  check(
    x === null || Math.abs(x - motion.maxDown) <= 0.002 * x,
    '最低点下移量与给定劲度系数、质量和落高不一致。',
  );
  const duration = hit + motion.minTime;
  check(duration <= 20, '到达最低点所需的时间超过 20 秒。');
  const preload = (plateMass * g) / k;
  const side = Math.min(0.4, Math.max(0.08, Math.min(h, motion.maxDown) * 0.4));
  const thickness = side * 0.35;
  const plateY = motion.maxDown + side + thickness / 2;
  const sample = (t: number): Record<string, Motion> => {
    const before = t < hit;
    const { s, v } = before ? { s: 0, v: 0 } : motion.coupled(t - hit);
    const y = plateY + s;
    return {
      A: [0, y, 0, v],
      B: [
        0,
        y + (thickness + side) / 2 + (before ? h - (g * t * t) / 2 : 0),
        0,
        before ? -g * t : v,
      ],
    };
  };
  const springEnergy = (t: number) =>
    0.5 * k * (preload - (t < hit ? 0 : motion.coupled(t - hit).s)) ** 2;
  const events = [
    impactEvent(hit, '物块落到钢板，碰后共同下行'),
    { t: duration, label: '到达最低点 Q，速度为零' },
  ];
  const summary = p.representative
    ? `符号题演示取钢板质量 ${plateMass} kg、物块质量 ${fallingMass} kg、h = ${fmt(h)} m、下移量 x₀ = ${fmt(motion.maxDown)} m、g = ${g} m/s²。`
    : '';
  const notes = [
    `碰前物块速率 √(2gh)；短时碰撞后，由竖直动量守恒得到共同速率 ${fmt(v)} m/s（向下）。`,
    '取物块分析：钢板对它的向上冲量等于动量的向上变化量加上重力冲量的大小。物块对钢板的冲量方向向下。',
    `到达最低点时两者共下移 ${fmt(motion.maxDown)} m，弹性势能从碰前到最低点增加 ${fmt(springEnergy(duration) - springEnergy(0))} J。`,
    '从释放至最低点，重力势能减少量为 m物gh + (m物 + m板)gx₀。碰撞耗散的动能需从这部分能量中扣除，余下转化为弹性势能。',
  ];
  return {
    sample,
    springEnergy,
    events,
    duration,
    k,
    plateY,
    preload,
    side,
    thickness,
    summary,
    notes,
  };
}

export function makeVerticalSpringScene(p: VerticalSpringImpact) {
  const m = verticalSpringTimeline(p),
    { side, thickness, plateY } = m;
  return physicsSceneSchema.parse({
    mechanism: p,
    title: '自由落体撞上弹簧钢板',
    gravity: p.gravity,
    summary: m.summary,
    duration: Math.max(1, m.duration),
    dt: Math.max(0.002, Math.min(0.02, m.duration / 250)),
    bodies: [
      {
        kind: 'block',
        id: 'A',
        label: '钢板',
        mass: p.plateMass,
        size: [3 * side, thickness, 2 * side],
        position: [0, plateY, 0],
        color: '#62a9bb',
      },
      {
        kind: 'block',
        id: 'B',
        label: '物块',
        mass: p.fallingMass,
        size: [side, side, side],
        position: [0, m.sample(0).B[1], 0],
        color: '#de9258',
      },
      {
        kind: 'block',
        id: 'anchor',
        label: '固定端',
        fixed: true,
        mass: 1,
        size: [2 * side, thickness, 1.5 * side],
        position: [0, thickness / 2, 0],
      },
    ],
    connectors: [
      {
        kind: 'spring',
        id: 'spring',
        bodyA: 'anchor',
        bodyB: 'A',
        stiffness: m.k,
        restLength: plateY - thickness / 2 + m.preload,
      },
    ],
    conservationNotes: m.notes,
  });
}
