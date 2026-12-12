import { advanceBallOnInclines, inclineCollider } from './incline-contact';
import { simulateMechanism } from './mechanisms';
import type {
  BodyFrameState,
  PhysicsBodySpec,
  PhysicsSceneSpec,
  SimulationEventLog,
  SimulationFrame,
  SimulationResult,
} from './scene-spec';

interface DynBody {
  id: string;
  label: string;
  kind: PhysicsBodySpec['kind'];
  mass: number;
  fixed: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  halfW: number;
  halfH: number;
  radius: number;
  friction: number;
  restitution: number;
  onPlankId?: string;
  plankTopFriction?: number;
  plankGroundFriction?: number;
  arcRadius?: number;
  arcFacing?: 'left' | 'right';
  arcMovable?: boolean;
  onArcId?: string;
  arcTheta?: number;
  arcThetaDot?: number;
  inclineAngle?: number;
  inclineLength?: number;
  inclineFacing?: 'left' | 'right';
  conveyorSpeed?: number;
  conveyorLength?: number;
}

function groundMuAt(spec: PhysicsSceneSpec, x: number): number {
  for (const zone of spec.ground.frictionZones) {
    if (x >= zone.minX && x <= zone.maxX) return zone.mu;
  }
  return spec.ground.defaultFriction;
}

function initBodies(spec: PhysicsSceneSpec): DynBody[] {
  return spec.bodies.map((b) => {
    if (b.kind === 'block') {
      return {
        id: b.id,
        label: b.label,
        kind: b.kind,
        mass: b.mass,
        fixed: b.fixed,
        x: b.position[0],
        y: b.position[1],
        z: b.position[2],
        vx: b.velocity[0],
        vy: b.velocity[1],
        vz: b.velocity[2],
        halfW: b.size[0] / 2,
        halfH: b.size[1] / 2,
        radius: Math.min(b.size[0], b.size[1]) / 2,
        friction: b.friction,
        restitution: b.restitution,
        onPlankId: b.onPlankId,
      };
    }
    if (b.kind === 'ball') {
      return {
        id: b.id,
        label: b.label,
        kind: b.kind,
        mass: b.mass,
        fixed: b.fixed,
        x: b.position[0],
        y: b.position[1],
        z: b.position[2],
        vx: b.velocity[0],
        vy: b.velocity[1],
        vz: b.velocity[2],
        halfW: b.radius,
        halfH: b.radius,
        radius: b.radius,
        friction: b.friction,
        restitution: b.restitution,
      };
    }
    if (b.kind === 'plank') {
      return {
        id: b.id,
        label: b.label,
        kind: b.kind,
        mass: b.mass,
        fixed: false,
        x: b.position[0],
        y: b.position[1],
        z: b.position[2],
        vx: b.velocity[0],
        vy: b.velocity[1],
        vz: b.velocity[2],
        halfW: b.length / 2,
        halfH: b.thickness / 2,
        radius: b.thickness / 2,
        friction: b.groundFriction,
        restitution: b.restitution,
        plankTopFriction: b.topFriction,
        plankGroundFriction: b.groundFriction,
      };
    }
    if (b.kind === 'arc_track') {
      return {
        id: b.id,
        label: b.label,
        kind: b.kind,
        mass: b.mass,
        fixed: !b.movable,
        x: b.position[0],
        y: b.position[1],
        z: b.position[2],
        vx: b.velocity[0],
        vy: b.velocity[1],
        vz: b.velocity[2],
        halfW: b.radius / 2,
        halfH: b.radius / 2,
        radius: b.radius,
        friction: b.friction,
        restitution: 1,
        arcRadius: b.radius,
        arcFacing: b.facing,
        arcMovable: b.movable,
      };
    }
    if (b.kind === 'incline') {
      return {
        id: b.id,
        label: b.label,
        kind: b.kind,
        mass: 1e6,
        fixed: true,
        x: b.position[0],
        y: b.position[1],
        z: b.position[2],
        vx: 0,
        vy: 0,
        vz: 0,
        halfW: (b.length * Math.cos((b.angleDeg * Math.PI) / 180)) / 2,
        halfH: (b.length * Math.sin((b.angleDeg * Math.PI) / 180)) / 2,
        radius: 0.2,
        friction: b.friction,
        restitution: 0.5,
        inclineAngle: (b.angleDeg * Math.PI) / 180,
        inclineLength: b.length,
        inclineFacing: b.facing,
      };
    }
    // conveyor
    return {
      id: b.id,
      label: b.label,
      kind: b.kind,
      mass: 1e6,
      fixed: true,
      x: b.position[0],
      y: b.position[1],
      z: b.position[2],
      vx: 0,
      vy: 0,
      vz: 0,
      halfW: b.length / 2,
      halfH: 0.2,
      radius: 0.2,
      friction: b.friction,
      restitution: 0.5,
      conveyorSpeed: b.speed,
      conveyorLength: b.length,
    };
  });
}

