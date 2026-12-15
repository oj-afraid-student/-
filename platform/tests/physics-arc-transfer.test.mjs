import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mockVision } from './helpers/physics-vision.mjs';
import { lines, transferPhoto } from './helpers/arc-transfer-photo.mjs';

const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { readArcTransfer } = await import('../src/server/ai/physics-arc-transfer.ts');
const { arcTransferTimeline } = await import('../src/features/physics/arc-transfer.ts');
const { physicsStudioExample } = await import('../src/features/physics/studio-examples.ts');
const { applyPhysicsParameters, physicsSceneSchema } =
  await import('../src/features/physics/scene-spec.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');

const preset = physicsStudioExample('arc-transfer').spec;
const text = lines.join('');
const problem = (text) => ({
  title: '第1题',
  text,
  questions: [],
  conditions: [],
  uncertainties: [],
});
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);

test('弹簧、弹性正碰与可动圆弧，反推弹性势能，核对分离速度及首次入弧压力', async (t) => {
  mockVision(t);
  const { spec } = await generatePhysicsScene(problem(text));
  assert.deepEqual(spec.mechanism, preset.mechanism);
  assert.deepEqual(
    spec.parameters.map((p) => p.id),
    ['symbol.m', 'symbol.R', 'symbol.g'],
  );
  assert.equal(spec.preview, undefined);
  assert.ok(!spec.partial);
  const sim = runWebSimulation(physicsSceneSchema.parse(JSON.parse(JSON.stringify(spec))));
  const at = (t) => sim.frames.find((f) => f.t === t);
  const [release, hit, enter, peak, end] = sim.events;
  const start = at(0),
    before = at(hit.beforeT),
    after = at(hit.afterT),
    top = at(peak.t),
    last = at(end.t);
  near(start.springPe, (45 / 32) * 10);
  near(start.totalKe, 0);
  near(at(release.t).springPe, 0);
  near(before.bodies.A.vel[0], 3.75);
  near(before.totalKe, after.totalKe);
  near(after.bodies.A.vel[0], 1.25);
  near(after.bodies.B.vel[0], 5);
  near(at(enter.t).trackNormal, 35);
  near(top.bodies.B.pos[1], 1);
  near(top.bodies.B.vel[0], 1);
  near(top.bodies.C.vel[0], 1);
  near(top.bodies.B.vel[1], 0);
  near(top.trackNormal, 0);
  assert.equal(last, sim.frames.at(-1));
  near(last.bodies.B.vel[0], -3);
  near(last.bodies.C.vel[0], 2);
  near(last.bodies.B.pos[1], 0);
  for (const f of sim.frames) {
    const { A, B, C } = f.bodies;
    near(f.totalKe + f.totalPe + f.springPe, 14.0625);
    if (f.t >= release.t) near(f.totalMomentumX, 7.5);
    assert.ok(B.pos[0] - A.pos[0] >= 0.17 - 1e-6);
    if (f.t < enter.t) assert.equal(f.trackNormal, undefined);
    else {
      const x = B.pos[0] - C.pos[0],
        y = B.pos[1] - 1;
      near(Math.hypot(x, y), 1);
      near(x * (B.vel[0] - C.vel[0]) + y * B.vel[1], 0);
      near(
        f.trackNormal,
        ((B.vel[0] - C.vel[0]) ** 2 + B.vel[1] ** 2 - 10 * y) / (1 + (x * x) / 4),
      );
    }
  }
  const tuned = applyPhysicsParameters(spec, { 'symbol.m': 1.5, 'symbol.R': 0.8, 'symbol.g': 9.8 });
  assert.deepEqual(
    tuned.bodies.map((b) => b.mass),
    [3, 1.5, 6],
  );
  const updated = arcTransferTimeline(tuned.mechanism);
  near(updated.pressure, 3.5 * 1.5 * 9.8);
  near(updated.energy, (45 / 32) * 1.5 * 9.8 * 0.8);
  near(updated.exitSpeed, 3 * Math.sqrt((9.8 * 0.8) / 10));
  assert.equal(fetch.mock.callCount(), 0);
});

