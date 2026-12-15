import { showValue as fmt, type PointState } from './event-motion';
import type { TwoBlocksPlank } from './transport-schema';
import { physicsSceneSchema, type PhysicsSceneSpec, type SimulationEventLog } from './scene-spec';

interface SampleRow {
  t: number;
  xA: number;
  vA: number;
  xB: number;
  vB: number;
  xC: number;
  vC: number;
  heat: number;
}

/**
 * Exact coupled friction solver for two blocks A and B sliding on a free plank/board C
 * (optionally with an L-shaped / U-shaped end baffle) on a smooth horizontal plane.
 * Handles static-friction locking cleanly (e.g. A reaches common speed with C first,
 * then A+C accelerate together while B decelerates until all three reach common speed).
 */
export function twoBlocksPlankTimeline(p: TwoBlocksPlank) {
  const {
    massA: mA,
    massB: mB,
    boardMass: mC,
    frictionA: muA,
    frictionB: muB,
    gravity: g,
  } = p;

  const dt = 0.002;
  const maxTime = 12;
  const maxSteps = Math.ceil(maxTime / dt);

  let xA = 0;
  let vA = p.velocityA;
  let xB = 0; // we will set exact initial offset after measuring relative displacements
  let vB = p.velocityB;
  let xC = 0;
  let vC = p.boardVelocity;
  let heat = 0;
  let lockA = false;
  let lockB = false;
  let minVA = Math.abs(vA);
  let minVB = Math.abs(vB);
  let firstSyncTime: number | null = null;
  let allSyncTime: number | null = null;

  const rows: SampleRow[] = [{ t: 0, xA, vA, xB, vB, xC, vC, heat: 0 }];
  const events: SimulationEventLog[] = [];

  for (let step = 1; step <= maxSteps; step++) {
    const t = step * dt;
    const fMaxA = muA * mA * g;
    const fMaxB = muB * mB * g;

    // Check if locked blocks stay locked or break static friction
    if (lockA && lockB) {
      // All three move together at common velocity
      xA += vA * dt;
      xB += vB * dt;
      xC += vC * dt;
      if (allSyncTime === null) {
        allSyncTime = t;
        events.push({
          t: Number(t.toFixed(4)),
          label: `A、B、C 三者达到共同速度 ${fmt(vC)} m/s`,
        });
      }
      if (step % 5 === 0) rows.push({ t, xA, vA, xB, vB, xC, vC, heat });
      if (t >= allSyncTime + 0.45) break;
      continue;
    }

    let aA = 0;
    let aB = 0;
    let aC = 0;

    if (lockA && !lockB) {
      const fBOnB = -Math.sign(vB - vC) * fMaxB;
      const fBOnC = -fBOnB;
      const aTogether = fBOnC / (mA + mC);
      if (Math.abs(mA * aTogether) <= fMaxA + 1e-6) {
        aA = aTogether;
        aC = aTogether;
        aB = fBOnB / mB;
        heat += Math.abs(fBOnB * (vB - vC)) * dt;
      } else {
        lockA = false;
      }
    } else if (!lockA && lockB) {
      const fAOnA = -Math.sign(vA - vC) * fMaxA;
      const fAOnC = -fAOnA;
      const aTogether = fAOnC / (mB + mC);
      if (Math.abs(mB * aTogether) <= fMaxB + 1e-6) {
        aB = aTogether;
        aC = aTogether;
        aA = fAOnA / mA;
        heat += Math.abs(fAOnA * (vA - vC)) * dt;
      } else {
        lockB = false;
      }
    }

    if (!lockA && !lockB) {
      const fAOnA = Math.abs(vA - vC) > 1e-5 ? -Math.sign(vA - vC) * fMaxA : 0;
      const fBOnB = Math.abs(vB - vC) > 1e-5 ? -Math.sign(vB - vC) * fMaxB : 0;
      aA = fAOnA / mA;
      aB = fBOnB / mB;
      aC = (-fAOnA - fBOnB) / mC;
      heat += (Math.abs(fAOnA * (vA - vC)) + Math.abs(fBOnB * (vB - vC))) * dt;
    }

    const prevRelA = vA - vC;
    const prevRelB = vB - vC;
    vA += aA * dt;
    vB += aB * dt;
    vC += aC * dt;
    xA += vA * dt;
    xB += vB * dt;
    xC += vC * dt;

    // Detect relative-velocity zero crossings -> snap to exact common velocity
    if (!lockA && (prevRelA * (vA - vC) <= 0 || Math.abs(vA - vC) < 1e-4)) {
      const vAC = (mA * vA + mC * vC) / (mA + mC);
      vA = vAC;
      vC = vAC;
      lockA = true;
      if (firstSyncTime === null && !lockB) {
        firstSyncTime = t;
        events.push({
          t: Number(t.toFixed(4)),
          label: `滑块 A 与木板 C 先达到共速 ${fmt(vAC)} m/s`,
        });
      }
    }
    if (!lockB && (prevRelB * (vB - vC) <= 0 || Math.abs(vB - vC) < 1e-4)) {
      const vBC = (mB * vB + mC * vC) / (mB + mC);
      vB = vBC;
      vC = vBC;
      lockB = true;
      if (firstSyncTime === null && !lockA) {
        firstSyncTime = t;
        events.push({
          t: Number(t.toFixed(4)),
          label: `滑块 B 与木板 C 先达到共速 ${fmt(vBC)} m/s`,
        });
      }
    }
    if (lockA && lockB) {
      const vAll = (mA * p.velocityA + mB * p.velocityB + mC * p.boardVelocity) / (mA + mB + mC);
      vA = vAll;
      vB = vAll;
      vC = vAll;
    }

    minVA = Math.min(minVA, Math.abs(vA));
    minVB = Math.min(minVB, Math.abs(vB));
    if (step % 5 === 0 || step === maxSteps) rows.push({ t, xA, vA, xB, vB, xC, vC, heat });
  }

  // Compute exact relative sliding distances on C so A starts at left edge, B starts
  // ahead of A without colliding, and B reaches right up to C's right baffle!
  const relA = rows.map((r) => r.xA - r.xC);
  const relB = rows.map((r) => r.xB - r.xC);
  const maxRelA = Math.max(0, ...relA);
  const minRelA = Math.min(0, ...relA);
  const maxRelB = Math.max(0, ...relB);
  const minRelB = Math.min(0, ...relB);

  const blockSize = 0.36;
  const baffleThick = 0.18;
  // Place A at local x = -boardLen/2 + pad, B at local x = xA_end + clearance so A never hits B
  const aStartFromLeft = Math.max(0.35, -minRelA + 0.35);
  const bStartFromLeft = aStartFromLeft + maxRelA + 0.9;
  const rightEdgeNeeded = bStartFromLeft + maxRelB + blockSize / 2 + baffleThick;
  const boardLen = Math.min(40, Math.max(4.2, rightEdgeNeeded + (p.baffle ? 0 : 0.6)));
  // Shift initial world x so C starts centered at x = 0
  const xA0 = -boardLen / 2 + aStartFromLeft;
  const xB0 = -boardLen / 2 + bStartFromLeft;
  // Ensure B never falls off left edge if moving left
  const bOffset = xB0 + minRelB < -boardLen / 2 + 0.3 ? -boardLen / 2 + 0.3 - minRelB : xB0;

  const duration = Math.max(1, rows[rows.length - 1].t);
  const vFinal = (mA * p.velocityA + mB * p.velocityB + mC * p.boardVelocity) / (mA + mB + mC);

  const sample = (t: number): Record<string, PointState> => {
    let lo = 0;
    let hi = rows.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = rows[lo];
    const b = rows[hi];
    const frac = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
    const lerp = (u: number, v: number) => u + (v - u) * frac;
    return {
      A: [xA0 + lerp(a.xA, b.xA), 0.18, lerp(a.vA, b.vA), 0],
      B: [bOffset + lerp(a.xB, b.xB), 0.18, lerp(a.vB, b.vB), 0],
      C: [lerp(a.xC, b.xC), -0.14, lerp(a.vC, b.vC), 0],
    };
  };

  const readings = (t: number) => {
    let lo = 0;
    let hi = rows.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].t <= t) lo = mid;
      else hi = mid;
    }
    return { frictionHeat: rows[lo].heat };
  };

  const notes = [
    `光滑水平面上 A、B、C 系统水平总动量守恒，最终三者共同速度 ${fmt(vFinal)} m/s。`,
    `全过程滑块 A 最小速率 ${fmt(minVA)} m/s，滑块 B 最小速率 ${fmt(minVB)} m/s。`,
    `滑块 B 相对木板 C 滑动距离 ${fmt(maxRelB)} m，系统累计摩擦生热 ${fmt(rows[rows.length - 1].heat)} J。`,
  ];

  return {
    sample,
    readings,
    events,
    duration,
    boardLen,
    blockSize,
    notes,
    minVA,
    minVB,
    maxRelB,
    vFinal,
  };
}