function snapshot(t: number, bodies: DynBody[], g: number, groundY: number): SimulationFrame {
  const map: Record<string, BodyFrameState> = {};
  let totalPx = 0;
  let totalPy = 0;
  let totalKe = 0;
  let totalPe = 0;
  for (const b of bodies) {
    const dynamic = !b.fixed && b.kind !== 'incline' && b.kind !== 'conveyor';
    const px = dynamic ? b.mass * b.vx : 0;
    const py = dynamic ? b.mass * b.vy : 0;
    const ke = dynamic ? 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) : 0;
    const h = Math.max(0, b.y - groundY - (b.kind === 'arc_track' ? 0 : b.halfH));
    const pe = dynamic ? b.mass * g * h : 0;
    map[b.id] = {
      id: b.id,
      label: b.label,
      kind: b.kind,
      pos: [round4(b.x), round4(b.y), round4(b.z)],
      vel: [round4(b.vx), round4(b.vy), round4(b.vz)],
      mass: b.mass,
      momentumX: round4(px),
      momentumY: round4(py),
      ke: round4(ke),
      pe: round4(pe),
    };
    totalPx += px;
    totalPy += py;
    totalKe += ke;
    totalPe += pe;
  }
  return {
    t: round4(t),
    bodies: map,
    totalMomentumX: round4(totalPx),
    totalMomentumY: round4(totalPy),
    totalKe: round4(totalKe),
    totalPe: round4(totalPe),
  };
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * Built-in deterministic TypeScript physics simulator for high-school mechanics templates.
 * Used both as an instant web fallback when the SAPIEN+Viser sidecar is offline
 * and for automated unit verification of momentum/energy conservation.
 */
