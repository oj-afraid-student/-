import { trackPoint } from './track-geometry';
import { ImpactInputError } from './impact-models';
import type { MotionStages } from './motion-stages-schema';
import { physicsSceneSchema, type SimulationEventLog } from './scene-spec';

type Motion = [number, number, number, number];
type Phase = { end: number; at: (t: number) => Motion };
const number = (x: number) => Number(x.toFixed(4));
const direction = (d: 'left' | 'right') => (d === 'right' ? 1 : -1);
function requireCondition(ok: boolean, error: string): asserts ok {
  if (!ok) throw new ImpactInputError(error);
}
function agree(a: number, b: number, message: string) {
  requireCondition(Math.abs(a - b) <= 0.001 * Math.max(1, Math.abs(a), Math.abs(b)), message);
}

export function motionTimeline(p: MotionStages) {
  const { gravity: g, mass: m, stages } = p;
  const flight = stages.find((s) => s.kind === 'horizontal_flight');
  const arc = stages.find((s) => s.kind === 'fixed_arc');
  const plank = stages.find((s) => s.kind === 'sliding_plank');
  const expected = [flight, arc, plank].filter(Boolean);
  requireCondition(
    stages.every((s, i) => expected[i] === s) && !(flight && plank && !arc),
    '请核对各阶段顺序和连接条件。平抛只能沿切线接入固定圆弧。',
  );
  const sign = direction(arc?.exitDirection ?? plank?.direction ?? 'right');
  const phases: Phase[] = [];
  const events: SimulationEventLog[] = [];
  const notes: string[] = [];
  const assumptions: string[] = [];
  let end = 0;
  function append(duration: number, label: string, at: Phase['at']) {
    requireCondition(
      Number.isFinite(duration) && duration > 0 && end + duration <= 20,
      '该过程超出当前 20 秒的演示范围。',
    );
    end += duration;
    phases.push({ end, at });
    events.push({ t: end, label });
  }
  const r = arc?.radius ?? 0;
  const q0 = arc ? Math.PI / 2 + (arc.entryElevationDeg * Math.PI) / 180 : 0;
  const [entryX, entryY] = trackPoint(r, q0, sign);
  let incoming =
    arc?.entrySpeed ??
    (arc?.criticalTop && arc.entryElevationDeg >= 89 ? Math.sqrt(g * r) : null);
  if (flight) {
    const vx = direction(flight.direction) * flight.speed;
    let dt: number;
    if (arc) {
      requireCondition(
        Math.abs(Math.cos(q0)) > 1e-6 && vx * sign * Math.cos(q0) > 0,
        '平抛的水平方向与圆弧入口切线不一致，请核对原图。',
      );
      const v = vx / (sign * Math.cos(q0));
      dt = (v * Math.sin(q0)) / g;
      if (incoming !== null) agree(incoming, v, '入轨速度与平抛切线条件不符。');
      incoming = v;
    } else {
      requireCondition(flight.drop !== null, '独立平抛需要给出落差。');
      dt = Math.sqrt((2 * flight.drop) / g);
    }
    const h = (g * dt ** 2) / 2;
    if (flight.drop !== null) agree(flight.drop, h, '平抛落差与入轨角不一致。');
    notes.push(`平抛落差 ${number(h)} m，历时 ${number(dt)} s。`);
    append(dt, arc ? '沿切线入轨' : '到达给定高度', (t) => [
      entryX + vx * (t - dt),
      entryY + h - (g * t ** 2) / 2,
      vx,
      -g * t,
    ]);
  }

  let exitSpeed = plank?.entrySpeed ?? null;
  const impact = plank?.impact ?? null;
  const sliderMass = impact ? impact.targetMass : m;
  if (plank?.finalCommonSpeed != null) {
    const fromMomentum = (plank.finalCommonSpeed * (sliderMass + plank.mass)) / sliderMass;
    const preImpact = impact
      ? (fromMomentum * (m + impact.targetMass)) / ((1 + impact.restitution) * m)
      : fromMomentum;
    if (exitSpeed !== null) agree(exitSpeed, preImpact, '上板速度与共速时的总动量不符。');
    exitSpeed = preImpact;
  }
  if (arc) {
    requireCondition(incoming !== null, '需要圆弧入口速度或与之相接的平抛条件。');
    const v0 = incoming;
    let work = arc.smooth ? 0 : arc.frictionWork;
    if (arc.smooth && arc.frictionWork !== null)
      agree(arc.frictionWork, 0, '光滑轨道上的摩擦功应为零。');
    if (arc.bottomSpeed !== null) {
      if (exitSpeed !== null)
        agree(exitSpeed, arc.bottomSpeed, '圆弧出口与下一阶段的入口速度不一致。');
      exitSpeed = arc.bottomSpeed;
    }
    // With a stated kinetic coefficient, N = m(v²/r + g cos q).
    // This is the closed-form solution of d(v²)/d(q0-q) + 2 μ v² = 2gr(sin q - μ cos q).
    const mu = arc.kineticFriction;
    const coulombSpeedSquared = (q: number, coefficient: number) => {
      const scale = (2 * g * r) / (1 + 4 * coefficient ** 2);
      const particular = (angle: number) =>
        scale * (3 * coefficient * Math.sin(angle) + (1 - 2 * coefficient ** 2) * Math.cos(angle));
      return particular(q) + (v0 ** 2 - particular(q0)) * Math.exp(-2 * coefficient * (q0 - q));
    };
    if (mu != null) {
      requireCondition(!arc.smooth || mu === 0, '请核对轨道是否光滑与动摩擦因数。');
      const v2 = coulombSpeedSquared(0, mu);
      requireCondition(v2 >= 0, '给定摩擦条件下物体不能到达最低点。');
      if (exitSpeed !== null) agree(exitSpeed, Math.sqrt(v2), '底端速度与给定摩擦因数不符。');
      exitSpeed = Math.sqrt(v2);
    }
    if (exitSpeed !== null) {
      const balance = 0.5 * m * (exitSpeed ** 2 - v0 ** 2) - m * g * entryY;
      if (work !== null) agree(work, balance, '速度与圆弧段的动能定理不符。');
      work = balance;
    }
    requireCondition(
      work !== null && work <= 1e-6,
      '粗糙轨道需要摩擦总功、底端速度或能反推底端速度的条件。',
    );
    const dragWork = Math.min(0, work);
    if (mu == null && dragWork < -1e-7)
      assumptions.push('圆弧段按等切向阻力演示，题目只确定摩擦总功');
    const speedAt = (q: number) => {
      const v2 =
        mu != null
          ? coulombSpeedSquared(q, mu)
          : v0 ** 2 +
            2 * g * (entryY - r * (1 - Math.cos(q))) +
            ((2 * dragWork) / m) * (1 - q / q0);
      requireCondition(
        v2 >= -1e-8 && v2 / r + g * Math.cos(q) >= -1e-7,
        '该组条件不能使物体全程贴着圆弧内侧到达底端。',
      );
      return Math.sqrt(Math.max(0, v2));
    };
    // Integrate dt = ds/v with exact endpoint speeds, also valid for release from rest.
    const steps = 360;
    const times = [0];
    let previous = speedAt(q0);
    for (let i = 1; i <= steps; i++) {
      const v = speedAt(q0 * (1 - i / steps));
      times.push(times[i - 1] + (2 * r * q0) / steps / (v + previous));
      previous = v;
    }
    exitSpeed = previous;
    notes.push(
      `入轨速度 ${number(v0)} m/s，最低点速度 ${number(exitSpeed)} m/s，轨道所受压力 ${number(m * (g + exitSpeed ** 2 / r))} N。圆弧摩擦功 ${number(dragWork)} J。`,
    );
    append(
      times[steps],
      plank ? (impact ? '到达最低点，与滑块 b 碰撞' : '到达最低点，滑上木板') : '到达圆弧最低点',
      (t) => {
      let lo = 0,
        hi = steps;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >>> 1;
        if (times[mid] <= t) lo = mid;
        else hi = mid;
      }
      const fraction = Math.max(0, Math.min(1, (t - times[lo]) / (times[hi] - times[lo])));
      const q = q0 * (1 - (lo + fraction) / steps);
      const v = speedAt(q);
      return [...trackPoint(r, q, sign), sign * v * Math.cos(q), -v * Math.sin(q)];
    });
  }

  let plankAt: ((t: number) => Motion) | undefined;
  let targetAt: ((t: number) => Motion) | undefined;
  let plankLength = 0;
  if (plank) {
    requireCondition(
      direction(plank.direction) === sign && exitSpeed !== null && exitSpeed > 0,
      '木板需放在出口的运动方向上，并给出上板速度或最终共速。',
    );
    const impactTime = end;
    const vImpactA = impact
      ? (exitSpeed * (m - impact.restitution * impact.targetMass)) / (m + impact.targetMass)
      : exitSpeed;
    const u = impact
      ? (exitSpeed * (1 + impact.restitution) * m) / (m + impact.targetMass)
      : exitSpeed;
    const common = (sliderMass * u) / (sliderMass + plank.mass);
    const mu = plank.kineticFriction ?? 0.3;
    if (plank.kineticFriction === null) assumptions.push('木板摩擦系数未给，演示取 μ = 0.3');
    const dt = (u - common) / (mu * g);
    const start = end;
    const boardAccel = (mu * g * sliderMass) / plank.mass;
    plankLength = Math.max(1.5, (u * dt) / 2 + 0.4);
    requireCondition(plankLength <= 80, '木板相对滑动距离超过显示范围。');
    plankAt = (t) => {
      const s = Math.min(dt, Math.max(0, t - start));
      return [
        sign * (plankLength / 2 + (boardAccel * s ** 2) / 2),
        -0.075,
        sign * boardAccel * s,
        0,
      ];
    };
    if (impact) {
      targetAt = (t) => {
        if (t <= impactTime) return [sign * 0.12, 0, 0, 0];
        const s = Math.min(dt, t - impactTime);
        return [
          sign * (0.12 + u * s - (mu * g * s ** 2) / 2),
          0,
          sign * (u - mu * g * s),
          0,
        ];
      };
      append(dt, '滑块 b 与木板达到共同速度', (t) => [
        sign * (vImpactA * t),
        0,
        sign * vImpactA,
        0,
      ]);
      notes.push(
        `底端碰撞后 v_a' = ${number(vImpactA)} m/s，v_b' = ${number(u)} m/s；木板段水平动量守恒，共同速度 ${number(common)} m/s。`,
      );
    } else {
      append(dt, '物块与木板达到共同速度', (t) => [
        sign * (u * t - (mu * g * t ** 2) / 2),
        0,
        sign * (u - mu * g * t),
        0,
      ]);
      notes.push(`木板段水平方向动量守恒，共同速度 ${number(common)} m/s。`);
    }
  }
  const sample = (t: number): Record<string, Motion> => {
    const i = phases.findIndex((s) => t <= s.end);
    const index = i < 0 ? phases.length - 1 : i;
    const state = phases[index].at(Math.min(t, end) - (phases[index - 1]?.end ?? 0));
    const out: Record<string, Motion> = { m: state };
    if (targetAt) out.b = targetAt(t);
    if (plankAt) out.M = plankAt(t);
    return out;
  };
  return { sample, duration: end, events, notes, assumptions, plankLength };
}

