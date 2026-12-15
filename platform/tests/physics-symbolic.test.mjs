import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mockVision } from './helpers/physics-vision.mjs';
import { lines, arcPhoto } from './helpers/arc-plank-photo.mjs';
const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { recognizeStudyProblem } = await import('../src/server/ai/recognition.ts');
const { mergeDiagramReview } = await import('../src/server/ai/diagram-review.ts');
const { readSymbolic } = await import('../src/server/ai/physics-symbolic.ts');
const { physicsStudioExample } = await import('../src/features/physics/studio-examples.ts');
const { resolveSymbols } = await import('../src/features/physics/symbolic-plan.ts');
const { arcPlankTimeline } = await import('../src/features/physics/arc-plank.ts');
const { applyPhysicsParameters, physicsSceneSchema } =
  await import('../src/features/physics/scene-spec.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const { simulatePhysicsScene } = await import('../src/server/physics/sim-client.ts');
const problem = (text, questions = []) => ({
  title: '力学题',
  text,
  conditions: [],
  questions,
  uncertainties: [],
});
const stem = lines.slice(0, 5).join('');
const preset = physicsStudioExample('arc-plank-spring');
const close = (x, y, e = 1e-6) => assert.ok(Math.abs(x - y) <= e, x + ' vs ' + y);
const names = (spec) => spec.symbols?.map((s) => s.name);

// The study page sends the same observation three ways after diagram review.
// Carry it through the real recognition and review parsers before simulation.
const study = {
  ...problem(lines.join(''), lines.slice(5)),
  conditions: ['圆弧的半径为 R', '长木板的质量为 m', 'BC = CD = R', '重力加速度为 g'],
  diagram: [{ claim: 'Q 位于 B 点', source: 'label', evidence: '图中 B 点有标记 Q 的小方块' }],
};
const review = {
  additions: [
    {
      kind: 'geometric',
      source: 'label',
      resolves: [],
      text: 'P 沿 A 点上方竖直虚线下落，虚线连接 P 与 A 点，并标注距离 R',
      evidence: '图左侧 P 到 A 的竖直虚线旁标有 R',
    },
  ],
  questions: [],
};

test('学题页识别、图示复核、任务转交和重复生成，自动补充不会禁用本地建模', async (t) => {
  mockVision(t, study, review);
  const photo = await arcPhoto();
  const recognized = await recognizeStudyProblem('', photo);
  assert.equal(recognized.supplements.length, 1);
  assert.ok(recognized.conditions.includes(recognized.supplements[0].text));
  const transfer = JSON.stringify({ problem: recognized, photo });
  for (let i = 0; i < 3; i++) {
    const input = JSON.parse(transfer);
    const r = await generatePhysicsScene(input.problem, input.photo);
    assert.equal(r.source, 'template');
    assert.deepEqual(r.spec.mechanism, preset.spec.mechanism);
    assert.deepEqual(names(r.spec), ['m', 'R', 'g']);
    const sim = await simulatePhysicsScene(r.spec);
    close(Math.max(...sim.frames.map((f) => f.springPe)), 7.5);
    assert.equal(JSON.stringify(input), transfer);
  }
  assert.equal(fetch.mock.callCount(), 2);
});

test('图示补充与用户更正并存，兼容在线模型的 type 字段并保留用户指定的半径', async (t) => {
  const input = mergeDiagramReview(study, review);
  input.supplements.push({ text: '更正为 R=1.6m', evidence: '学生核对后的半径' });
  mockVision(t, {
    text: stem,
    model: {
      type: 'arc_plank_spring',
      boardMass: 'm',
      massP: 'm',
      massQ: 'm',
      radius: 'R',
      drop: 'R',
      bc: 'R',
      cd: 'R',
      gravity: 'g',
      stop: 'second_C',
      stiffness: null,
      friction: null,
      representative: true,
    },
  });
  const r = await generatePhysicsScene(input);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(r.source, 'ai');
  assert.deepEqual(names(r.spec), ['m', 'g']);
  for (const key of ['radius', 'drop', 'bc', 'cd']) close(r.spec.mechanism[key], 1.6);
  close(Math.max(...runWebSimulation(r.spec).frames.map((f) => f.springPe)), 12);
});

test('模型字段别名不能覆盖已有 kind，也不能绕过终态校验', async (t) => {
  const { kind, ...values } = preset.spec.mechanism;
  mockVision(
    t,
    { text: stem, model: { ...values, kind: 'other', type: kind } },
    { text: stem, model: { ...values, stop: 'first_C', type: kind } },
  );
  const input = { ...study, supplements: [{ text: '复核末态', evidence: '学生备注' }] };
  await assert.rejects(
    generatePhysicsScene(input),
    (e) => e.status === 422 && /第二次/.test(e.message),
  );
  assert.equal(fetch.mock.callCount(), 2);
});

test('纯符号文字、学题页分开的小问、LaTeX 与照片转录走同一模型，保留原符号', async (t) => {
  mockVision(t, { text: lines.join(''), model: { kind: 'compose' } });
  for (const input of [
    problem(stem, lines.slice(5)),
    preset.problem,
    problem(stem.replaceAll(' m', ' $m$').replaceAll(' R', ' \\mathrm{R}')),
  ]) {
    const r = await generatePhysicsScene(input);
    assert.equal(r.source, 'template');
    assert.match(r.verification, /符号/);
    assert.deepEqual(r.spec.mechanism, preset.spec.mechanism);
    assert.deepEqual(names(r.spec), ['m', 'R', 'g']);
    assert.doesNotMatch(r.recognizedText, /1 kg|10 m\/s/);
    assert.equal(
      (await simulatePhysicsScene(physicsSceneSchema.parse(r.spec))).engine,
      'web-fallback',
    );
  }
  assert.equal(fetch.mock.callCount(), 0);
  const r = await generatePhysicsScene(problem(''), 'data:image/jpeg;base64,/9j/test');
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(r.spec.mechanism, preset.spec.mechanism);
});

test('缩放 27 组 m、R、g，核对水平质心、弧线、各次能量变化、摩擦热和弹簧势能', () => {
  for (const m of [0.5, 1, 2])
    for (const R of [0.5, 1, 2])
      for (const g of [5, 10, 20]) {
        const spec = applyPhysicsParameters(preset.spec, {
          'symbol.m': m,
          'symbol.R': R,
          'symbol.g': g,
        });
        assert.equal(physicsSceneSchema.safeParse(spec).success, true);
        const model = spec.mechanism;
        const traj = arcPlankTimeline(model);
        const { frames, events } = runWebSimulation(spec);
        const E = m * g * R;
        for (const key of ['boardMass', 'massP', 'massQ']) close(model[key], m);
        for (const key of ['drop', 'radius', 'bc', 'cd']) close(model[key], R);
        close(traj.friction, 3 / 8);
        close(traj.loss, E / 2);
        const frame = (t) => frames.find((f) => f.t === t);
        const impact = events.find((e) => e.beforeT != null);
        const before = frame(impact.beforeT),
          after = frame(impact.afterT);
        const start = frames[0].bodies.board.pos[0];
        const bottom = frame(events[1].t);
        close(bottom.bodies.board.pos[0] - start, -R / 2);
        close(bottom.bodies.P.pos[0], -R / 2);
        close(before.bodies.board.pos[0] - start, -R, 1e-5);
        close(before.totalKe - after.totalKe, E / 2);
        close(frame(events.find((e) => e.label.includes('最短')).t).springPe, (3 * E) / 4);
        let heat = 0;
        for (const f of frames) {
          close(f.totalMomentumX, 0);
          const { P, Q, board } = f.bodies;
          const B = board.pos[0] - start;
          close(P.pos[0] + Q.pos[0] + B, -R);
          if (f.t < impact.t) {
            close(Q.pos[0], 0);
            close(Q.vel[0], 0);
          } else {
            close(P.pos[0], Q.pos[0]);
            close(P.vel[0], Q.vel[0]);
          }
          if (f.t >= events[0].t && f.t <= events[1].t)
            close(Math.hypot(P.pos[0] - B, P.pos[1] - R), R);
          assert.ok(f.frictionHeat >= heat - 1e-7);
          heat = f.frictionHeat;
          close(f.totalKe + f.totalPe + f.springPe + heat, f.t < impact.t ? 2 * E : 1.5 * E, 5e-6);
        }
        const last = frames.at(-1);
        close(last.totalKe, 0);
        close(last.bodies.P.pos[0] - last.bodies.board.pos[0] + start, R);
        close(heat, 1.5 * E);
      }
});

test('额外已知量优先，单位转换，变式 BC 与下落高度不要求等于 R，改变弹簧只影响压缩量与时长', async () => {
  const { spec } = await generatePhysicsScene(
    problem(
      stem.replace('BC = CD = R', 'BC = 2R，CD = R').replace('上方 R 处', '上方 2R 处') +
        '给定 R=60cm，g=9.8m/s²。',
    ),
  );
  assert.deepEqual(names(spec), ['m']);
  const p = spec.mechanism;
  close(p.radius, 0.6);
  close(p.bc, 1.2);
  close(p.drop, 1.2);
  close(p.gravity, 9.8);
  const a = arcPlankTimeline({ ...p, stiffness: 100 }),
    b = arcPlankTimeline({ ...p, stiffness: 400 });
  assert.notEqual(a.duration, b.duration);
  close(a.compression, 2 * b.compression);
  close(a.energy, b.energy);
  const hit = a.events.find((e) => e.beforeT != null);
  assert.ok(hit.t < a.events.find((e) => e.label.includes('第一次')).t);
  assert.throws(() => arcPlankTimeline({ ...p, friction: 0.01 }), /动摩擦/);
  assert.throws(() => arcPlankTimeline({ ...p, boardMass: 0.25 }), /粗糙段/);
  assert.equal(readSymbolic(stem.replace('第二次', '第一次')), null);
  assert.equal(readSymbolic(stem.replace('BC = CD = R', 'BC = R')), null);
  assert.equal(readSymbolic(stem.replace('粘在一起', '不粘在一起')), null);
  await assert.rejects(
    generatePhysicsScene(problem(stem + '其中 μ=0.5。')),
    (e) => e.status === 422 || /摩擦/.test(e.message),
  );
});

test('同一通道解析平抛、弹性碰撞、板块滑动。字母改变时保留倍数和下标', async (t) => {
  mockVision(t);
  const cases = [
    ['质量为m的小球从高度h以初速度v₀水平抛出，重力加速度为g，求落地速度。', 'straight_flight'],
    [
      '光滑水平面上质量为m的小球A以速度v_0向右运动，与静止的质量为2m的小球B发生弹性正碰。',
      'line_impacts',
    ],
    [
      '质量为m的滑块以初速度v0从左端滑上静止的质量为M的足够长木板，地面光滑，动摩擦因数为μ，M=3m，重力加速度为g。',
      'free_plank',
    ],
  ];
  for (const [text, kind] of cases) {
    const { spec } = await generatePhysicsScene(problem(text));
    assert.equal(spec.mechanism.kind, kind);
    const updated = applyPhysicsParameters(spec, { 'symbol.m': 1.5, 'symbol.v0': 3 });
    const model = updated.mechanism;
    const end = runWebSimulation(updated).frames.at(-1);
    if (kind === 'line_impacts') {
      close(model.objects[0].mass, 1.5);
      close(model.objects[1].mass, 3);
      close(end.bodies.A.vel[0], -1);
      close(end.bodies.B.vel[0], 2);
    } else if (kind === 'free_plank') {
      close(model.boardMass, 4.5);
      close(end.bodies.m.vel[0], 0.75);
      close(end.bodies.M.vel[0], 0.75);
    } else {
      close(model.mass, 1.5);
      close(model.speed, 3);
      close(end.t, Math.sqrt((2 * model.landingDrop) / model.gravity));
    }
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('规划器第一次以缺数字拒绝，重试保留基符号、显式质量比、速度与重力实测值', async (t) => {
  const text = '两球质量为m和M，M=3m，以长为L的轻杆连接，上球从竖直位置偏转后下落。g=9.8 m/s²。';
  mockVision(
    t,
    { text, model: { kind: 'incomplete', missing: '未给m和L的具体数值' } },
    {
      text,
      model: { kind: 'rod_fall', upperMass: 'm', lowerMass: 'M', length: 'L', gravity: 'g' },
    },
  );
  const { spec } = await generatePhysicsScene(problem(text));
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(names(spec), ['m', 'L']);
  const changed = applyPhysicsParameters(spec, { 'symbol.m': 1.4, 'symbol.L': 1.8 });
  close(changed.gravity, 9.8);
  close(changed.mechanism.lowerMass, 4.2);
  close(changed.mechanism.length, 1.8);
  assert.ok(runWebSimulation(changed).frames.length > 50);
});

test('独立量支持正负、比例和已知值，补充条件优先。不执行表达式，不把选项和未知量用作读数', async (t) => {
  const raw = {
    mass: 'm/2',
    boardMass: 'M',
    velocity: '-2v0',
    gravity: 'g',
    length: 'R',
    friction: null,
  };
  const r = resolveSymbols(raw, 'm=500g，M=2m，v₀=2m/s，g=10m/s²，长度为R。选项 A. R=100m');
  assert.deepEqual(r.model, {
    mass: 0.25,
    boardMass: 1,
    velocity: -4,
    gravity: 10,
    length: 1,
    friction: null,
  });
  assert.deepEqual(
    r.symbols.map((s) => s.name),
    ['R'],
  );
  assert.equal(resolveSymbols({ mass: 'm' }, '未知质量。选项 A. m=10kg').model.mass, 'm');
  assert.equal(resolveSymbols({ mass: 'm;throw(1)' }, '质量m').symbols.length, 0);
  assert.equal(resolveSymbols({ mass: 'M' }, 'M=m，m=M').model.mass, 'M');
  mockVision(t, {
    text: stem,
    model: {
      kind: 'arc_plank_spring',
      boardMass: 'm',
      massP: 'm',
      massQ: 'm',
      radius: 'R',
      bc: 'R',
      cd: 'R',
      drop: 'R',
      gravity: 'g',
      stop: 'second_C',
    },
  });
  const { spec } = await generatePhysicsScene({
    ...problem(stem),
    supplements: [{ text: '更正为 R=1.6m', evidence: '确认半径' }],
  });
  close(spec.mechanism.radius, 1.6);
  close(spec.mechanism.drop, 1.6);
  assert.deepEqual(names(spec), ['m', 'g']);
});

test(
  '重排符号题图的本地 OCR、联动建模和能量计算',
  { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
  async (t) => {
    mockVision(t);
    for (const [w, q] of [
      [948, 82],
      [1080, 78],
      [840, 75],
      [720, 62],
      [948, 48],
    ]) {
      const { spec } = await generatePhysicsScene(problem(''), await arcPhoto(w, q));
      assert.deepEqual(spec.mechanism, preset.spec.mechanism);
      assert.deepEqual(names(spec), ['m', 'R', 'g']);
      const max = Math.max(...runWebSimulation(spec).frames.map((f) => f.springPe));
      close(max, 7.5);
    }
    assert.equal(fetch.mock.callCount(), 0);
  },
);

test('题号与米数不当作符号。代表初速不够上坡时自动重选，实测长度、重力和倾角不变', async (t) => {
  const { hasSymbolicData } = await import('../src/server/ai/physics-symbolic.ts');
  assert.equal(hasSymbolicData('第3题，质量为2kg，长度为2m，初速度为4m/s。'), false);
  const text = '质量为m的小物块以初速度v₀沿长4m、倾角30°的光滑斜面向右上滑，到达顶端。g=10m/s²。';
  const model = {
    kind: 'straight_flight',
    shape: 'block',
    mass: 'm',
    gravity: 'g',
    speed: 'v0',
    angleDeg: 30,
    direction: 'right',
    segments: [{ length: 4, friction: 0, appliedForce: 0 }],
    landingDrop: null,
  };
  mockVision(t, { text, model });
  const { spec } = await generatePhysicsScene(problem(text));
  assert.deepEqual(names(spec), ['m', 'v0']);
  const p = spec.mechanism;
  assert.ok(p.speed ** 2 >= 40);
  close(p.gravity, 10);
  close(p.angleDeg, 30);
  close(p.segments[0].length, 4);
  close(runWebSimulation(spec).frames.at(-1).totalKe, (p.speed ** 2 - 40) / 2);
  assert.equal(fetch.mock.callCount(), 1);
});
