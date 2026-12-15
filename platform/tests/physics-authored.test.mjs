import './helpers/server-loader.mjs';
import test from 'node:test';
import { mockVision } from './helpers/physics-vision.mjs';
import assert from 'node:assert/strict';
const { forceProgramSchema } = await import('../src/features/physics/force-program-schema.ts');
const { makeForceProgramScene, forceProgramTimeline } =
  await import('../src/features/physics/force-program.ts');
const { compileScalar } = await import('../src/features/physics/force-expression.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const near = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
const obj = (id, x, vx = 0) => ({
  id,
  label: id,
  shape: 'block',
  axis: 'x',
  mass: 1,
  size: 0.2,
  x,
  y: 0.1,
  vx,
  vy: 0,
});
const plan = (bodies, springs, stages) =>
  forceProgramSchema.parse({
    kind: 'force_program',
    title: '建模测试',
    summary: '测试条件',
    gravity: 10,
    bodies,
    springs,
    stages,
  });
test('自编相互作用 · 两个弹簧固定于两壁，解析解核对周期、能量', () => {
  const p = plan(
    [{ ...obj('L', 0), axis: 'fixed' }, obj('A', 2.3), { ...obj('R', 4), axis: 'fixed' }],
    [
      { a: 'L', b: 'A', k: 3, length: 2 },
      { a: 'A', b: 'R', k: 6, length: 2 },
    ],
    [{ label: '一秒', seconds: 1 }],
  );
  const sim = runWebSimulation(makeForceProgramScene(p));
  for (const f of sim.frames) {
    near(f.bodies.A.pos[0], 2 + 0.3 * Math.cos(3 * f.t), 0.0001);
    near(f.bodies.A.vel[0], -0.9 * Math.sin(3 * f.t), 0.00012);
    near(f.totalKe + f.springPe, 0.405, 0.0001);
  }
});
test('事件驱动 · 受时变力、撤力、正碰、粘连一起受力', () => {
  const force = (on, fx) => [{ on, fx, fy: 0 }];
  const p = plan(
    [obj('A', 0), obj('B', 2)],
    [],
    [
      { label: '推力停止', seconds: 1, forces: force('A', '6*t') }, // x=1, v=3
      {
        label: 'A 碰 B',
        seconds: 1,
        until: { kind: 'contact', a: 'A', b: 'B', axis: 'x', e: 0, stick: true },
      },
      { label: '共同加速', seconds: 1, forces: force('B', 2) },
    ],
  );
  const sim = runWebSimulation(makeForceProgramScene(p));
  const hit = sim.events[1],
    end = sim.frames.at(-1);
  near(hit.t, 1 + 0.8 / 3);
  near(sim.frames.find((f) => f.t === hit.beforeT).totalMomentumX, 3);
  near(sim.frames.find((f) => f.t === hit.t).bodies.B.vel[0], 1.5);
  near(end.bodies.A.vel[0], 2.5);
  near(end.bodies.B.vel[0], 2.5);
});
test('过零终止 · 空中阻力与速度有关，飞到顶点', () => {
  const p = plan(
    [{ ...obj('A', 0), axis: 'xy', y: 1, vy: 10 }],
    [],
    [
      {
        label: '到达最高点',
        seconds: 3,
        forces: [{ on: 'A', fx: 0, fy: '-A.vy' }],
        until: { kind: 'crossing', value: 'A.vy', direction: 'falling' },
      },
    ],
  );
  const sim = runWebSimulation(makeForceProgramScene(p));
  near(sim.events[0].t, Math.log(2));
  near(sim.frames.at(-1).bodies.A.pos[1], 1 + 10 - 10 * Math.log(2));
});
test('拒绝不存在的触发、未声明的穿透与非法表达式', () => {
  const corrupt = (forces) =>
    plan([obj('A', 0, 8), obj('B', 1)], [], [{ label: '结束', seconds: 1, forces }]);
  assert.throws(() => forceProgramTimeline(corrupt([])), /穿透/);
  assert.throws(() => forceProgramTimeline(corrupt([{ on: 'A', fx: 'B.zz', fy: 0 }])), /表达式/);
  const p = plan(
    [obj('A', 0)],
    [],
    [
      {
        label: '到达终点',
        seconds: 1,
        until: { kind: 'crossing', direction: 'rising', value: 'A.x-3' },
      },
    ],
  );
  assert.throws(() => forceProgramTimeline(p), /未发生/);
  near(compileScalar('-2^2+2^3^2', [])(0, []), 508);
  assert.throws(() => compileScalar('globalThis.process.exit()', []), /表达式/);
});
test('自编弹簧把 fixed 当成端点名时，可找回唯一的固定支点', async (t) => {
  const { authorPhysicsScene } = await import('../src/server/ai/physics-author.ts');
  const text = '轻弹簧左端固定，A 在水平面做简谐运动。';
  const model = plan(
    [{ ...obj('wall', 0), axis: 'fixed' }, obj('A', 2.3)],
    [{ a: 'fixed', b: 'A', length: 2, k: 4 }],
    [{ label: '观察', seconds: 1 }],
  );
  mockVision(
    t,
    { text, model },
    {
      matches: true,
      reason: '符合初始位置',
      checks: [{ id: 'A', at: 0, quantity: 'x', expected: 2.3 }],
    },
  );
  const { result } = await authorPhysicsScene(text, '按图连接弹簧');
  assert.equal(result.spec.mechanism.springs[0].a, 'wall');
  near(runWebSimulation(result.spec).frames.at(-1).bodies.A.vel[0], -0.6 * Math.sin(2));
  assert.equal(fetch.mock.callCount(), 2);
});

const live = { skip: process.env.ZHIXU_TEST_LIVE_PHYSICS !== '1' };
for (const [name, text, verify] of [
  [
    '两固定端的复合弹簧',
    '水平无摩擦直导轨上，一只 1 kg 的滑块，左、右各用一根轻弹簧分别连到固定的两堵墙。两弹簧劲度系数为 3 N/m 和 6 N/m，平衡时两弹簧均为原长 2 m。将滑块从平衡位置向右拉开 0.30 m 后静止释放。请模拟释放后 1 秒的运动，求该时刻的速度。',
    (spec, sim) => {
      assert.equal(spec.mechanism.springs.length, 2);
      const b = Object.values(sim.frames.at(-1).bodies).find((b) => b.mass > 0);
      near(b.vel[0], -0.9 * Math.sin(3), 0.001);
    },
  ],
  [
    '非恒力、撤力、相撞的组合',
    '光滑水平面上质量各为 1 kg 的两辆小车 A 和 B 初始都静止，A 在左，两车接触面间的初始空隙为 1.8 m。令 t 为从开始计时起的秒数，头 1 s 内对 A 施加向右的力 F=6t N，随后撤去。A 撞上 B 后粘在一起，此后观察 1 秒。求碰撞时刻和共同速度。',
    (spec, sim) => {
      const hit = sim.events.find((e) => e.beforeT !== undefined);
      near(hit.t, 1 + 0.8 / 3, 0.002);
      Object.values(sim.frames.at(-1).bodies)
        .filter((b) => b.mass > 0)
        .forEach((b) => near(b.vel[0], 1.5, 0.001));
    },
  ],
]) {
  test('实时 AI 自编 · ' + name, live, async () => {
    const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
    const { spec } = await generatePhysicsScene({
      title: '自主学题',
      text,
      conditions: [],
      questions: [],
      uncertainties: [],
    });
    assert.equal(spec.mechanism?.kind, 'force_program');
    verify(spec, runWebSimulation(spec));
  });
}
