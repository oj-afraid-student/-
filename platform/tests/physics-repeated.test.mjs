import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mockVision } from './helpers/physics-vision.mjs';
import { wallLines, beltLines, repeatedPhoto } from './helpers/repeated-photos.mjs';
const { physicsStudioExample } = await import('../src/features/physics/studio-examples.ts');
const { wallBoardTimeline, makeWallBoardScene } =
  await import('../src/features/physics/wall-board.ts');
const { returnBeltTimeline, makeReturnBeltScene } =
  await import('../src/features/physics/return-belt.ts');
const { applyPhysicsParameters, physicsSceneSchema } =
  await import('../src/features/physics/scene-spec.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const { readRepeated } = await import('../src/server/ai/physics-repeated.ts');
const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { simulatePhysicsScene } = await import('../src/server/physics/sim-client.ts');
const { authorPhysicsScene } = await import('../src/server/ai/physics-author.ts');
const close = (a, b, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
const problem = (text, questions = ['分析运动过程。']) => ({
  title: '物理题',
  text,
  conditions: [],
  questions,
  uncertainties: [],
});
const wall = physicsStudioExample('pendulum-board').spec;
const belt = physicsStudioExample('return-belt').spec;
const cases = [
  [wallLines, wall, 8],
  [beltLines, belt, 5],
];
function verifyModel(actual, expected) {
  assert.equal(actual.mechanism.kind, expected.mechanism.kind);
  assert.deepEqual(
    JSON.parse(JSON.stringify(actual.mechanism)),
    JSON.parse(JSON.stringify(expected.mechanism)),
  );
  assert.ok(runWebSimulation(actual).frames.length > 100);
}

test('从学题页带入文字、分离的小问、下标与公式时直接建模，避免自编重试', async (t) => {
  mockVision(t);
  for (const [lines, spec, end] of cases) {
    const stem = lines.slice(0, end).join('\n');
    for (const input of [
      stem,
      stem
        .replace('m₁', 'm_{1}')
        .replace('m₀', 'm_{0}')
        .replaceAll('kg', '\\,\\mathrm{kg}')
        .replace('μ', '\\mu')
        .replace('l=', '\\ell='),
    ]) {
      const generated = await generatePhysicsScene(
        problem(input, lines.slice(end)),
        'data:image/jpeg;base64,/9j/test',
      );
      verifyModel(generated.spec, spec);
      assert.equal((await simulatePhysicsScene(generated.spec)).engine, 'web-fallback');
    }
  }
  for (const id of ['pendulum-board', 'return-belt']) {
    const preset = physicsStudioExample(id);
    verifyModel((await generatePhysicsScene(preset.problem)).spec, preset.spec);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('可动悬点下摆与碰后摆动，始终保持绳长，逐帧核对能量与冲量', () => {
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    const spec = makeWallBoardScene({ ...wall.mechanism, wallSide: side });
    const { frames, events } = runWebSimulation(spec);
    const before = frames.find((f) => f.t === events[0].beforeT);
    const after = frames.find((f) => f.t === events[0].afterT);
    close(before.bodies.A.vel[0], -6 * sign);
    close(before.bodies.C.vel[0], 1.5 * sign);
    close(after.bodies.C.pos[0] - frames[0].bodies.C.pos[0], sign * 0.45);
    close(after.bodies.A.vel[0], 2 * sign);
    close(after.bodies.B.vel[0], -4 * sign);
    close(after.bodies.C.vel[0], 1.5 * sign);
    close(before.totalKe, after.totalKe);
    let heat = 0;
    for (const f of frames) {
      const { A, B, C, Q, P } = f.bodies;
      close(Math.hypot(A.pos[0] - C.pos[0], A.pos[1] - C.pos[1]), 2.25);
      close(f.totalPe + f.totalKe + f.frictionHeat, 22.5);
      if (f.t < events[1].t) close(f.totalMomentumX, 0);
      const width = spec.bodies.find((b) => b.id === 'Q').length;
      assert.ok(sign * (Q.pos[0] - P.pos[0]) >= width / 2 + 0.05 - 1e-8);
      assert.ok(Math.abs(Q.pos[0] - B.pos[0]) < width / 2);
      assert.ok(f.frictionHeat >= heat - 1e-8);
      heat = f.frictionHeat;
    }
    close(heat, 16);
  }
});

test('由碰撞次数反推距离，给定距离再正向求事件，不强制静止', () => {
  for (const n of [1, 2, 3, 4, 5, 7, 10]) {
    const spec = applyPhysicsParameters(wall, { count: n });
    const m = wallBoardTimeline(spec.mechanism);
    close(m.gap, 1 / (2 * n * n));
    close(m.duration - m.pend.impact, 2);
    const direct = wallBoardTimeline({ ...wall.mechanism, gap: m.gap });
    assert.equal(direct.hits, n);
    close(direct.sample(direct.duration).B[2], 0);
    close(direct.sample(direct.duration).Q[2], 0);
    for (const e of direct.events.filter((e) => e.label.includes('撞 P'))) {
      const pre = direct.sample(e.beforeT),
        post = direct.sample(e.afterT);
      close(pre.Q[2], -post.Q[2], 2e-6);
      close(pre.B[2], post.B[2], 2e-6);
    }
  }
  const largeGap = wallBoardTimeline({ ...wall.mechanism, gap: 1.2 });
  assert.equal(largeGap.hits, 1);
  close(largeGap.sample(largeGap.duration).Q[2], 4 / 9);
  assert.throws(() => wallBoardTimeline({ ...wall.mechanism, boardMass: 1 }), /重/);
});
test('仅给木板上的初速也可独立求解，多组质量、初速和摩擦因数均能回代', () => {
  for (const b of [0.5, 1, 2])
    for (const speed of [2, 3, 5])
      for (const friction of [0.15, 0.25, 0.6])
        for (const count of [1, 2, 5]) {
          const p = {
            ...wall.mechanism,
            entry: { kind: 'speed', speed },
            massB: b,
            boardMass: 3,
            friction,
            count,
          };
          const m = wallBoardTimeline(p);
          close(m.gap, (b * speed ** 2) / (8 * 3 * friction * p.gravity * count ** 2));
          const f = runWebSimulation(makeWallBoardScene({ ...p, gap: m.gap })).frames.at(-1);
          close(f.frictionHeat, (b * speed ** 2) / 2);
          close(f.totalKe, 0);
        }
});
test('曲面下滑后反向折返并重复碰撞，每次脱锁前 A 已回到静止平衡位置', () => {
  for (let count = 1; count <= 5; count++) {
    const spec = applyPhysicsParameters(belt, { count });
    const m = returnBeltTimeline(spec.mechanism);
    const { frames, events } = runWebSimulation(spec);
    const at = (t) => frames.find((f) => f.t === t);
    close(m.firstStop, 4 / 9);
    assert.equal(m.hits.length, count);
    const collisions = events.filter((e) => e.beforeT !== undefined);
    assert.equal(collisions.length, count);
    for (let i = 0; i < count; i++) {
      const { beforeT, afterT } = collisions[i];
      const pre = at(beforeT),
        post = at(afterT);
      close(pre.bodies.A.vel[0], 0);
      close(pre.bodies.B.vel[0], -4 / 3 ** i);
      close(post.bodies.B.vel[0], 4 / 3 ** (i + 1));
      close(post.bodies.A.vel[0], -8 / 3 ** (i + 1));
      close(pre.totalMomentumX, post.totalMomentumX);
      close(pre.totalKe, post.totalKe);
      assert.equal(post.springLocked, false);
      assert.equal(pre.springLocked, false);
      if (i > 0)
        assert.ok(frames.some((f) => f.t > m.hits[i - 1].t && f.t < beforeT && f.springLocked));
    }
    if (count >= 2) {
      const turn = at(events.find((e) => e.label.includes('折返')).t);
      close(turn.bodies.B.pos[0], 4 / 9);
      close(turn.bodies.B.vel[0], 0);
      assert.ok(frames.filter((f) => f.t > m.hits[0].t).every((f) => f.bodies.B.pos[0] < 1));
    }
    for (const f of frames) {
      const { A, B } = f.bodies;
      assert.ok(B.pos[0] - A.pos[0] >= m.size - 1e-8);
      if (f.springLocked) {
        close(A.vel[0], 0);
        close(f.springPe, 0);
      }
      if (f.t < m.events[0].t) close(f.totalKe + f.totalPe, 10);
    }
  }
});
test('其他参数会进入追上带速、上曲面返回等分支，弹簧来不及锁定时拒绝套用静止碰撞', () => {
  const slow = returnBeltTimeline({ ...belt.mechanism, beltSpeed: 0.5 });
  close(slow.hits[1].before, 0.5);
  assert.equal(slow.geometric, false);
  const back = returnBeltTimeline({ ...belt.mechanism, length: 0.2 });
  assert.ok(back.events.some((e) => e.label.includes('曲面折返点')));
  close(back.hits[1].before, back.hits[0].after);
  const constant = returnBeltTimeline({ ...belt.mechanism, entry: { kind: 'speed', speed: 2 } });
  close(constant.hits[0].before, 2);
  assert.throws(() => makeReturnBeltScene({ ...belt.mechanism, stiffness: 1 }), /尚未回到/);
  const tie = returnBeltTimeline({
    ...belt.mechanism,
    entry: { kind: 'speed', speed: 6 },
    length: 1,
    beltSpeed: 6,
  });
  close(tie.firstStop, 1);
  close(tie.hits[1].before, 2);
});
test('OCR 字形与单位容错，缺读数或矛盾条件不套预设', () => {
  const source = wallLines.join('');
  const variant = readRepeated(
    source.replace('m₀ = 1kg', 'mo = 750g').replace('2.25m', '165cm').replace('μ', '口'),
  );
  close(variant.entry.massA, 0.75);
  close(variant.entry.length, 1.65);
  assert.equal(readRepeated(source.replace('m₀ = 1kg', '未知质量')), null);
  const line = beltLines.join('');
  close(readRepeated(line.replace('l=1.0m', '1=85cm')).length, 0.85);
  assert.equal(readRepeated(line.replace('l=1.0m', '带长未知')), null);
  assert.equal(readRepeated(line.replace('逆时针', '顺时针')), null);
  assert.equal(readRepeated(line.replace('对心弹性碰撞', '完全非弹性碰撞')), null);
});
test('模型主动提出自编或普通单段模型时，从转录恢复两道题的完整过程', async (t) => {
  mockVision(
    t,
    { text: wallLines.join(''), model: { kind: 'compose' } },
    { text: beltLines.join(''), model: { kind: 'other' } },
  );
  for (const [, spec] of cases)
    verifyModel(
      (await generatePhysicsScene(problem(''), 'data:image/jpeg;base64,/9j/test')).spec,
      spec,
    );
  assert.equal(fetch.mock.callCount(), 2);
});
test('通用自编可修复水平面基准与固定支点显示质量，保留独立复核', async (t) => {
  const obj = (id, axis, mass, x) => ({
    id,
    label: id,
    axis,
    mass,
    x,
    y: 0,
    size: 0.4,
    shape: 'block',
  });
  const candidate = {
    text: '水平面上匀速运动',
    model: {
      kind: 'force_program',
      title: '运动',
      gravity: 10,
      bodies: [{ ...obj('A', 'x', 2, 0), vx: 1 }, obj('P', 'fixed', 0, 4)],
      stages: [{ label: '结束', seconds: 1 }],
    },
  };
  mockVision(t, candidate, {
    matches: true,
    reason: '匀速',
    checks: [{ id: 'A', quantity: 'x', at: 'end', expected: 1 }],
  });
  const generated = await authorPhysicsScene('水平面上匀速运动', '');
  const spec = physicsSceneSchema.parse(generated.result.spec);
  close(spec.bodies[0].position[1], 0.2);
  close(runWebSimulation(spec).frames.at(-1).bodies.A.pos[0], 1);
  assert.equal(fetch.mock.callCount(), 2);
});
for (const [lines, spec] of cases)
  test(
    '本地重排题图端到端生成 ' + spec.title,
    { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
    async (t) => {
      mockVision(t);
      for (const [width, quality] of [
        [1080, 85],
        [920, 65],
        [800, 79],
        [720, 62],
        [1080, 48],
      ]) {
        const photo = await repeatedPhoto(lines, width, quality);
        const result = await generatePhysicsScene(problem(''), photo);
        verifyModel(result.spec, spec);
      }
      assert.equal(fetch.mock.callCount(), 0);
    },
  );

test('自编方案的动态物体缺少质量时仍须拒绝，不能用固定支点的显示质量替代', async (t) => {
  const bad = {
    text: '物块在水平面运动',
    model: {
      kind: 'force_program',
      title: '运动',
      gravity: 10,
      bodies: [
        { id: 'A', axis: 'x', label: '滑块', shape: 'block', mass: 0, x: 0, y: 0, size: 0.5 },
      ],
      stages: [{ seconds: 1, label: '结束' }],
    },
  };
  mockVision(t, bad, bad, bad);
  assert.ok((await authorPhysicsScene('水平面上运动', '')).missing);
});
test('在线自编失败时独立解析符号量，碰撞质量比可以调节，不能引入选项中的系数', async (t) => {
  const bad = { text: '运动', model: { kind: 'force_program', bodies: [], stages: [] } };
  const plan = { text: '运动', model: { kind: 'compose' } };
  mockVision(t, plan, plan, bad, bad, bad);
  const { spec } = await generatePhysicsScene(
    problem('运动的球 A 与光滑水平面上静止的球 B 弹性碰撞。下列说法正确的是 A.质量为 10kg'),
  );
  assert.equal(fetch.mock.callCount(), 5);
  const updated = applyPhysicsParameters(spec, { massRatio: 3 });
  const f = runWebSimulation(updated).frames.at(-1);
  close(f.bodies.A.vel[0], -0.5);
  close(f.bodies.B.vel[0], 0.5);
});
test('符号量的连续碰撞、图上入带方位、分数恢复系数和冲量的通用读取', async () => {
  const { localObservations } = await import('../src/server/ai/physics-local.ts');
  const { makeMechanismScene } = await import('../src/features/physics/mechanisms.ts');
  const scene = async (text) => runWebSimulation(makeMechanismScene(await localObservations(text)));
  const chain = await scene(
    '光滑水平面上三个弹性球在同一直线上静止，mA=2m，mC=8m。A以初速度v向B运动，要使C碰后速率最大。',
  );
  close(chain.frames[0].bodies.B.mass, 4);
  close(chain.frames.at(-1).totalKe, chain.frames[0].totalKe);
  const mirrored = await scene(
    '图示带轮从左到右为BA，水平。水平传送带顺时针转动，带速为2m/s，长4m，滑块从A端以3m/s滑上传送带，摩擦因数为0.25，g=10m/s²。',
  );
  close(mirrored.frames[0].bodies.m.vel[0], -3);
  const english = await scene(
    'Two spheres A and B of masses 1 kg and 3 kg respectively move towards each other with velocities 2 m/s and 1 m/s. The coefficient of restitution is 1/3. Find the velocities after the collision.',
  );
  const f = english.frames.at(-1);
  close(f.totalMomentumX, -1);
  close(f.bodies.B.vel[0] - f.bodies.A.vel[0], 1);
  assert.equal(
    await localObservations(
      'Two spheres A and B of masses 1 kg and 3 kg respectively move towards each other with velocities 2 m/s and 1 m/s. The coefficient of restitution is , find the velocities after the collision.',
    ),
    null,
  );
});
