import type { ForceProgram } from './force-program-schema';
import { compileScalar, type State } from './force-expression';
import { ImpactInputError } from './impact-models';
import { physicsSceneSchema, type SimulationEventLog } from './scene-spec';

type ForceStage = ForceProgram['stages'][number];
type Snapshot = { t: number; s: State };
function requireCondition(ok: boolean, reason: string): asserts ok {
  if (!ok) throw new ImpactInputError(reason);
}
function checkedScalar(source: number | string, ids: string[]) {
  try {
    return compileScalar(source, ids);
  } catch (e) {
    throw new ImpactInputError((e as Error).message);
  }
}
function rk4(s: State, t: number, h: number, rate: (t: number, s: State) => State) {
  const next = (v: State, dt: number) => s.map((x, i) => x + dt * v[i]);
  const a = rate(t, s),
    b = rate(t + h / 2, next(a, h / 2)),
    c = rate(t + h / 2, next(b, h / 2)),
    d = rate(t + h, next(c, h));
  return s.map((x, i) => x + (h * (a[i] + 2 * b[i] + 2 * c[i] + d[i])) / 6);
}
// Integrate the model-authored forces. All phase boundaries inherit the same
// state; a collision may change velocities only through an impulse.
export function forceProgramTimeline(p: ForceProgram, { allowPartial = false } = {}) {
  // Only a physical boundary can end a preview early. Invalid expressions,
  // non-finite dynamics and invalid initial states still reject the proposal.
  class MotionBoundary extends ImpactInputError {}
  function requireMotion(ok: boolean, reason: string): asserts ok {
    if (!ok) throw new MotionBoundary(reason);
  }
  const ids = p.bodies.map((b) => b.id),
    n = ids.length;
  requireCondition(new Set(ids).size === n, '物体编号重复。');
  const index = (id: string) => {
    const i = ids.indexOf(id);
    requireCondition(i >= 0, '没有定义物体 ' + id);
    return i;
  };
  const springs = p.springs.map((k) => ({ ...k, i: index(k.a), j: index(k.b) }));
  requireCondition(
    springs.every((k) => k.i !== k.j),
    '弹簧两端需要不同物体。',
  );
  const groups = ids.map((_, i) => i);
  const movable = (i: number, d: number) =>
    p.bodies[i].axis === 'xy' || p.bodies[i].axis === (d ? 'y' : 'x');
  let state = p.bodies.flatMap((b) => [b.x, b.y, b.vx, b.vy]);
  requireCondition(
    state.every((v, i) => i % 4 < 2 || movable(Math.floor(i / 4), (i % 4) - 2) || v === 0),
    '初速度与运动方向约束冲突。',
  );
  const events: SimulationEventLog[] = [],
    snapshots: Snapshot[] = [{ t: 0, s: state }];
  let time = 0,
    iterations = 0;
  const separation = (s: State, i: number, j: number) =>
    Math.hypot(s[4 * j] - s[4 * i], s[4 * j + 1] - s[4 * i + 1]);
  const springPe = (s: State) =>
    springs.reduce((sum, k) => sum + (k.k * (separation(s, k.i, k.j) - k.length) ** 2) / 2, 0);

  // Include the swept centre crossing for fast head-on motion, where even a
  // single integration step can go from one side of a body to the other.
  function checkSpace(s: State, old: State) {
    for (let i = 0; i < n; i++) {
      const first = p.bodies[i],
        r = first.size / 2;
      requireMotion(
        first.axis === 'fixed' || s[4 * i + 1] >= r - 1e-6,
        '物体 ' + ids[i] + ' 将穿过地面；请在接触时切换阶段。',
      );
      for (let j = i + 1; j < n; j++) {
        const second = p.bodies[j],
          q = second.size / 2,
          dx = s[4 * j] - s[4 * i],
          dy = s[4 * j + 1] - s[4 * i + 1];
        const ox = old[4 * j] - old[4 * i],
          oy = old[4 * j + 1] - old[4 * i + 1];
        let overlaps: boolean;
        if (first.shape === 'ball' && second.shape === 'ball')
          overlaps = Math.hypot(dx, dy) < r + q - 1e-6;
        else if (first.shape === second.shape)
          overlaps = Math.max(Math.abs(dx), Math.abs(dy)) < r + q - 1e-6;
        else {
          const box = first.shape === 'block' ? r : q,
            ball = first.shape === 'ball' ? r : q;
          overlaps =
            Math.hypot(Math.max(0, Math.abs(dx) - box), Math.max(0, Math.abs(dy) - box)) <
            ball - 1e-6;
        }
        const crossed =
          (ox * dx < 0 && Math.max(Math.abs(oy), Math.abs(dy)) < 1e-6) ||
          (oy * dy < 0 && Math.max(Math.abs(ox), Math.abs(dx)) < 1e-6);
        requireMotion(
          !overlaps && !crossed,
          '物体 ' + ids[i] + ' 与 ' + ids[j] + ' 发生穿透；请检查初始位置和接触事件。',
        );
      }
    }
  }
  checkSpace(state, state);
  function run(stage: ForceStage) {
    const forces = stage.forces.map((f) => ({
      i: index(f.on),
      x: checkedScalar(f.fx, ids),
      y: checkedScalar(f.fy, ids),
    }));
    const members = Array.from(new Set(groups)).map((g) =>
      groups.flatMap((v, i) => (v === g ? [i] : [])),
    );
    const rate = (t: number, s: State) => {
      const net = p.bodies.flatMap((b) => [0, -b.mass * p.gravity]);
      for (const f of forces) {
        net[2 * f.i] += f.x(t, s);
        net[2 * f.i + 1] += f.y(t, s);
      }
      for (const k of springs) {
        const len = separation(s, k.i, k.j);
        requireCondition(len > 1e-9, '弹簧两端重合，受力方向不确定。');
        for (let d = 0; d < 2; d++) {
          const f = (k.k * (len - k.length) * (s[4 * k.j + d] - s[4 * k.i + d])) / len;
          net[2 * k.i + d] += f;
          net[2 * k.j + d] -= f;
        }
      }
      const out = s.map(() => 0);
      for (const group of members) {
        const mass = group.reduce((m, i) => m + p.bodies[i].mass, 0);
        for (let d = 0; d < 2; d++) {
          const acc = group.reduce((sum, i) => sum + net[2 * i + d], 0) / mass;
          for (const i of group)
            if (movable(i, d)) {
              out[4 * i + d] = s[4 * i + 2 + d];
              out[4 * i + 2 + d] = acc;
            }
        }
      }
      return out;
    };
    const condition = stage.until;
    const contact = condition?.kind === 'contact' ? condition : null;
    const i = contact ? index(contact.a) : 0,
      j = contact ? index(contact.b) : 0,
      d = contact?.axis === 'y' ? 1 : 0;
    const extent = contact ? (p.bodies[i].size + p.bodies[j].size) / 2 : 0;
    const direction = Math.sign(state[4 * j + d] - state[4 * i + d]);
    if (contact)
      requireCondition(
        i !== j && groups[i] !== groups[j] && (!contact.stick || contact.e === 0),
        '碰撞对象或粘连条件有误。',
      );
    const crossing = condition?.kind === 'crossing' ? checkedScalar(condition.value, ids) : null;
    const remaining = (t: number, s: State) =>
      contact
        ? direction * (s[4 * j + d] - s[4 * i + d]) - extent
        : crossing && condition?.kind === 'crossing'
          ? crossing(t, s) * (condition.direction === 'rising' ? -1 : 1)
          : 1;
    const start = time;
    let t = 0,
      previous = remaining(0, state),
      armed = previous > 1e-9,
      triggered = false;
    if (contact) requireCondition(previous >= -1e-7, '碰前初始位置已经穿透。');
    function checkContact(s: State) {
      const offset = Math.abs(s[4 * i + 1 - d] - s[4 * j + 1 - d]);
      requireCondition(offset < 1e-5, '指定正碰的两个物体中心没有对齐。');
      const a = members.find((m) => m.includes(i))!,
        b = members.find((m) => m.includes(j))!;
      const inv = (g: number[]) =>
        movable(g[0], d) ? 1 / g.reduce((sum, k) => sum + p.bodies[k].mass, 0) : 0;
      const ia = inv(a),
        ib = inv(b),
        v = s[4 * i + 2 + d] - s[4 * j + 2 + d];
      requireCondition(ia + ib > 0 && direction * v > 0, '两物体未相向接触。');
      const impulse = ((1 + contact!.e) * v) / (ia + ib);
      for (const k of a) s[4 * k + 2 + d] -= impulse * ia;
      for (const k of b) s[4 * k + 2 + d] += impulse * ib;
      if (contact!.stick) {
        requireCondition(
          p.bodies[i].axis === p.bodies[j].axis &&
            Math.abs(s[4 * i + 3 - d] - s[4 * j + 3 - d]) < 1e-5,
          '粘连需共线运动并具有相同约束。',
        );
        for (const k of b) groups[k] = groups[i];
      }
    }
    while (t < stage.seconds - 1e-10) {
      requireCondition(++iterations < 30000, '方程变化过快，超出仿真精度范围。');
      const base = state;
      let h = Math.min(1 / 100, stage.seconds - t),
        trial: State;
      // Step doubling catches stiff or singular force laws. A failed accuracy
      // check requests replanning rather than emitting a plausible-looking path.
      for (;;) {
        const coarse = rk4(base, t, h, rate),
          half = rk4(base, t, h / 2, rate);
        trial = rk4(half, t + h / 2, h / 2, rate);
        requireCondition(
          trial.every((v) => Number.isFinite(v) && Math.abs(v) < 1e5),
          '方程包含无效值或超出可演示范围。',
        );
        if (trial.every((v, k) => Math.abs(v - coarse[k]) < 1e-6 * (1 + Math.abs(v)))) break;
        h /= 2;
        requireCondition(h > 1e-5, '力随时间变化过快，无法可靠积分。');
      }
      const value = remaining(t + h, trial);
      requireCondition(Number.isFinite(value), '阶段结束条件无效。');
      if (armed && previous >= 0 && value <= 0) {
        let lo = 0,
          hi = h;
        for (let k = 0; k < 26; k++) {
          const mid = (lo + hi) / 2;
          if (remaining(t + mid, rk4(base, t, mid, rate)) > 0) lo = mid;
          else hi = mid;
        }
        h = hi;
        trial = rk4(base, t, h, rate);
        triggered = true;
      } else if (contact && t === 0 && Math.abs(previous) < 1e-8 && value < 0) {
        h = 0;
        trial = [...base];
        triggered = true;
      }
      armed ||= value > 1e-9;
      t += h;
      time = start + t;
      requireCondition(time <= 20 + 1e-8, '总演示时间超过 20 秒。');
      checkSpace(trial, base);
      if (triggered && contact) {
        const beforeT = Math.max(start, time - Math.min(1e-7, h / 2));
        if (beforeT > snapshots.at(-1)!.t)
          snapshots.push({ t: beforeT, s: rk4(base, t - h, h - (time - beforeT), rate) });
        checkContact(trial);
        events.push({
          t: time,
          label: stage.label,
          beforeT: beforeT < time ? beforeT : undefined,
          afterT: time,
        });
      }
      state = trial;
      snapshots.push({ t: time, s: state });
      if (triggered) break;
      previous = value;
    }
    requireMotion(
      !condition || triggered,
      '预期事件未发生：' + stage.label + '，请复核条件、方向和时限。',
    );
    if (!contact) events.push({ t: time, label: stage.label });
  }
  let partialReason: string | undefined;
  try {
    p.stages.forEach(run);
  } catch (error) {
    const end = snapshots.at(-1)!;
    if (
      !allowPartial ||
      !(error instanceof MotionBoundary) ||
      end.t < 0.05 ||
      !snapshots.some(({ s }) =>
        s.some((v, k) => k % 4 < 2 && Math.abs(v - snapshots[0].s[k]) > 1e-5),
      )
    )
      throw error;
    // Never sample the failed step or claim the pending event actually occurred.
    time = end.t;
    partialReason = error.message;
    events.push({ t: time, label: '演示结束，后续接触或阶段未确定' });
  }
  requireCondition(time > 0, '该方案没有持续的运动阶段。');
  function read(t: number) {
    let lo = 0,
      hi = snapshots.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (snapshots[mid].t <= t) lo = mid;
      else hi = mid - 1;
    }
    const a = snapshots[lo],
      b = snapshots[lo + 1];
    if (!b || a.t === t) return a.s;
    const ratio = (t - a.t) / (b.t - a.t);
    return a.s.map((x, i) => x + (b.s[i] - x) * ratio);
  }
  const sample = (t: number) => {
    const s = read(t);
    return Object.fromEntries(
      ids.flatMap((id, i) =>
        p.bodies[i].axis === 'fixed'
          ? []
          : [[id, s.slice(4 * i, 4 * i + 4) as [number, number, number, number]]],
      ),
    );
  };
  return {
    sample,
    events,
    duration: time,
    partialReason,
    springEnergy: springs.length ? (t: number) => springPe(read(t)) : undefined,
  };
}
export function makeForceProgramScene(p: ForceProgram, motion = forceProgramTimeline(p)) {
  return physicsSceneSchema.parse({
    mechanism: p,
    title: p.title,
    ...(motion.partialReason
      ? {
          partial: true,
          preview:
            '部分演示 · 仅计算至 ' +
            motion.duration.toFixed(2) +
            ' s，后续阶段未确定。' +
            motion.partialReason,
        }
      : {}),
    summary: p.summary,
    gravity: p.gravity,
    duration: Math.max(1, motion.duration),
    dt: 0.012,
    bodies: p.bodies.map((b, i) => ({
      id: b.id,
      label: b.label,
      kind: b.shape,
      mass: b.mass,
      position: [b.x, b.y, 0],
      velocity: [b.vx, b.vy, 0],
      fixed: b.axis === 'fixed',
      color: ['#de9258', '#62a9bb', '#7195ac'][i % 3],
      ...(b.shape === 'ball' ? { radius: b.size / 2 } : { size: [b.size, b.size, b.size] }),
    })),
    connectors: p.springs.map((s, i) => ({
      id: 'spring' + i,
      kind: 'spring',
      bodyA: s.a,
      bodyB: s.b,
      stiffness: s.k,
      restLength: s.length,
    })),
    conservationNotes: [],
  });
}