export function runWebSimulation(spec: PhysicsSceneSpec): SimulationResult {
  if (spec.mechanism) return simulateMechanism(spec, spec.mechanism);
  const bodies = initBodies(spec);
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const g = spec.gravity;
  const groundY = spec.ground.y;
  const substeps = 4;
  const dt = spec.dt / substeps;
  const totalSteps = Math.ceil(spec.duration / spec.dt);

  const eventLogs: SimulationEventLog[] = [];
  const firedEvents = new Set<number>();

  const inclines = bodies.filter((b) => b.kind === 'incline');
  const ballRamps = inclines.map((r) =>
    inclineCollider(r.x, r.y, r.z, r.inclineAngle!, r.inclineLength!, r.inclineFacing!, r.friction),
  );
  for (const body of bodies)
    if (body.kind === 'ball' && !body.fixed) advanceBallOnInclines(body, ballRamps, 0);
  const frames: SimulationFrame[] = [snapshot(0, bodies, g, groundY)];
  const conveyors = bodies.filter((b) => b.kind === 'conveyor');
  const planks = bodies.filter((b) => b.kind === 'plank');
  const arcs = bodies.filter((b) => b.kind === 'arc_track');

  for (let step = 1; step <= totalSteps; step++) {
    for (let sub = 0; sub < substeps; sub++) {
      const t = (step - 1) * spec.dt + (sub + 1) * dt;

      // 1. Fire instantaneous scheduled events (explosion / impulse)
      for (let i = 0; i < spec.events.length; i++) {
        if (firedEvents.has(i)) continue;
        const ev = spec.events[i];
        if (t >= ev.time) {
          firedEvents.add(i);
          if (ev.kind === 'explosion') {
            const a = byId.get(ev.bodyA);
            const b = byId.get(ev.bodyB);
            const norm = Math.hypot(ev.direction[0], ev.direction[1], ev.direction[2]) || 1;
            const dx = ev.direction[0] / norm;
            const dy = ev.direction[1] / norm;
            if (a && !a.fixed) {
              a.vx -= (ev.impulse * dx) / a.mass;
              a.vy -= (ev.impulse * dy) / a.mass;
            }
            if (b && !b.fixed) {
              b.vx += (ev.impulse * dx) / b.mass;
              b.vy += (ev.impulse * dy) / b.mass;
            }
            eventLogs.push({ t: round4(t), label: ev.label });
          } else if (ev.kind === 'impulse') {
            const b = byId.get(ev.bodyId);
            if (b && !b.fixed) {
              b.vx += ev.impulse[0] / b.mass;
              b.vy += ev.impulse[1] / b.mass;
              b.vz += ev.impulse[2] / b.mass;
            }
            eventLogs.push({ t: round4(t), label: ev.label });
          }
        }
      }

      // Accumulate forces
      const fx = new Map<string, number>();
      const fy = new Map<string, number>();
      for (const b of bodies) {
        fx.set(b.id, 0);
        fy.set(b.id, !b.fixed && b.kind !== 'plank' && b.kind !== 'arc_track' ? -b.mass * g : 0);
      }

      // 2. Spring connectors (Hooke's law along x-y)
      for (const conn of spec.connectors) {
        if (conn.kind !== 'spring') continue;
        if (t < conn.releaseTime) continue;
        const a = byId.get(conn.bodyA);
        const b = byId.get(conn.bodyB);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1e-6;
        const stretch = dist - conn.restLength;
        const fMag = conn.stiffness * stretch;
        const ux = dx / dist;
        const uy = dy / dist;
        if (!a.fixed) {
          fx.set(a.id, (fx.get(a.id) ?? 0) + fMag * ux);
          fy.set(a.id, (fy.get(a.id) ?? 0) + fMag * uy);
        }
        if (!b.fixed) {
          fx.set(b.id, (fx.get(b.id) ?? 0) - fMag * ux);
          fy.set(b.id, (fy.get(b.id) ?? 0) - fMag * uy);
        }
      }

      // 3. Block-on-plank Coulomb friction (equal and opposite horizontal forces -> conserves momentum!)
      for (const plank of planks) {
        for (const b of bodies) {
          if (b.id === plank.id || b.fixed || b.kind === 'plank' || b.kind === 'arc_track')
            continue;
          const onTop =
            b.onPlankId === plank.id ||
            (Math.abs(b.x - plank.x) <= plank.halfW + b.halfW * 0.5 &&
              Math.abs(b.y - b.halfH - (plank.y + plank.halfH)) < 0.15);
          if (!onTop) continue;
          b.y = plank.y + plank.halfH + b.halfH;
          b.vy = 0;
          fy.set(b.id, 0);
          const mu = plank.plankTopFriction ?? b.friction;
          const vRel = b.vx - plank.vx;
          if (mu > 0) {
            const fMax = mu * b.mass * g;
            if (Math.abs(vRel) > 0.02) {
              const fFriction = -Math.sign(vRel) * fMax;
              fx.set(b.id, (fx.get(b.id) ?? 0) + fFriction);
              fx.set(plank.id, (fx.get(plank.id) ?? 0) - fFriction);
            } else {
              // Static friction locking impulse to match velocity
              const fReq =
                ((fx.get(plank.id) ?? 0) / plank.mass - (fx.get(b.id) ?? 0) / b.mass) /
                (1 / b.mass + 1 / plank.mass);
              const fStatic = Math.max(-fMax, Math.min(fMax, fReq));
              fx.set(b.id, (fx.get(b.id) ?? 0) + fStatic);
              fx.set(plank.id, (fx.get(plank.id) ?? 0) - fStatic);
            }
          }
        }
        // Plank ground friction
        const muG = plank.plankGroundFriction ?? groundMuAt(spec, plank.x);
        if (muG > 0 && Math.abs(plank.vx) > 0.01) {
          let totalMass = plank.mass;
          for (const b of bodies) {
            if (b.onPlankId === plank.id) totalMass += b.mass;
          }
          fx.set(plank.id, (fx.get(plank.id) ?? 0) - Math.sign(plank.vx) * muG * totalMass * g);
        }
      }

      const integratedArcs = new Set<string>();
      // 4. Movable / fixed 1/4 arc track coupling (exact Lagrangian equations conserving horizontal momentum!)
      for (const arc of arcs) {
        const R = arc.arcRadius ?? 2;
        const dir = arc.arcFacing === 'left' ? 1 : -1; // facing left means ball enters from left (+x)
        for (const b of bodies) {
          if (b.kind !== 'ball' && b.kind !== 'block') continue;
          const rEff = R - b.radius;
          if (rEff <= 0) continue;
          const entryX = arc.x;
          if (!b.onArcId) {
            // Check entry into arc bottom
            const nearEntry =
              Math.abs(b.x - entryX) < 0.25 &&
              b.y - b.halfH <= arc.y + 0.15 &&
              Math.abs(b.z - arc.z) <= 0.6 &&
              (dir > 0 ? b.vx > arc.vx + 0.05 : b.vx < arc.vx - 0.05);
            if (nearEntry) {
              b.onArcId = arc.id;
              b.x = arc.x;
              b.y = arc.y + b.halfH;
              b.arcTheta = 0;
              b.arcThetaDot = ((b.vx - arc.vx) * dir) / rEff;
              eventLogs.push({ t: round4(t), label: `${b.label} 滑入 ${arc.label}` });
            }
          } else if (b.onArcId === arc.id) {
            const theta = b.arcTheta ?? 0;
            const thetaDot = b.arcThetaDot ?? 0;
            const M = arc.arcMovable ? arc.mass : 1e9;
            const m = b.mass;
            const sinT = Math.sin(theta);
            const cosT = Math.cos(theta);
            // Coupled 2-DOF Lagrangian:
            // (M + m) x_arc'' + m rEff (cosT theta'' - sinT thetaDot^2) = 0
            // rEff theta'' + x_arc'' cosT + g sinT = 0
            const denom = rEff * (M + m * sinT * sinT);
            const thetaDDot =
              (m * rEff * thetaDot * thetaDot * sinT * cosT - (M + m) * g * sinT) / denom;
            const xArcDDot =
              (-m * rEff * (cosT * thetaDDot - sinT * thetaDot * thetaDot)) / (M + m);

            const nextThetaDot = thetaDot + thetaDDot * dt;
            const nextTheta = theta + nextThetaDot * dt;
            if (arc.arcMovable) {
              arc.vx += xArcDDot * dir * dt;
              arc.x += arc.vx * dt;
              integratedArcs.add(arc.id);
            }

            if (nextTheta < 0) {
              // Exited arc back onto ground
              b.onArcId = undefined;
              b.arcTheta = undefined;
              b.arcThetaDot = undefined;
              b.x = arc.x - dir * 0.05;
              b.y = groundY + b.halfH;
              b.vx = arc.vx + nextThetaDot * rEff * dir;
              b.vy = 0;
              eventLogs.push({ t: round4(t), label: `${b.label} 滑离 ${arc.label}` });
            } else if (nextTheta >= Math.PI / 2) {
              // Reached top of quarter circle, reflect smoothly or launch vertically
              b.arcTheta = Math.PI / 2;
              b.arcThetaDot = -Math.abs(nextThetaDot) * 0.98;
              b.x = arc.x + dir * rEff;
              b.y = arc.y + b.halfH + rEff;
              b.vx = arc.vx;
              b.vy = nextThetaDot * rEff;
            } else {
              b.arcTheta = nextTheta;
              b.arcThetaDot = nextThetaDot;
              b.x = arc.x + dir * rEff * Math.sin(nextTheta);
              b.y = arc.y + b.halfH + rEff * (1 - Math.cos(nextTheta));
              b.vx = arc.vx + dir * rEff * Math.cos(nextTheta) * nextThetaDot;
              b.vy = rEff * Math.sin(nextTheta) * nextThetaDot;
            }
          }
        }
      }

      // 5. Integrate free/ground/incline/conveyor bodies
      for (const b of bodies) {
        if (b.fixed || b.onArcId || integratedArcs.has(b.id)) continue;

        // Check if on an incline
        let onRamp = false;
        if (b.kind !== 'ball')
          for (const ramp of inclines) {
            const theta = ramp.inclineAngle ?? Math.PI / 6;
            const L = ramp.inclineLength ?? 4;
            const run = L * Math.cos(theta);
            const rise = L * Math.sin(theta);
            const dir = ramp.inclineFacing === 'right' ? 1 : -1;
            const bottomX = ramp.x;
            const topX = ramp.x - dir * run;
            const minX = Math.min(bottomX, topX);
            const maxX = Math.max(bottomX, topX);
            if (b.x >= minX - 0.15 && b.x <= maxX + 0.15) {
              const frac = Math.max(0, Math.min(1, Math.abs(bottomX - b.x) / run));
              const surfY = groundY + frac * rise;
              if (b.y - b.halfH <= surfY + 0.2 && b.y - b.halfH >= surfY - 0.5) {
                onRamp = true;
                const tx = dir * Math.cos(theta);
                const ty = -Math.sin(theta);
                let vt = b.vx * tx + b.vy * ty;
                const aG = g * Math.sin(theta);
                const aF = ramp.friction * g * Math.cos(theta);
                let aT = aG;
                if (Math.abs(vt) > 0.01) aT -= Math.sign(vt) * aF;
                else if (aG <= aF) aT = 0;
                else aT -= aF;
                vt += aT * dt;
                b.vx = vt * tx;
                b.vy = vt * ty;
                b.x += b.vx * dt;
                b.y += b.vy * dt;
                const nextFrac = Math.max(0, Math.min(1, Math.abs(bottomX - b.x) / run));
                const nextSurfY = groundY + nextFrac * rise;
                if (b.x * dir >= bottomX * dir) {
                  // Smooth transition onto horizontal ground
                  const speed = Math.hypot(b.vx, b.vy);
                  b.vx = dir * speed;
                  b.vy = 0;
                  b.y = groundY + b.halfH;
                } else {
                  b.y = nextSurfY + b.halfH;
                }
                break;
              }
            }
          }
        if (onRamp) continue;

        // Normal Euler-Cromer step
        const ax = (fx.get(b.id) ?? 0) / b.mass;
        const ay = (fy.get(b.id) ?? 0) / b.mass;
        b.vx += ax * dt;
        b.vy += ay * dt;
        if (b.kind === 'ball') advanceBallOnInclines(b, ballRamps, dt);
        else {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
        }

        // Ground contact & friction / conveyor belt
        const minY = groundY + (b.kind === 'arc_track' ? 0 : b.halfH);
        if (b.y <= minY) {
          b.y = minY;
          if (b.vy < -0.15) {
            const eGround = Math.min(b.restitution, spec.ground.restitution);
            b.vy = -b.vy * eGround;
            eventLogs.push({ t: round4(t), label: `${b.label} 撞击地面` });
          } else {
            b.vy = 0;
          }

          // Conveyor belt interaction
          let onBelt = false;
          for (const belt of conveyors) {
            if (Math.abs(b.x - belt.x) <= belt.halfW) {
              onBelt = true;
              const vBelt = belt.conveyorSpeed ?? 0;
              const diff = vBelt - b.vx;
              const maxDv = belt.friction * g * dt;
              if (Math.abs(diff) <= maxDv) b.vx = vBelt;
              else b.vx += Math.sign(diff) * maxDv;
              break;
            }
          }

          // Ground friction (when not on plank and not on conveyor)
          if (!onBelt && !b.onPlankId && b.kind !== 'plank') {
            const mu = Math.max(b.friction, groundMuAt(spec, b.x));
            if (mu > 0 && Math.abs(b.vx) > 0) {
              const dv = mu * g * dt;
              if (Math.abs(b.vx) <= dv) b.vx = 0;
              else b.vx -= Math.sign(b.vx) * dv;
            }
          }
        }

        // Wall / baffle collisions
        for (const wall of spec.walls) {
          const halfT = wall.thickness / 2;
          if (b.y - b.halfH < groundY + wall.height) {
            const dist = b.x - wall.x;
            const minDist = b.halfW + halfT;
            if (Math.abs(dist) < minDist) {
              const sign = dist >= 0 ? 1 : -1;
              b.x = wall.x + sign * minDist;
              if (b.vx * sign < 0) {
                const e = Math.min(b.restitution, wall.restitution);
                b.vx = -b.vx * e;
                eventLogs.push({ t: round4(t), label: `${b.label} 撞击 ${wall.label}` });
              }
            }
          }
        }
      }

      // 6. Pairwise 1D/2D rigid body collisions (blocks & balls)
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        if (a.kind !== 'ball' && a.kind !== 'block') continue;
        if (a.onArcId) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          if (b.kind !== 'ball' && b.kind !== 'block') continue;
          if (b.onArcId) continue;
          const overlapX = a.halfW + b.halfW - Math.abs(b.x - a.x);
          const overlapY = a.halfH + b.halfH - Math.abs(b.y - a.y);
          if (overlapX > 0 && overlapY > 0) {
            const sign = b.x >= a.x ? 1 : -1;
            const relVx = (b.vx - a.vx) * sign;
            // Positional separation
            const invA = a.fixed ? 0 : 1 / a.mass;
            const invB = b.fixed ? 0 : 1 / b.mass;
            const invSum = invA + invB;
            if (invSum > 0) {
              a.x -= sign * overlapX * (invA / invSum);
              b.x += sign * overlapX * (invB / invSum);
            }
            if (relVx < 0 && invSum > 0) {
              const e = Math.min(a.restitution, b.restitution);
              const impulse = (-(1 + e) * relVx) / invSum;
              a.vx -= sign * impulse * invA;
              b.vx += sign * impulse * invB;
              eventLogs.push({ t: round4(t), label: `${a.label} 与 ${b.label} 发生碰撞` });
            }
          }
        }
      }
      if (ballRamps.length)
        for (const body of bodies) {
          if (body.kind === 'ball' && !body.fixed && !body.onArcId)
            advanceBallOnInclines(body, ballRamps, 0);
        }
    }

    frames.push(snapshot(step * spec.dt, bodies, g, groundY));
  }

  // Deduplicate rapid repeated contact logs within 0.08s
  const filteredEvents: SimulationEventLog[] = [];
  for (const ev of eventLogs) {
    const prev = filteredEvents[filteredEvents.length - 1];
    if (!prev || prev.label !== ev.label || ev.t - prev.t > 0.08) {
      filteredEvents.push(ev);
    }
  }

  return {
    engine: 'web-fallback',
    viserUrl: null,
    engineNote: '内置物理求解引擎（支持启动本地 SAPIEN + Viser 具身物理仿真服务）',
    frames,
    events: filteredEvents.slice(0, 20),
  };
}
