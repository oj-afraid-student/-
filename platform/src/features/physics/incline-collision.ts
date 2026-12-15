import { showValue as fmt, type PointState } from './event-motion';
import type { InclineCollision } from './transport-schema';
import { physicsSceneSchema, type PhysicsSceneSpec, type SimulationEventLog } from './scene-spec';

interface InclineSample {
  t: number;
  sA: number;
  sB: number;
  vA: number;
  vB: number;
  heat: number;
}

/**
 * General inclined-plane multi-body collision solver.
 * Covers both:
 *   1. Block A on a board B (with lower baffle) on a rough/smooth incline (onBoard = true)
 *   2. Two independent blocks A and B colliding along an incline (onBoard = false)
 * Supports elastic, inelastic, and repeated collisions up to maxImpacts.
 */
export function inclineCollisionTimeline(p: InclineCollision) {
  const rad = (p.angleDeg * Math.PI) / 180;
  const sinT = Math.sin(rad);
  const cosT = Math.cos(rad);
  const gSin = p.gravity * sinT;
  const gCos = p.gravity * cosT;
  const { massA: mA, massB: mB, frictionA: muA, frictionB: muB, onBoard, restitution: e } = p;

  const dt = 0.002;
  const maxTime = 14;
  let sA = 0;
  let sB = p.gap;
  let vA = p.velocityA;
  let vB = p.velocityB;
  let heat = 0;
  let impacts = 0;
  let bonded = false;
  let maxSepAfterFirst = 0;

  const samples: InclineSample[] = [{ t: 0, sA, sB, vA, vB, heat: 0 }];
  const events: SimulationEventLog[] = [];
  const impactNotes: string[] = [];

  const maxSteps = Math.ceil(maxTime / dt);
  for (let step = 1; step <= maxSteps; step++) {
    const t = step * dt;
    let aA = 0;
    let aB = 0;

    if (bonded) {
      const mTot = mA + mB;
      const fMax = (onBoard ? muB * mTot : muA * mA + muB * mB) * gCos;
      const fDrive = mTot * gSin;
      if (Math.abs(vA) > 1e-4) {
        const fK = Math.sign(vA) * fMax;
        aA = (fDrive - fK) / mTot;
        heat += fMax * Math.abs(vA) * dt;
      } else if (Math.abs(fDrive) <= fMax + 1e-6) {
        aA = 0;
        vA = 0;
      } else {
        aA = (fDrive - Math.sign(fDrive) * fMax) / mTot;
      }
      aB = aA;
    } else if (onBoard) {
      // A rests on B's upper surface; normal force on incline is (mA + mB) g cos(theta)
      const fMaxAB = muA * mA * gCos;
      const fMaxB = muB * (mA + mB) * gCos;
      const vRel = vA - vB;
      let fABOnA = 0;
      if (muA > 0) {
        if (Math.abs(vRel) > 1e-4) {
          fABOnA = -Math.sign(vRel) * fMaxAB;
          heat += fMaxAB * Math.abs(vRel) * dt;
        }
      }
      aA = gSin + fABOnA / mA;
      const fDriveB = mB * gSin - fABOnA;
      if (Math.abs(vB) > 1e-4) {
        aB = (fDriveB - Math.sign(vB) * fMaxB) / mB;
        heat += fMaxB * Math.abs(vB) * dt;
      } else if (Math.abs(fDriveB) <= fMaxB + 1e-6) {
        aB = 0;
        vB = 0;
      } else {
        aB = (fDriveB - Math.sign(fDriveB) * fMaxB) / mB;
      }
    } else {
      // Two independent blocks on the incline
      const fMaxA = muA * mA * gCos;
      const fMaxB = muB * mB * gCos;
      if (Math.abs(vA) > 1e-4) {
        aA = (mA * gSin - Math.sign(vA) * fMaxA) / mA;
        heat += fMaxA * Math.abs(vA) * dt;
      } else if (mA * gSin <= fMaxA + 1e-6) {
        aA = 0;
        vA = 0;
      } else {
        aA = gSin - muA * gCos;
      }
      if (Math.abs(vB) > 1e-4) {
        aB = (mB * gSin - Math.sign(vB) * fMaxB) / mB;
        heat += fMaxB * Math.abs(vB) * dt;
      } else if (mB * gSin <= fMaxB + 1e-6) {
        aB = 0;
        vB = 0;
      } else {
        aB = gSin - muB * gCos;
      }
    }

    vA += aA * dt;
    vB += aB * dt;
    sA += vA * dt;
    sB += vB * dt;

    if (impacts === 1 && !bonded) {
      maxSepAfterFirst = Math.max(maxSepAfterFirst, Math.max(0, sB - sA));
    }

    // Check collision: A catches up to B/baffle
    if (!bonded && sA >= sB && vA > vB + 1e-5) {
      sA = sB;
      impacts++;
      const vA2 = (mA * vA + mB * vB - e * mB * (vA - vB)) / (mA + mB);
      const vB2 = (mA * vA + mB * vB + e * mA * (vA - vB)) / (mA + mB);
      vA = vA2;
      vB = vB2;
      if (e <= 1e-6) bonded = true;
      events.push({
        t: Number(t.toFixed(4)),
        label: `第 ${impacts} 次碰撞：v_A' = ${fmt(vA)} m/s，v_B' = ${fmt(vB)} m/s`,
      });
      if (impacts === 1) {
        impactNotes.push(
          `第 1 次碰撞后（t = ${fmt(t)} s）：v_A' = ${fmt(vA)} m/s，v_B' = ${fmt(vB)} m/s。`,
        );
      }
      if (impacts >= p.maxImpacts) {
        samples.push({ t, sA, sB, vA, vB, heat });
        // Add a short 0.35s tail after final impact
        const tailSteps = Math.round(0.35 / dt);
        for (let k = 1; k <= tailSteps; k++) {
          const tt = t + k * dt;
          sA += vA * dt;
          sB += vB * dt;
          if (k % 5 === 0 || k === tailSteps) samples.push({ t: tt, sA, sB, vA, vB, heat });
        }
        break;
      }
    }

    if (step % 5 === 0 || step === maxSteps) {
      samples.push({ t, sA, sB, vA, vB, heat });
    }
  }

  const last = samples[samples.length - 1];
  const duration = Math.max(1, last.t);
  const blockSize = 0.44;
  const boardThick = 0.24;
  const baffleThick = 0.18;
  const boardLen = onBoard ? Math.max(4.6, p.gap + maxSepAfterFirst + 1.8) : 0.72;
  const maxS = Math.max(p.gap + 2, ...samples.map((x) => Math.max(x.sA, x.sB)));
  const minS = Math.min(
    onBoard ? -(boardLen - p.gap + 1) : -1,
    ...samples.map((x) => Math.min(x.sA, x.sB)),
  );
  const rampLength = Math.min(78, Math.max(8, maxS - minS + 3));
  const topOffset = 1.5 - minS; // s = 0 sits topOffset meters down from the ramp's top

  const dir = p.facing === 'right' ? 1 : -1;
  // Ramp bottom toe is at x = dir * (rampLength * cosT / 2), y = 0
  const toeX = (dir * rampLength * cosT) / 2;
  const topX = toeX - dir * rampLength * cosT;
  const topY = rampLength * sinT;

  const toWorld = (s: number, v: number, normalOffset: number): PointState => {
    const distFromTop = topOffset + s;
    const x = topX + dir * distFromTop * cosT + dir * normalOffset * sinT;
    const y = topY - distFromTop * sinT + normalOffset * cosT;
    return [x, y, dir * v * cosT, -v * sinT];
  };

  const sample = (t: number): Record<string, PointState> => {
    let lo = 0;
    let hi = samples.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (samples[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = samples[lo];
    const b = samples[hi];
    const frac = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
    const sAVal = a.sA + (b.sA - a.sA) * frac;
    const sBVal = a.sB + (b.sB - a.sB) * frac;
    const vAVal = a.vA + (b.vA - a.vA) * frac;
    const vBVal = a.vB + (b.vB - a.vB) * frac;
    if (onBoard) {
      // sB is the inner face of B's downhill baffle; B's long deck extends uphill underneath A.
      // A's center is uphill of sA by blockSize/2 so A kisses the baffle cleanly at sA === sB.
      return {
        A: toWorld(sAVal - blockSize / 2, vAVal, boardThick + blockSize / 2),
        B: toWorld(sBVal - (boardLen / 2 - baffleThick), vBVal, boardThick / 2),
      };
    }
    return {
      A: toWorld(sAVal - blockSize / 2, vAVal, blockSize / 2),
      B: toWorld(sBVal + blockSize / 2, vBVal, blockSize / 2),
    };
  };

  const readings = (t: number) => {
    let lo = 0;
    let hi = samples.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (samples[mid].t <= t) lo = mid;
      else hi = mid;
    }
    return { frictionHeat: samples[lo].heat };
  };

  const notes = [
    `斜面倾角 ${p.angleDeg}°，${onBoard ? '滑块 A 置于木板 B 上表面，碰撞瞬间沿斜面方向动量守恒' : '两物体沿斜面运动，碰撞瞬间沿斜面方向动量守恒'}。`,
    ...impactNotes,
    ...(maxSepAfterFirst > 0.01
      ? [`第 1 次与第 2 次碰撞间最大间距约 ${fmt(maxSepAfterFirst)} m。`]
      : []),
    `至 ${fmt(duration)} s 累计摩擦生热 ${fmt(last.heat)} J。`,
  ];

  return {
    sample,
    readings,
    events,
    duration,
    rampLength,
    boardLen,
    boardThick,
    toeX,
    notes,
  };
}

export function makeInclineCollisionScene(p: InclineCollision): PhysicsSceneSpec {
  const m = inclineCollisionTimeline(p);
  const start = m.sample(0);
  return physicsSceneSchema.parse({
    mechanism: p,
    title: p.onBoard ? '斜面木板挡板与滑块多次碰撞' : '斜面两物体碰撞',
    summary: p.representative ? '符号题按代表数值演示沿斜面运动与碰撞规律。' : '',
    gravity: p.gravity,
    duration: Math.max(1, m.duration),
    dt: Math.max(0.004, Math.min(0.02, m.duration / 260)),
    ground: { y: 0, length: Math.min(80, Math.max(24, m.rampLength * 1.4)) },
    bodies: [
      {
        kind: 'incline',
        id: 'ramp',
        label: '斜面',
        angleDeg: p.angleDeg,
        length: m.rampLength,
        position: [m.toeX, 0, 0],
        facing: p.facing,
        friction: p.frictionB,
        color: '#64748b',
      },
      {
        kind: 'block',
        id: 'A',
        label: '滑块 A',
        mass: p.massA,
        size: [0.44, 0.44, 0.44],
        position: [start.A[0], start.A[1], 0],
        velocity: [start.A[2], start.A[3], 0],
        friction: p.frictionA,
        restitution: p.restitution,
        color: '#eb9860',
      },
      p.onBoard
        ? {
            kind: 'plank',
            id: 'B',
            label: '木板 B（含挡板）',
            mass: p.massB,
            length: m.boardLen,
            thickness: m.boardThick,
            depth: 0.72,
            wheeled: false,
            baffle: p.facing,
            baffleHeight: 0.62,
            baffleThickness: 0.18,
            groundFriction: p.frictionB,
            topFriction: p.frictionA,
            restitution: p.restitution,
            position: [start.B[0], start.B[1], 0],
            velocity: [start.B[2], start.B[3], 0],
            color: '#40c5df',
          }
        : {
            kind: 'block',
            id: 'B',
            label: '滑块 B',
            mass: p.massB,
            size: [0.44, 0.44, 0.44],
            position: [start.B[0], start.B[1], 0],
            velocity: [start.B[2], start.B[3], 0],
            friction: p.frictionB,
            restitution: p.restitution,
            color: '#40c5df',
          },
    ],
    conservationNotes: m.notes,
  });
}
