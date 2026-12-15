import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mockVision } from './helpers/physics-vision.mjs';
import { lines, pendulumPhoto } from './helpers/pendulum-photo.mjs';
const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { pendulumTimeline } = await import('../src/features/physics/string-pendulum.ts');
const { readPendulum } = await import('../src/server/ai/physics-pendulum.ts');
const { physicsStudioExample } = await import('../src/features/physics/studio-examples.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const { applyPhysicsParameters, physicsSceneSchema } =
  await import('../src/features/physics/scene-spec.ts');
const { displayPose } = await import('../src/features/physics/track-geometry.ts');
const { authorPhysicsScene } = await import('../src/server/ai/physics-author.ts');
const { forceProgramTimeline } = await import('../src/features/physics/force-program.ts');
const text = lines.join('');
const problem = (text) => ({
  text,
  title: '力学',
  conditions: [],
  questions: [],
  uncertainties: [],
});
const preset = physicsStudioExample('pendulum-cart').spec;
const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
const sample = (sim, t) => sim.frames.find((f) => f.t === t);
test('固定悬点、撤球、随车圆弧和离轨回落，学题页题干重复生成不请求通用模型', async (t) => {
  mockVision(t);
  for (const description of [
    text,
    text.replace('m₀', 'mo').replace('μ=', 'u=').replace('1.8m', '180cm').replace('0.5kg', '500g'),
    text.replace('m₀', 'm').replace('O 等高', '0 等高'),
    text.replace('m₀', 'm_{0}').replace('μ', '\\mu'),
  ]) {
    const { spec } = await generatePhysicsScene(problem(description));
    assert.deepEqual(spec.mechanism, preset.mechanism);
    assert.equal(spec.preview, undefined);
  }
  assert.equal(fetch.mock.callCount(), 0);
  const sim = runWebSimulation(preset);
  const [hit, removed, entry, exit, peak, back] = sim.events;
  const before = sample(sim, hit.beforeT),
    after = sample(sim, hit.afterT);
  near(before.bodies.bob.vel[0], 6);
  near(after.bodies.bob.vel[0], -2);
  near(after.bodies.block.vel[0], 4);
  near(after.totalKe, 9);
  near(before.totalMomentumX, after.totalMomentumX);
  assert.equal(sample(sim, removed.t).bodies.bob, undefined);
  near(sample(sim, entry.t).frictionHeat, 2);
  near(sample(sim, exit.t).bodies.block.pos[1], 0.25);
  near(sample(sim, peak.t).bodies.block.pos[1], 0.4);
  near(sample(sim, back.t).bodies.block.pos[1], 0.25);
  near(sim.frames.at(-1).frictionHeat, 4);
  const body = (id) => preset.bodies.find((b) => b.id === id);
  for (const f of sim.frames) {
    const { bob, O, cart, block } = f.bodies;
    if (bob) {
      near(Math.hypot(bob.pos[0] - O.pos[0], bob.pos[1] - O.pos[1]), 1.8);
      const at = (id) => displayPose(preset, body(id), f.bodies[id].pos).pos;
      const a = at('O'),
        b = at('bob');
      near(Math.hypot(a[0] - b[0], a[1] - b[1]), 1.8);
      near(f.totalKe + f.totalPe, 9);
    } else {
      near(f.totalMomentumX, 4);
      near(f.totalKe + f.totalPe + f.frictionHeat, 8);
      if (f.t > exit.t && f.t < back.t) {
        near(block.pos[0] - cart.pos[0], 1.125);
        near(cart.vel[0], 1);
      }
    }
  }
});
test('摩擦导致提前共速、弧内折返、离轨，及镜像图与更正后的质量', async (t) => {
  mockVision(t);
  for (const [mu, outcome] of [
    [0.4, /共速/],
    [0.2, /折返/],
    [0.1, /飞出/],
    [0, /飞出/],
  ]) {
    const tuned = applyPhysicsParameters(preset, { friction: mu });
    const sim = runWebSimulation(tuned);
    assert.ok(sim.events.some((e) => outcome.test(e.label)));
    if (mu === 0.4) {
      assert.ok(!sim.events.some((e) => /圆弧/.test(e.label)));
      near(sim.frames.at(-1).frictionHeat, 6);
    }
    if (mu === 0.2) near(Math.max(...sim.frames.map((f) => f.bodies.block.pos[1])), 0.2);
  }
  const { spec } = await generatePhysicsScene({
    ...problem(text.replace('最左端', '最右端')),
    supplements: [{ text: '更正小球质量 m=0.6kg，L=1.25m', evidence: '用户更正' }],
  });
  assert.equal(spec.mechanism.bobMass, 0.6);
  assert.equal(spec.mechanism.length, 1.25);
  const sim = runWebSimulation(spec);
  near(sample(sim, sim.events[0].beforeT).bodies.bob.vel[0], -5);
  near(sample(sim, sim.events[0].afterT).bodies.block.vel[0], -3.75);
});
test('纯符号保持比例和联动，漏读参数时给出标明假设的可调演示', async (t) => {
  mockVision(t);
  const { spec } = await generatePhysicsScene(
    problem(
      '轻绳长 L，质量为 m 的小球与 O 等高释放，到最低点与质量为 2m 的物块弹性碰撞。移走小球，重力加速度为g。',
    ),
  );
  assert.deepEqual(spec.symbols.map((s) => s.name).sort(), ['L', 'g', 'm']);
  const tuned = applyPhysicsParameters(spec, { 'symbol.m': 1.5, 'symbol.L': 1.8 });
  near(tuned.mechanism.bobMass, 1.5);
  near(tuned.mechanism.hit.blockMass, 3);
  near(tuned.mechanism.length, 1.8);
  const missing = await generatePhysicsScene(
    problem(text.replace('L=1.8m', '见图').replace('μ=0.1', '未知')),
  );
  assert.match(missing.spec.preview, /绳长/);
  assert.match(missing.spec.preview, /摩擦因数/);
  assert.ok(runWebSimulation(missing.spec).frames.length > 10);
});
test('固定悬点单摆计算完整周期，不抢占可动悬点；粘连约束只演示碰前', async (t) => {
  mockVision(t);
  const { spec } = await generatePhysicsScene(
    problem(
      '质量为1kg的小球用一根长为1.8m的轻绳悬挂于O点，绳与竖直方向夹角为60°，由静止释放，g取10m/s²。',
    ),
  );
  near(spec.mechanism.length, 1.8);
  near(spec.mechanism.angleDeg, 60);
  const sim = runWebSimulation(spec);
  near(sample(sim, sim.events[0].t).bodies.bob.vel[0], Math.sqrt(18));
  for (const f of sim.frames) near(f.totalKe + f.totalPe, 9);
  near(sim.frames[0].bodies.bob.pos[0], sim.frames.at(-1).bodies.bob.pos[0]);
  assert.equal(
    readPendulum('小球用轻绳与光滑水平杆上的滑块相连，摆到最低点与木块发生弹性碰撞'),
    null,
  );
  const joined = await generatePhysicsScene(problem(text.replace('弹性碰撞', '完全非弹性碰撞')));
  assert.match(joined.spec.preview, /仅演示碰撞前/);
  assert.equal(runWebSimulation(joined.spec).events.length, 1);
});
test('视觉模型提出错误方案时优先使用转录中的绳摆约束', async (t) => {
  mockVision(t, { text, model: { kind: 'compose' } });
  const { spec } = await generatePhysicsScene(problem('见图，求碰前速度'));
  assert.deepEqual(spec.mechanism, preset.mechanism);
  assert.equal(fetch.mock.callCount(), 1);
});
for (const width of [1080, 840])
  test(
    '重排题图直接生成 · ' + width,
    { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
    async (t) => {
      mockVision(t);
      const { spec } = await generatePhysicsScene(problem(''), await pendulumPhoto(width));
      assert.deepEqual(spec.mechanism, preset.mechanism);
      assert.equal(fetch.mock.callCount(), 0);
    },
  );
const obj = (id, x, vx) => ({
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
const draft = {
  text: 'A在水平面上匀速运动',
  model: {
    kind: 'force_program',
    title: '匀速',
    summary: '说明'.repeat(240),
    gravity: 10,
    bodies: [obj('A', 0, 1)],
    springs: [],
    stages: [{ seconds: 1, label: '结束', forces: [] }],
  },
};
for (const [name, review] of [
  ['缺读数', { matches: true, reason: '题意一致' }],
  ['格式错误', { result: 'ok' }],
  ['服务中断', new Response('不可用', { status: 402 })],
])
  test('复核' + name + '保留已算出的运动，标出未复核', async (t) => {
    mockVision(t, draft, review);
    const { result } = await authorPhysicsScene(draft.text, '');
    assert.match(result.spec.preview, /复核未完成/);
    near(runWebSimulation(result.spec).frames.at(-1).bodies.A.pos[0], 1);
  });
test('通用运动遇到后段穿透仅给出有效前段，严格调用仍拒绝，序列化后可以重播', async (t) => {
  const model = { ...draft.model, bodies: [obj('A', 0, 1), obj('B', 1, 0)] };
  assert.throws(() => forceProgramTimeline(model), /穿透/);
  mockVision(t, { text: '两块接近', model });
  const { result } = await authorPhysicsScene('两块接近', '');
  assert.match(result.spec.preview, /部分演示/);
  assert.equal(result.spec.partial, true);
  const sim = runWebSimulation(physicsSceneSchema.parse(JSON.parse(JSON.stringify(result.spec))));
  near(sim.frames.at(-1).t, 0.8);
  assert.ok(sim.frames.every((f) => f.bodies.B.pos[0] - f.bodies.A.pos[0] >= 0.2 - 1e-7));
  assert.ok(!sim.events.some((e) => e.label === '结束'));
});
test('明确复核失败或读数矛盾仍请求修正', async (t) => {
  mockVision(
    t,
    draft,
    { matches: false, reason: '方向相反' },
    draft,
    { matches: true, reason: '方向', checks: [{ at: 1, id: 'A', quantity: 'x', expected: 2 }] },
    draft,
    { matches: true, reason: '一致', checks: [{ at: 1, id: 'A', quantity: 'x', expected: 1 }] },
  );
  const { result } = await authorPhysicsScene(draft.text, '');
  assert.equal(fetch.mock.callCount(), 6);
  assert.equal(result.spec.preview, undefined);
});

test('绳长、摆角、三种质量、半径、摩擦因数共 2187 组，包含比帧间隔更短的圆弧运动', () => {
  let count = 0;
  const p = preset.mechanism;
  function check(length, angleDeg, bobMass, blockMass, cartMass, radius, friction) {
    const model = {
      ...p,
      length,
      angleDeg,
      bobMass,
      hit: { ...p.hit, blockMass, cart: { ...p.hit.cart, cartMass, radius, friction } },
    };
    const m = pendulumTimeline(model);
    assert.ok(m.duration > m.bottom && m.duration <= 20 + 1e-8);
    const energy = (blockMass * m.target ** 2) / 2;
    const checkAt = (t) => {
      const { block: b, cart: c } = m.sample(t);
      assert.ok([...b, ...c].every(Number.isFinite));
      const e =
        blockMass * ((b[2] ** 2 + b[3] ** 2) / 2 + model.gravity * b[1]) +
        (cartMass * c[2] ** 2) / 2 +
        m.readings(t).frictionHeat;
      near(e, energy, 1e-7 * Math.max(energy, 1));
      near(blockMass * b[2] + cartMass * c[2], blockMass * m.target);
    };
    let last = m.bottom;
    for (const e of m.events) {
      assert.ok(e.t >= last);
      checkAt((e.t + last) / 2);
      checkAt(e.t);
      last = e.t;
    }
    for (let i = 1; i <= 10; i++) checkAt(m.bottom + ((m.duration - m.bottom) * i) / 10);
    count++;
  }
  for (const L of [0.2, 1.8, 4])
    for (const angle of [5, 45, 90])
      for (const m of [0.05, 0.5, 4])
        for (const b of [0.05, 1, 5])
          for (const M of [0.1, 3, 8])
            for (const R of [0.05, 0.25, 2])
              for (const mu of [0, 0.1, 1]) check(L, angle, m, b, M, R, mu);
  assert.equal(count, 2187);
});

test('长 L 的轻绳与三物体符号比例联动，按用户输入的长度建模', async (t) => {
  mockVision(t);
  const { spec } = await generatePhysicsScene(
    problem(
      '质量 M=3m 的小车置于光滑水平面，左端为粗糙水平轨道，水平段长 s，右端是半径 R 的光滑圆弧，质量 m₀=2m 的物块静止在左端。质量为 m 的小球用长为 L 的轻绳悬挂于 O，将小球拉至与 O 等高，从静止释放，到最低点与物块弹性碰撞，碰后撤去小球，动摩擦因数为 μ，重力加速度为 g。',
    ),
  );
  assert.equal(spec.preview, undefined);
  const updated = applyPhysicsParameters(spec, {
    'symbol.m': 1.5,
    'symbol.L': 1.8,
    'symbol.μ': 0.15,
  });
  near(updated.mechanism.length, 1.8);
  near(updated.mechanism.bobMass, 1.5);
  near(updated.mechanism.hit.blockMass, 3);
  near(updated.mechanism.hit.cart.cartMass, 4.5);
  near(updated.mechanism.hit.cart.friction, 0.15);
  const sim = runWebSimulation(updated);
  near(sample(sim, sim.events[0].beforeT).bodies.bob.vel[0], 6);
});