export function makeTwoBlocksPlankScene(p: TwoBlocksPlank): PhysicsSceneSpec {
  const m = twoBlocksPlankTimeline(p);
  const start = m.sample(0);
  return physicsSceneSchema.parse({
    mechanism: p,
    title: p.baffle ? '双滑块与带挡板长木板相对滑动' : '双滑块与自由长木板相对滑动',
    summary: p.representative ? '符号题按代表数值演示双滑块与木板的分阶段共速规律。' : '',
    gravity: p.gravity,
    duration: Math.max(1, m.duration),
    dt: Math.max(0.004, Math.min(0.02, m.duration / 250)),
    ground: { y: -0.28, length: Math.min(80, Math.max(24, m.boardLen * 2.5)) },
    bodies: [
      {
        kind: 'block',
        id: 'A',
        label: '滑块 A',
        mass: p.massA,
        size: [m.blockSize, m.blockSize, m.blockSize],
        position: [start.A[0], start.A[1], 0],
        velocity: [start.A[2], start.A[3], 0],
        friction: p.frictionA,
        color: '#eb9860',
      },
      {
        kind: 'block',
        id: 'B',
        label: '滑块 B',
        mass: p.massB,
        size: [m.blockSize, m.blockSize, m.blockSize],
        position: [start.B[0], start.B[1], 0],
        velocity: [start.B[2], start.B[3], 0],
        friction: p.frictionB,
        color: '#40c5df',
      },
      {
        kind: 'plank',
        id: 'C',
        label: p.baffle ? '长木板 C（带挡板）' : '长木板 C',
        mass: p.boardMass,
        length: m.boardLen,
        thickness: 0.28,
        depth: 0.9,
        wheeled: false,
        ...(p.baffle ? { baffle: p.baffle, baffleHeight: 0.62, baffleThickness: 0.18 } : {}),
        groundFriction: 0,
        topFriction: Math.max(p.frictionA, p.frictionB),
        position: [start.C[0], start.C[1], 0],
        velocity: [start.C[2], start.C[3], 0],
        color: '#bd9356',
      },
    ],
    conservationNotes: m.notes,
  });
}
