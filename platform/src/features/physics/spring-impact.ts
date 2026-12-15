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

// Relative motion of two free blocks coupled during spring compression,
// optionally followed by one block separating and sliding onto a wheeled cart.
export function bumperTimeline(p: Bumper) {
  const relative = p.velocityA - p.velocityB;
  check(relative > 0, 'A 在 B 左侧，初速度必须使两车接近。');
  const total = p.massA + p.massB,
    mu = (p.massA * p.massB) / total;
  const cm = (p.massA * p.velocityA + p.massB * p.velocityB) / total;
  const k = p.stiffness ?? 40,
    w = Math.sqrt(k / mu),
    tSpring = Math.PI / w;
  const amp = relative / w,
    rest = amp + 0.7;
  check(tSpring <= 20, '弹簧接触时间超过演示范围。');
  const maxEnergy = 0.5 * mu * relative ** 2;

  const xA1 = cm * tSpring - (p.massB / total) * rest;
  const xB1 = cm * tSpring + (p.massA / total) * rest;
  const vA1 = cm - (p.massB / total) * relative;
  const vB1 = cm + (p.massA / total) * relative;

  const cart = p.cart ?? null;
  if (!cart) {
    const sample = (t: number): Record<string, Motion> => {
      const dist = rest - amp * Math.sin(w * t),
        dv = relative * Math.cos(w * t);
      return {
        A: [cm * t - (p.massB / total) * dist, 0.16, cm + (p.massB / total) * dv, 0],
        B: [cm * t + (p.massA / total) * dist, 0.16, cm - (p.massA / total) * dv, 0],
      };
    };
    return {
      sample,
      springEnergy: (t: number) => maxEnergy * Math.sin(w * t) ** 2,
      duration: tSpring,
      events: [
        { t: tSpring / 2, label: '两物块共速，弹簧弹性势能最大' },
        { t: tSpring, label: '弹簧恢复原长，两物块分离' },
      ],
      notes: [`最大弹性势能 ${fmt(maxEnergy)} J，共速 ${fmt(cm)} m/s。两物块水平总动量保持不变。`],
      summary:
        p.stiffness === null
          ? '题目未给劲度系数，接触时间按 k = 40 N/m 演示；最大弹性势能由相对初速度和质量确定。'
          : '',
      rest,
      k,
    };
  }

  const sliderIsA = cart.side === 'left';
  const dir = sliderIsA ? -1 : 1;
  const mS = sliderIsA ? p.massA : p.massB;
  const xS1 = sliderIsA ? xA1 : xB1;
  const vS1 = sliderIsA ? vA1 : vB1;
  check(vS1 * dir > 1e-4, '弹簧分离后目标物块未朝小车方向运动，请核对初速度方向与小车位置。');

  const u = Math.abs(vS1);
  const gap = 0.55;
  const tGap = gap / u;
  const tEntry = tSpring + tGap;
  const xEdge = xS1 + dir * gap;
  const xCart0 = xEdge + dir * (cart.length / 2);

  const g = cart.gravity;
  const aS = cart.friction * g;
  const aC = (cart.friction * mS * g) / cart.mass;
  const aRel = aS + aC;
  const vCommon = (mS * u) / (mS + cart.mass);
  const sNeed = (u * u) / (2 * aRel);
  const staysOnCart = sNeed <= cart.length + 1e-6;
  const tSlide = staysOnCart
    ? u / aRel
    : (u - Math.sqrt(Math.max(0, u * u - 2 * aRel * cart.length))) / aRel;
  const tSlideEnd = tEntry + tSlide;
  const tCoast = 0.45;
  const duration = tSlideEnd + tCoast;
  check(duration <= 20, '弹簧分离与小车滑行总时长超过 20 秒。');

  const vSEnd = staysOnCart ? dir * vCommon : dir * (u - aS * tSlide);
  const vCEnd = staysOnCart ? dir * vCommon : dir * (aC * tSlide);
  const xSEnd = xEdge + dir * (u * tSlide - 0.5 * aS * tSlide * tSlide);
  const xCEnd = xCart0 + dir * (0.5 * aC * tSlide * tSlide);
  const heat = cart.friction * mS * g * Math.min(sNeed, cart.length);

  const sliderAt = (t: number): Motion => {
    if (t <= tSpring) {
      const dist = rest - amp * Math.sin(w * t),
        dv = relative * Math.cos(w * t);
      return sliderIsA
        ? [cm * t - (p.massB / total) * dist, 0.16, cm + (p.massB / total) * dv, 0]
        : [cm * t + (p.massA / total) * dist, 0.16, cm - (p.massA / total) * dv, 0];
    }
    if (t <= tEntry) {
      const dt = t - tSpring;
      return [xS1 + vS1 * dt, 0.16, vS1, 0];
    }
    if (t <= tSlideEnd) {
      const dt = t - tEntry;
      return [xEdge + dir * (u * dt - 0.5 * aS * dt * dt), 0.16, dir * (u - aS * dt), 0];
    }
    const dt = t - tSlideEnd;
    return [xSEnd + vSEnd * dt, 0.16, vSEnd, 0];
  };

  const otherAt = (t: number): Motion => {
    if (t <= tSpring) {
      const dist = rest - amp * Math.sin(w * t),
        dv = relative * Math.cos(w * t);
      return sliderIsA
        ? [cm * t + (p.massA / total) * dist, 0.16, cm - (p.massA / total) * dv, 0]
        : [cm * t - (p.massB / total) * dist, 0.16, cm + (p.massB / total) * dv, 0];
    }
    const dt = t - tSpring;
    const xO1 = sliderIsA ? xB1 : xA1;
    const vO1 = sliderIsA ? vB1 : vA1;
    return [xO1 + vO1 * dt, 0.16, vO1, 0];
  };

  const cartAt = (t: number): Motion => {
    if (t <= tEntry) return [xCart0, -0.12, 0, 0];
    if (t <= tSlideEnd) {
      const dt = t - tEntry;
      return [xCart0 + dir * (0.5 * aC * dt * dt), -0.12, dir * aC * dt, 0];
    }
    const dt = t - tSlideEnd;
    return [xCEnd + vCEnd * dt, -0.12, vCEnd, 0];
  };

  const sample = (t: number): Record<string, Motion> => ({
    A: sliderIsA ? sliderAt(t) : otherAt(t),
    B: sliderIsA ? otherAt(t) : sliderAt(t),
    C: cartAt(t),
  });

  const sliderName = sliderIsA ? 'A' : 'B';
  return {
    sample,
    springEnergy: (t: number) => (t <= tSpring ? maxEnergy * Math.sin(w * t) ** 2 : 0),
    duration,
    events: [
      { t: tSpring / 2, label: 'A、B 共速，弹簧弹性势能最大' },
      { t: tSpring, label: `弹簧恢复原长，${sliderName} 与弹簧分离` },
      { t: tEntry, label: `${sliderName} 滑上小车` },
      {
        t: tSlideEnd,
        label: staysOnCart
          ? `${sliderName} 与小车达到共同速度 ${fmt(Math.abs(vCommon))} m/s`
          : `${sliderName} 从小车另一端滑离`,
      },
    ],
    notes: [
      `弹簧压缩阶段最大弹性势能 ${fmt(maxEnergy)} J，A、B 共速 ${fmt(cm)} m/s；分离后 v_A = ${fmt(vA1)} m/s，v_B = ${fmt(vB1)} m/s。`,
      staysOnCart
        ? `${sliderName} 上小车后系统水平动量守恒，共速 ${fmt(vCommon)} m/s（方向${dir < 0 ? '向左' : '向右'}），相对滑行 ${fmt(sNeed)} m，摩擦生热 ${fmt(heat)} J。`
        : `${sliderName} 相对小车滑行 ${fmt(cart.length)} m 后滑离，小车末速 ${fmt(Math.abs(vCEnd))} m/s，摩擦生热 ${fmt(heat)} J。`,
    ],
    summary:
      p.stiffness === null
        ? '弹簧劲度系数未给，按 k = 40 N/m 演示压缩过程；小车上表面与轨道等高。'
        : '',
    rest,
    k,
    xCart0,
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
    label: `物块 ${id}`,
    mass: i ? p.massB : p.massA,
    size: [size, size, size],
    position: [start[id][0], start[id][1], 0],
    velocity: [start[id][2], start[id][3], 0],
    color: i ? '#40c5df' : '#eb9860',
  }));
  if (!inclined && p.cart && start.C) {
    bodies.push({
      kind: 'plank',
      id: 'C',
      label: '小车',
      mass: p.cart.mass,
      length: Math.max(0.5, p.cart.length),
      thickness: 0.24,
      depth: 0.9,
      wheeled: true,
      groundFriction: 0,
      topFriction: p.cart.friction,
      position: [start.C[0], start.C[1], 0],
      velocity: [0, 0, 0],
      color: '#475569',
    });
  }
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
    title: inclined
      ? '斜面弹簧与两物块碰撞'
      : p.cart
        ? '弹簧相互作用 → 物块滑上小车'
        : '两车与弹簧缓冲碰撞',
    summary: m.summary,
    gravity: inclined ? p.gravity : (p.cart?.gravity ?? 10),
    ground: !inclined && p.cart ? { y: -0.24 } : undefined,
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