test('数值更正、不同质量比、无弹簧及单物体滑上圆弧', async (t) => {
  mockVision(t);
  const { spec } = await generatePhysicsScene({
    ...problem(text),
    supplements: [{ text: '更正 m=500g，R=50cm，g=9.8m/s²', evidence: '更正' }],
  });
  assert.deepEqual(
    spec.bodies.map((b) => b.mass),
    [1, 0.5, 2],
  );
  near(spec.mechanism.radius, 0.5);
  near(spec.gravity, 9.8);
  for (const { id, min, max } of spec.parameters) {
    for (const v of [min, max]) {
      const changed = applyPhysicsParameters(spec, { [id]: v });
      const { frames } = runWebSimulation(physicsSceneSchema.parse(changed));
      assert.ok(frames.length > 1 && Number.isFinite(frames.at(-1).totalKe));
    }
  }
  const check = (s) => readArcTransfer(s).model;
  const direct = check(
    '质量为2 kg 的滑块以初速度 4 m/s 冲上可自由移动的光滑圆弧体，圆弧体质量为 3 kg，半径为 1 m，g=10m/s²。',
  );
  assert.deepEqual(
    [direct.massA, direct.massB, direct.arcMass, direct.spring],
    [null, 2, 3, false],
  );
  assert.deepEqual(direct.entry, { kind: 'speed', speed: 4 });
  const energy = check(
    '小球A和B质量分别为3kg、2kg，由轻弹簧储能12 J发射 A，A、B弹性正碰，滑上质量为4kg的可动圆弧体C，半径R=0.5m，取g=10m/s²。',
  );
  assert.deepEqual([energy.massA, energy.massB, energy.arcMass], [3, 2, 4]);
  assert.deepEqual(energy.entry, { kind: 'energy', energy: 12 });
  const mirror = check(
    '质量为 m，速度为 v 的小球沿水平面向左冲上质量为 M，半径为 R 的光滑圆弧体，重力加速度为 g。',
  );
  assert.equal(mirror.direction, 'left');
  assert.ok(arcTransferTimeline(mirror).sample(0).B[2] < 0);
  assert.deepEqual(
    check(
      '小球A、B质量分别为m、2m，圆弧体质量为4m，半径R，g=10，A与B弹性碰撞，B在圆弧体上上升的最大高度为50cm。',
    ).entry,
    { kind: 'rise', height: 0.5 },
  );
  const missing = await generatePhysicsScene(
    problem('小球A与小球B发生弹性碰撞，B滑上可动圆弧体，恰好到达最高点。'),
  );
  assert.match(missing.spec.preview, /质量取演示值/);
  assert.equal(fetch.mock.callCount(), 0);
  for (const other of [
    '完全非弹性碰撞',
    '单摆',
    '动摩擦因数',
    '固定的四分之一圆弧',
    '半圆轨道',
    '圆弧轨道固定',
  ])
    assert.equal(readArcTransfer(other + text), null);
});

test('直接转录和自编方案的二次转录可在错误草稿之前恢复物理过程', async (t) => {
  mockVision(
    t,
    { text, model: { kind: 'compose' } },
    { text: '弹簧', model: { kind: 'compose' } },
    {
      text,
      model: { kind: 'force_program', bodies: [], springs: [{ a: 'fixed', b: 'A' }], stages: [] },
    },
  );
  for (let i = 0; i < 2; i++) {
    const { spec } = await generatePhysicsScene(problem('见题图，求弹性势能、分离速率与压力'));
    assert.deepEqual(spec.mechanism, preset.mechanism);
  }
  assert.equal(fetch.mock.callCount(), 3);
});

