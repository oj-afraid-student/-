import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { makeMechanismScene } = await import('../src/features/physics/mechanisms.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const base = {
  kind: 'incline_spring_impact',
  massA: 1,
  massB: 1,
  gravity: 10,
  angleDeg: 30,
  uphill: 'right',
  compression: 0.4,
  stiffness: null,
  release: { from: 'natural_length' },
  initialDownSpeed: 0,
  contact: 'unbonded',
  representative: false,
};
function near(a, b, tol = 1e-7) {
  assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
}
const energy = (f) => f.totalKe + f.totalPe + f.springPe;
for (const uphill of ['left', 'right'])
  test('斜面方向 ' + uphill + ' · 接触、动量、碰撞能损与转向位置', () => {
    const spec = makeMechanismScene({ ...base, uphill });
    const sim = runWebSimulation(spec);
    const [hit, low, high] = sim.events;
    const frame = (t) => sim.frames.find((f) => f.t === t);
    const before = frame(hit.beforeT),
      after = frame(hit.afterT);
    const c = Math.sqrt(3) / 2,
      sign = uphill === 'right' ? 1 : -1;
    near(before.bodies.B.vel[0], -sign * 2 * c, 1e-6);
    near(after.bodies.B.vel[0], -sign * c);
    near(before.totalMomentumX, after.totalMomentumX, 1e-6);
    near(before.totalMomentumY, after.totalMomentumY, 1e-6);
    near(energy(before) - energy(after), 1);
    const delta = (e) => ((frame(e.t).bodies.A.pos[0] - after.bodies.A.pos[0]) * sign) / c;
    near(delta(low), -(1 + Math.sqrt(2)) * 0.4);
    near(delta(high), (Math.sqrt(2) - 1) * 0.4);
    const side = spec.bodies.find((b) => b.id === 'A').size[1];
    for (const f of sim.frames) {
      near(energy(f), f.t < hit.t ? energy(before) : energy(after));
      for (const id of ['A', 'B']) {
        const [x, y] = f.bodies[id].pos;
        near(y * c - (sign * x) / 2, side / 2);
      }
      const gap = ((f.bodies.B.pos[0] - f.bodies.A.pos[0]) * sign) / c - side;
      if (f.t >= hit.t) near(gap, 0);
      else assert.ok(gap >= -1e-8);
    }
  });
for (const [distance, contact, separates] of [
  [1.2, 'unbonded', false],
  [1.6, 'unbonded', true],
  [1.6, 'bonded', false],
]) {
  test('接触边界 ' + [distance, contact], () => {
    const sim = runWebSimulation(
      makeMechanismScene({ ...base, contact, release: { from: 'gap', distance } }),
    );
    const lastEvent = sim.events.at(-1);
    assert.equal(lastEvent.label.includes('分离'), separates);
    if (separates) {
      const end = sim.frames.at(-1);
      near(end.t, lastEvent.t);
      near(end.springPe, 0);
      assert.ok(end.bodies.B.vel[1] > 0);
    }
  });
}
test('非等质量，由劲度反推平衡位置', () => {
  const spec = makeMechanismScene({ ...base, massA: 2, stiffness: 25, compression: null });
  const sim = runWebSimulation(spec),
    hit = sim.frames.find((f) => f.t === sim.events[0].t);
  near(Math.hypot(...hit.bodies.A.vel), 2 / 3);
  near(sim.frames[0].springPe, 2);
  assert.throws(() => makeMechanismScene({ ...base, stiffness: 28 }), /静止/);
});
test('自由车载弹簧两车都向左时的动量与总能量', () => {
  const spec = makeMechanismScene({
    kind: 'spring_bumper',
    massA: 3,
    massB: 1,
    velocityA: -1,
    velocityB: -5,
    stiffness: 12,
  });
  const sim = runWebSimulation(spec),
    max = sim.frames.find((f) => f.t === sim.events[0].t);
  near(max.springPe, 6);
  near(max.bodies.A.vel[0], -2);
  near(max.bodies.B.vel[0], -2);
  for (const f of sim.frames) {
    near(f.totalMomentumX, -8);
    near(energy(f), energy(sim.frames[0]));
  }
  near(sim.frames.at(-1).bodies.B.vel[0], 1);
  near(sim.frames.at(-1).springPe, 0);
});
