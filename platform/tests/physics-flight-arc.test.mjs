import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mockVision } from './helpers/physics-vision.mjs';
import { lines, flightPhoto } from './helpers/flight-arc-photo.mjs';

const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { readFlightArcImpact } = await import('../src/server/ai/physics-flight-arc.ts');
const { physicsStudioExample } = await import('../src/features/physics/studio-examples.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const { applyPhysicsParameters, physicsSceneSchema } =
  await import('../src/features/physics/scene-spec.ts');
const { flightArcImpactTimeline } = await import('../src/features/physics/flight-arc-impact.ts');
const preset = physicsStudioExample('flight-arc-impact').spec;
const text = lines.join('');
const problem = (text) => ({
  text,
  title: '第3题',
  questions: [],
  conditions: [],
  uncertainties: [],
});
const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);

test('两球弹性碰撞、反向平抛及临界过顶，逐帧核对动能、压力、速度和轨迹', async (t) => {
  mockVision(t);
  const { spec } = await generatePhysicsScene(problem(text));
  assert.deepEqual(spec.mechanism, preset.mechanism);
  assert.equal(spec.preview, undefined);
  assert.ok(!spec.partial);
  const sim = runWebSimulation(physicsSceneSchema.parse(JSON.parse(JSON.stringify(spec))));
  const at = (t) => sim.frames.find((f) => f.t === t);
  const byLabel = (match) => at(sim.events.find((e) => match.test(e.label)).t);
  const impact = sim.events[0];
  const before = at(impact.beforeT),
    after = at(impact.afterT);
  near(before.bodies.A.mass, 1);
  near(before.bodies.A.vel[0], 3);
  near(before.totalMomentumX, after.totalMomentumX);
  near(before.totalKe, after.totalKe);
  near(after.bodies.A.vel[0], -1);
  near(after.bodies.B.vel[0], 2);
  const entry = byLabel(/进入 D/),
    bottom = byLabel(/最低点/),
    last = sim.frames.at(-1);
  const takeoffA = byLabel(/A 离开平台/),
    takeoffB = byLabel(/B 离开平台/);
  near(last.t - takeoffA.t, 0.4);
  near(last.bodies.A.pos[0] - takeoffA.bodies.A.pos[0], -0.4);
  near(last.bodies.A.pos[1], 0);
  near(entry.t - takeoffB.t, Math.sqrt(3) / 5);
  near(entry.bodies.B.vel[0], 2);
  near(entry.bodies.B.vel[1], -2 * Math.sqrt(3));
  near(entry.bodies.B.pos[1], 0.2);
  near(entry.trackNormal, 90);
  near(bottom.bodies.B.pos[1], 0);
  near(bottom.trackNormal, 120);
  near(last.trackNormal, 0);
  near(last.bodies.B.pos[1], 0.8);
  near(last.bodies.B.vel[0], -2);
  for (const f of sim.frames) {
    near(f.totalKe + f.totalPe, 28.5);
    if (f.t < entry.t) {
      near(f.totalMomentumX, 3);
      assert.equal(f.trackNormal, undefined);
    } else {
      const { B, arc } = f.bodies;
      const dx = B.pos[0] - arc.pos[0],
        dy = B.pos[1] - arc.pos[1] - 0.4;
      near(Math.hypot(dx, dy), 0.4);
      near(dx * B.vel[0] + dy * B.vel[1], 0);
      near(f.trackNormal, 2 * ((B.vel[0] ** 2 + B.vel[1] ** 2) / 0.4 - (10 * dy) / 0.4));
    }
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('用户修改、镜像方向、OCR 与单位和小问分开转交', async (t) => {
  mockVision(t);
  for (const variant of [
    text.replace('θ', '0').replace('m₂', 'm_2'),
    text.replace('0.8m', '80cm').replace('0.4 m', '40 cm').replace('m₂=2 kg', 'm_B=2000 g'),
    text.replace('θ=60°', '\\theta=60^\\circ').replace('m₂', 'm_{2}'),
  ]) {
    const r = await generatePhysicsScene(problem(variant));
    assert.deepEqual(r.spec.mechanism, preset.mechanism);
  }
  const r = await generatePhysicsScene({
    ...problem(lines.slice(0, 3).join('').replace('向右', '向左').replace('左边缘', '右边缘')),
    conditions: lines.slice(3, 6),
    questions: lines.slice(6),
    supplements: [{ text: '更正 x=0.8m，R=0.5m，m₂=3kg', evidence: '补充条件' }],
  });
  const p = r.spec.mechanism;
  assert.equal(p.direction, 'left');
  near(p.radius, 0.5);
  near(p.massB, 3);
  const motion = flightArcImpactTimeline(p);
  near(motion.sample(motion.hit).A[2], 2);
  assert.ok(motion.sample(motion.entry).B[2] < 0);
  near(motion.pressure, 135);
  assert.equal(readFlightArcImpact(text.replace('弹性碰撞', '完全非弹性碰撞')), null);
  assert.equal(readFlightArcImpact(text.replace('恰好能通过', '可通过')), null);
});

test('直接提取及自编方案的第二次转录都可找回双轨迹', async (t) => {
  mockVision(
    t,
    { text, model: { kind: 'compose' } },
    { text: '平抛', model: { kind: 'compose' } },
    { text, model: { kind: 'force_program', bodies: [], stages: [] } },
  );
  const p = problem('见题图，求两球碰前碰后的速度');
  for (let i = 0; i < 2; i++)
    assert.deepEqual((await generatePhysicsScene(p)).spec.mechanism, preset.mechanism);
  assert.equal(fetch.mock.callCount(), 3);
});

test('缺读数时明确标出演示参数，纯符号通过滑块联动，不能将未知量当成已知量', async (t) => {
  mockVision(t);
  const missing = await generatePhysicsScene(problem(text.replace('θ=60°', '见图')));
  assert.match(missing.spec.preview, /入弧角/);
  const symbolic = text
    .replace('h=0.8m', 'h')
    .replace('x=0.4 m', 'x')
    .replace('m₂=2 kg', 'm₂')
    .replace('R=0.4 m', 'R')
    .replace('θ=60°', 'θ')
    .replace('g=10 m/s²', 'g');
  const { spec } = await generatePhysicsScene(problem(symbolic));
  assert.deepEqual(spec.symbols.map((s) => s.name).sort(), ['R', 'g', 'h', 'm2', 'x', 'θ']);
  const tuned = applyPhysicsParameters(spec, { 'symbol.m2': 1.5, 'symbol.θ': 60, 'symbol.h': 0.8 });
  near(tuned.mechanism.height, 0.8);
  near(flightArcImpactTimeline(tuned.mechanism).pressure, 67.5);
});

test('不同高度、落点、半径、入弧角、质量的 324 组反推结果可重新代入', () => {
  let count = 0;
  for (const height of [0.4, 0.8, 2])
    for (const distance of [0.2, 0.4, 1.5])
      for (const radius of [0.1, 0.4, 1.2])
        for (const angleDeg of [15, 45, 60, 85])
          for (const massB of [0.2, 2, 5]) {
            const p = applyPhysicsParameters(preset, {
              height,
              distance,
              radius,
              angleDeg,
              massB,
            }).mechanism;
            const m = flightArcImpactTimeline(p);
            const a = m.sample(m.hit).A[2],
              b = m.sample(m.hit).B[2];
            near(m.initial * m.massA, a * m.massA + b * massB);
            near(m.initial ** 2 * m.massA, a * a * m.massA + b * b * massB);
            near(-a * (m.finish - m.offA), distance);
            const entry = m.sample(m.entry).B;
            near(Math.atan2(-entry[3], entry[2]), (angleDeg * Math.PI) / 180);
            near(m.readings(m.finish).trackNormal, 0);
            near(m.sample(m.finish).B[2], -Math.sqrt(10 * radius));
            near(m.pressure, 30 * massB * (1 + Math.cos((angleDeg * Math.PI) / 180)));
            assert.equal(m.finish, m.duration);
            count++;
          }
  assert.equal(count, 324);
});

for (const width of [928, 750, 1080])
  test(
    '重排图直接生成，包含夹角被识别成数字零的情形 · ' + width,
    { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
    async (t) => {
      mockVision(t);
      const { spec } = await generatePhysicsScene(problem(''), await flightPhoto(width));
      assert.deepEqual(spec.mechanism, preset.mechanism);
      assert.equal(spec.preview, undefined);
      assert.equal(fetch.mock.callCount(), 0);
    },
  );