export function makeMotionScene(p: MotionStages) {
  const motion = motionTimeline(p);
  const initial = motion.sample(0);
  const arc = p.stages.find((s) => s.kind === 'fixed_arc');
  const plank = p.stages.find((s) => s.kind === 'sliding_plank');
  const size = Math.min(0.22, (arc?.radius ?? 1) * 0.14);
  const names = {
    horizontal_flight: '平抛',
    fixed_arc: arc && arc.entryElevationDeg >= 89 ? '固定半圆轨道' : '固定圆弧',
    sliding_plank: plank?.impact ? '底端碰撞 → 滑上木板' : '滑上木板',
  };
  return physicsSceneSchema.parse({
    title: p.stages.map((s) => names[s.kind]).join(' → '),
    mechanism: p,
    gravity: p.gravity,
    duration: Math.max(1, motion.duration),
    dt: Math.min(0.02, Math.max(0.002, motion.duration / 200)),
    summary: motion.assumptions.join('；'),
    ground: { y: -0.15 },
    bodies: [
      {
        ...(p.shape === 'ball'
          ? { kind: 'ball', radius: size / 2 }
          : { kind: 'block', size: [size, size, size] }),
        id: 'm',
        label: plank?.impact ? '滑块 a' : p.shape === 'ball' ? '小球' : '物块',
        mass: p.mass,
        position: [...initial.m.slice(0, 2), 0],
        color: '#ff995b',
      },
      ...(plank?.impact && initial.b
        ? [
            {
              ...(p.shape === 'ball'
                ? { kind: 'ball', radius: size / 2 }
                : { kind: 'block', size: [size, size, size] }),
              id: 'b',
              label: '滑块 b',
              mass: plank.impact.targetMass,
              position: [...initial.b.slice(0, 2), 0],
              color: '#38bdf8',
            },
          ]
        : []),
      ...(arc
        ? [
            {
              kind: 'arc_track',
              id: 'track',
              label: '固定圆弧',
              movable: false,
              radius: arc.radius,
              sweepDeg: 90 + arc.entryElevationDeg,
              facing: arc.exitDirection,
              position: [0, 0, 0],
            },
          ]
        : []),
      ...(plank
        ? [
            {
              kind: 'plank',
              id: 'M',
              label: '木板',
              mass: plank.mass,
              length: motion.plankLength,
              thickness: 0.15,
              depth: 0.5,
              wheeled: false,
              position: [...initial.M.slice(0, 2), 0],
              color: '#bd9356',
            },
          ]
        : []),
    ],
    conservationNotes: motion.notes,
  });
}
