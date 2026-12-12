import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { makeMechanismScene } = await import('../src/features/physics/mechanisms.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const base = {
  kind: 'vertical_spring_impact',
  plateMass: 1,
  fallingMass: 1,
  gravity: 10,
  dropHeight: 1,
  travelToLowest: 0.5,
  stiffness: null,
  representative: true,
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
function verify(spec) {
  const p = spec.mechanism,
    { frames, events } = runWebSimulation(spec);
  assert.equal(p.kind, 'vertical_spring_impact');
  assert.ok(!spec.bodies.some((b) => b.kind === 'incline'));
  const [hit, lowest] = events,
    pre = frames.find((f) => f.t === hit.beforeT),
    post = frames.find((f) => f.t === hit.afterT),
    end = frames.at(-1);
  const u = Math.sqrt(2 * p.gravity * p.dropHeight),
    v = (u * p.fallingMass) / (p.plateMass + p.fallingMass);
  near(pre.bodies.B.vel[1], -u, 2e-6);
  near(post.bodies.A.vel[1], -v);
  near(post.bodies.B.vel[1], -v);
  near(post.totalMomentumY, pre.totalMomentumY, 1e-5);
  near(end.t, lowest.t);
  near(end.bodies.A.vel[1], 0);
  const x = post.bodies.A.pos[1] - end.bodies.A.pos[1];
  if (p.travelToLowest !== null) near(x, p.travelToLowest);
  near(end.springPe - post.springPe, (p.plateMass + p.fallingMass) * (p.gravity * x + (v * v) / 2));
  const total = (f) => f.totalKe + f.totalPe + f.springPe;
  near(
    total(frames[0]) - total(end),
    (((p.plateMass * p.fallingMass) / (p.plateMass + p.fallingMass)) * u * u) / 2,
  );
  const plate = spec.bodies.find((b) => b.id === 'A'),
    block = spec.bodies.find((b) => b.id === 'B');
  for (const f of frames) {
    near(total(f), f.t < hit.t ? total(frames[0]) : total(end));
    const gap = f.bodies.B.pos[1] - f.bodies.A.pos[1] - (plate.size[1] + block.size[1]) / 2;
    assert.ok(gap >= -1e-8);
    if (f.t >= hit.t) near(gap, 0);
  }
}
test('竖直弹簧钢板，从最低点或劲度系数确定运动', () => {
  verify(makeMechanismScene(base));
  verify(
    makeMechanismScene({
      ...base,
      plateMass: 3,
      fallingMass: 0.5,
      travelToLowest: null,
      stiffness: 45,
      representative: false,
    }),
  );
  assert.throws(() => makeMechanismScene({ ...base, travelToLowest: null }), /最低点/);
  assert.throws(() => makeMechanismScene({ ...base, stiffness: 500 }), /不一致/);
});
test(
  '原图上传：自由落体碰板后共速、下移 x₀ 到 Q',
  { skip: process.env.ZHIXU_TEST_LIVE_PHYSICS !== '1' },
  async () => {
    const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
    const photo = await readFile(
      new URL('../../docs/test/physics/PHY-vertical-spring.png', import.meta.url),
    );
    const { spec } = await generatePhysicsScene(
      { title: '我的物理题', text: '', conditions: [], questions: [], uncertainties: [] },
      'data:image/png;base64,' + photo.toString('base64'),
    );
    const p = spec.mechanism;
    assert.equal(p.kind, 'vertical_spring_impact');
    near(p.plateMass, p.fallingMass);
    assert.equal(p.representative, true);
    assert.ok(p.travelToLowest > 0);
    assert.equal(p.stiffness, null);
    verify(spec);
  },
);