test('入射、弧内折返、临界到顶和飞出可动弧面，验证动量和能量', () => {
  let count = 0;
  for (const massA of [null, 0.5, 2, 4])
    for (const massB of [0.5, 1, 2])
      for (const arcMass of [1, 3, 4])
        for (const radius of [0.3, 1, 1.5])
          for (const direction of ['left', 'right'])
            for (const ratio of [0.5, 1, 1.2]) {
              const p = { ...preset.mechanism, massA, massB, arcMass, radius, direction };
              const top = arcTransferTimeline(p);
              const m =
                ratio === 1
                  ? top
                  : arcTransferTimeline({
                      ...p,
                      entry: { kind: 'speed', speed: ratio * top.initial },
                    });
              assert.equal(m.flight, ratio > 1);
              assert.equal(m.end, m.duration);
              const sign = direction === 'right' ? 1 : -1;
              const { B, C } = m.sample(m.peak);
              near(B[1], Math.min(1, ratio ** 2) * radius);
              near(B[2], C[2]);
              near(B[3], Math.sqrt(2 * p.gravity * radius * Math.max(0, ratio * ratio - 1)));
              for (const t of [m.hit, m.enter, (m.enter + m.peak) / 2, m.peak, m.end]) {
                const objects = Object.values(m.sample(t));
                const masses = massA ? [arcMass, massA, massB] : [arcMass, massB];
                near(
                  objects.reduce((v, s, i) => v + s[2] * masses[i], 0),
                  sign * (massA ?? massB) * m.initial,
                );
                near(
                  objects.reduce(
                    (e, s, i) => e + ((s[2] ** 2 + s[3] ** 2) / 2 + p.gravity * s[1]) * masses[i],
                    0,
                  ),
                  m.energy,
                );
              }
              count++;
            }
  assert.equal(count, 648);
});

for (const width of [680, 800, 1000, 1240])
  test(
    '重排图经本地识别生成可动圆弧 · ' + width,
    { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
    async (t) => {
      mockVision(t);
      const { spec } = await generatePhysicsScene(problem(''), await transferPhoto(width));
      assert.deepEqual(spec.mechanism, preset.mechanism);
      assert.deepEqual(spec.symbols, preset.symbols);
      assert.equal(fetch.mock.callCount(), 0);
    },
  );

test(
  '学题页只有简略题干且远程模型不可用时，从题图恢复物理过程，保留订正值',
  { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
  async (t) => {
    mockVision(t, new Response('', { status: 402 }));
    const { spec } = await generatePhysicsScene(
      {
        ...problem('如图所示，已知装置静止在光滑水平面上。求初始的弹性势能及分离速度。'),
        supplements: [{ text: '将重力加速度改为 g=9.8 m/s²', evidence: '更正' }],
      },
      await transferPhoto(),
    );
    assert.deepEqual(spec.mechanism, { ...preset.mechanism, gravity: 9.8 });
    assert.deepEqual(
      spec.symbols.map((s) => s.name),
      ['m', 'R'],
    );
    assert.equal(fetch.mock.callCount(), 1);
  },
);

test('识别服务给出可动圆弧模型时也能通过正常规划入口', async (t) => {
  mockVision(t, {
    text: '发射后两物体弹性正碰，后者在活动曲轨上与轨道达到最高点共速。',
    model: preset.mechanism,
  });
  const { spec } = await generatePhysicsScene(problem('按图还原装置的运动过程。'));
  assert.deepEqual(spec.mechanism, preset.mechanism);
  assert.equal(fetch.mock.callCount(), 1);
});

test('只有最后一次转录能识别出装置时，保留注明假设的演示', async (t) => {
  mockVision(
    t,
    { text: '如图', model: { kind: 'compose' } },
    {
      text: '弹簧发射小球 A，A 和小球 B 发生弹性碰撞，B 在可动圆弧体 C 上恰好到达最高点。',
      missing: '没有足够信息使用通用刚体方案',
    },
  );
  const { spec } = await generatePhysicsScene(problem('求首次分离时的速率。'));
  assert.equal(spec.mechanism.kind, 'arc_transfer');
  assert.match(spec.preview, /质量取演示值/);
  assert.equal(fetch.mock.callCount(), 2);
});
