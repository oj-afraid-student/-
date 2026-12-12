import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { makeMechanismScene, simulateMechanism } =
  await import('../src/features/physics/mechanisms.ts');
const { motionTimeline } = await import('../src/features/physics/motion-stages.ts');

const flight = { kind: 'horizontal_flight', speed: 1, direction: 'left', drop: null };
const arc = {
  kind: 'fixed_arc',
  radius: 0.4,
  entryElevationDeg: 30,
  exitDirection: 'right',
  smooth: false,
  entrySpeed: null,
  bottomSpeed: null,
  frictionWork: null,
};
const plank = {
  kind: 'sliding_plank',
  mass: 0.5,
  entrySpeed: null,
  finalCommonSpeed: 2,
  kineticFriction: null,
  direction: 'right',
};
const model = (...stages) => ({ kind: 'motion_stages', gravity: 10, mass: 1, stages });
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);

for (const sign of [1, -1]) {
  for (const angle of [25, 30, 35]) {
    test('切线平抛、固定圆弧和自由木板，方向 ' + sign + ' 仰角 ' + angle, () => {
      const dir = sign === 1 ? 'right' : 'left';
      const p = model(
        { ...flight, direction: sign === 1 ? 'left' : 'right' },
        { ...arc, entryElevationDeg: angle, exitDirection: dir },
        { ...plank, direction: dir },
      );
      const spec = makeMechanismScene(p);
      const sim = simulateMechanism(spec, p);
      const [entry, exit, shared] = sim.events.map((e) => sim.frames.find((f) => f.t === e.t));
      near(entry.bodies.m.vel[0], -sign);
      near(entry.bodies.m.vel[1], -1 / Math.tan((angle * Math.PI) / 180));
      near(exit.bodies.m.vel[0], sign * 3);
      near(exit.bodies.m.pos[0], 0);
      near(exit.bodies.m.pos[1], 0);
      const radius = spec.bodies.find((b) => b.kind === 'arc_track').radius;
      for (const f of sim.frames.filter((f) => f.t >= entry.t && f.t <= exit.t))
        near(Math.hypot(f.bodies.m.pos[0], f.bodies.m.pos[1] - radius), radius);
      for (const f of sim.frames.filter((f) => f.t >= exit.t)) near(f.totalMomentumX, sign * 3);
      near(shared.bodies.m.vel[0], sign * 2);
      near(shared.bodies.M.vel[0], sign * 2);
      assert.match(spec.summary, /等切向阻力.*0.3/);
    });
  }
}
test('可以单独平抛以及单独从静止沿光滑圆弧释放', () => {
  let m = motionTimeline(model({ ...flight, drop: 5 }));
  near(m.duration, 1);
  near(m.sample(0).m[0], 1);
  near(m.sample(1).m[3], -10);
  m = motionTimeline(model({ ...arc, smooth: true, entryElevationDeg: -30, entrySpeed: 0 }));
  near(m.sample(m.duration).m[2], 2);
  assert.equal(m.assumptions.length, 0);
});
test('只用木板与不同质量、给定摩擦因数，直接根据入板条件求解', () => {
  const m = motionTimeline(
    model({ ...plank, mass: 2, entrySpeed: 6, finalCommonSpeed: null, kineticFriction: 0.4 }),
  );
  near(m.duration, 1);
  near(m.sample(1).m[2], 2);
  near(m.sample(1).M[2], 2);
  assert.equal(m.assumptions.length, 0);
});
test('粗糙弧的已知总功可直接传给板面，不需要给出共速', () => {
  const m = motionTimeline(
    model(flight, { ...arc, frictionWork: -3.5 }, { ...plank, finalCommonSpeed: null }),
  );
  near(m.sample(m.duration).M[2], 2);
});
test('拒绝缺失条件、顺序不通、错误方向、能量矛盾、失去接触', () => {
  for (const phases of [
    [flight],
    [arc],
    [plank, arc],
    [flight, plank],
    [{ ...flight, direction: 'right' }, arc, plank],
    [flight, { ...arc, smooth: true }, plank],
    [{ ...arc, smooth: true, entrySpeed: 0 }],
    [plank, plank],
    [flight, { ...arc, entryElevationDeg: 42 }, plank],
  ]) {
    assert.throws(() => motionTimeline(model(...phases)));
  }
});

test('单独斜抛和镜像，回到同一高度', () => {
  for (const sign of [1, -1]) {
    const p = {
      kind: 'straight_flight',
      mass: 0.5,
      gravity: 10,
      speed: 10,
      direction: sign === 1 ? 'right' : 'left',
      angleDeg: 30,
      segments: [],
      landingDrop: 0,
    };
    const sim = simulateMechanism(makeMechanismScene(p), p),
      last = sim.frames.at(-1);
    near(last.t, 1);
    near(last.bodies.m.pos[0], sign * 5 * Math.sqrt(3));
    near(last.bodies.m.pos[1], 0);
    near(last.totalKe, sim.frames[0].totalKe);
  }
});
test('水平多段受力再平抛，离轨时状态连续', () => {
  const p = {
    kind: 'straight_flight',
    mass: 2,
    gravity: 10,
    speed: 2,
    direction: 'right',
    angleDeg: 0,
    segments: [
      { length: 3, friction: 0.2, appliedForce: 8 },
      { length: 1, friction: 0, appliedForce: 0 },
    ],
    landingDrop: 5,
  };
  const sim = simulateMechanism(makeMechanismScene(p), p),
    last = sim.frames.at(-1);
  near(sim.events[1].t, 1.25);
  near(last.bodies.m.pos[0], 4);
  near(last.bodies.m.vel[1], -10);
});
test('固定斜面出射角继承自轨道，飞行段保持水平速度', () => {
  const p = {
    kind: 'straight_flight',
    mass: 1,
    gravity: 10,
    speed: 0,
    direction: 'left',
    angleDeg: -30,
    segments: [{ length: 1.6, friction: 0, appliedForce: 0 }],
    landingDrop: 2,
  };
  const sim = simulateMechanism(makeMechanismScene(p), p),
    exit = sim.frames.find((f) => f.t === sim.events[0].t);
  near(exit.bodies.m.vel[1], -2);
  near(sim.frames.at(-1).bodies.m.vel[0], -Math.sqrt(12));
});
test('已知圆弧动摩擦因数时按 μN 求解，能量差等于沿程摩擦功', () => {
  const r = 0.4,
    g = 10,
    mu = 0.12;
  const p = model({ ...arc, entryElevationDeg: 0, entrySpeed: 2, kineticFriction: mu });
  const sim = simulateMechanism(makeMechanismScene(p), p);
  let work = 0,
    prev = null;
  for (const frame of sim.frames) {
    const { pos, vel } = frame.bodies.m,
      [x, y] = pos;
    const N = Math.hypot(...vel) ** 2 / r + g * (1 - y / r);
    const q = Math.atan2(-x, r - y);
    if (prev) work -= mu * (prev.N + N) * 0.5 * r * (prev.q - q);
    prev = { N, q };
  }
  const energy = (f) => f.totalKe + f.totalPe;
  near(work, energy(sim.frames.at(-1)) - energy(sim.frames[0]), 0.002);
  assert.equal(makeMechanismScene(p).summary, '');
});
