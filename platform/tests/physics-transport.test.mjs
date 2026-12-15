import './helpers/server-loader.mjs';
import { mockVision } from './helpers/physics-vision.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { mechanismSchema } = await import('../src/features/physics/mechanism-schema.ts');
const { makeMechanismScene } = await import('../src/features/physics/mechanisms.ts');
const { applyPhysicsParameters, physicsSceneSchema } =
  await import('../src/features/physics/scene-spec.ts');
const { physicsStudioExample } = await import('../src/features/physics/studio-examples.ts');
const { beltTimeline } = await import('../src/features/physics/belt-motion.ts');
const { displayPose } = await import('../src/features/physics/track-geometry.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { simulatePhysicsScene } = await import('../src/server/physics/sim-client.ts');
const { readSpringBelt } = await import('../src/server/ai/physics-transport.ts');
const near = (a, b, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
const run = (p) => runWebSimulation(makeMechanismScene(mechanismSchema.parse(p)));
const base = physicsStudioExample('spring-belt').spec;
const text =
  '左端固定的轻弹簧处于压缩状态，弹性势能 Ep=4.5J，质量 m=1.0kg 的滑块静止于弹簧右端。光滑水平导轨AB右端与倾角θ=30°的传送带平滑连接，传送带长度 L=8.0m，传送带以恒定速率 v₀=8.0m/s 顺时针转动。解除锁定，滑块滑上传送带，并从传送带顶端滑离落至地面。动摩擦因数 μ=√3/2，重力加速度 g 取 10m/s²。';
const problem = (text) => ({
  title: '物理题',
  text,
  conditions: [],
  questions: ['求离带速度、电机额外消耗的电能及落点保持不变时弹性势能的最小值。'],
  uncertainties: [],
});
function verify(spec, tol = 1e-6) {
  assert.equal(spec.mechanism.kind, 'belt_motion');
  assert.equal(spec.mechanism.entry.kind, 'spring');
  assert.equal(spec.mechanism.direction, 'right');
  const b = beltTimeline(spec.mechanism);
  near(b.exit - b.start, 1.6, tol);
  near(b.exitSpeed, 7, tol);
  near(b.work, 96, tol);
  near(b.heat, 36, tol);
  near(b.minEnergy, 12, tol);
  near(b.maxEnergy, 132, tol);
  const sim = runWebSimulation(spec);
  const at = (t) => sim.frames.find((f) => f.t === t);
  near(sim.frames[0].springPe, 4.5);
  near(at(b.releaseTime).bodies.m.vel[0], 3);
  near(at(b.exit).bodies.m.vel[1], 3.5, tol);
  near(at(b.exit).bodies.m.pos[1], 4, tol);
  assert.ok(sim.frames.at(-1).t > b.exit);
  near(sim.frames.at(-1).bodies.m.pos[1], spec.ground.y);
  near(
    sim.frames.at(-1).totalKe + sim.frames.at(-1).totalPe,
    4.5 + sim.frames[0].totalPe + b.work - b.heat,
    tol,
  );
  assert.equal(sim.viserUrl, null);
}
test('完整题干和 LaTeX 分数均可直接建模，无需模型密钥', async () => {
  for (const input of [
    text,
    text.replace('√3/2', '\\frac{\\sqrt{3}}{2}'),
    physicsStudioExample('spring-belt').problem.text,
  ]) {
    assert.ok(readSpringBelt(input));
    const { spec, source } = await generatePhysicsScene(problem(input));
    assert.equal(source, 'template');
    verify(spec);
    assert.equal((await simulatePhysicsScene(spec)).engine, 'web-fallback');
  }
  assert.equal(readSpringBelt(text.replace('4.5J', '未知')), null);
  assert.equal(readSpringBelt(text + '滑块与第二个物体碰撞。'), null);
});
test('滑块只在弹簧恢复原长前受弹力，滑块姿态沿带面旋转', () => {
  const model = base.mechanism;
  const motion = beltTimeline({
    ...model,
    entry: { kind: 'spring', compression: 0.3, stiffness: 100, run: 1.5 },
  });
  near(motion.releaseTime, Math.PI / 20);
  near(motion.start - motion.releaseTime, 0.5);
  for (let i = 0; i < 21; i++) {
    const t = (motion.start * i) / 20;
    near(motion.springEnergy(t) + Math.hypot(...motion.sample(t).m.slice(2)) ** 2 / 2, 4.5);
  }
  const pose = displayPose(base, base.bodies[0], [Math.sqrt(3), 1, 0]);
  near(pose.rotation, Math.PI / 6);
  near(motion.springEnergy(motion.exit), 0);
  assert.throws(
    () =>
      beltTimeline({
        ...model,
        entry: { kind: 'spring', energy: 4.5, compression: 1, stiffness: 100 },
      }),
    /弹性势能/,
  );
});
test('势能滑块重算共速区间、落点和说明，超过上限后落点改变', () => {
  const positions = [11, 12, 24, 32, 80, 132, 135].map((energy) => {
    const spec = applyPhysicsParameters(base, { energy });
    const b = beltTimeline(spec.mechanism);
    const f = runWebSimulation(spec).frames.at(-1);
    near(f.totalKe, energy + b.work - b.heat);
    near(spec.parameters[0].value, energy);
    return f.bodies.m.pos[0];
  });
  assert.ok(positions[0] < positions[1] && positions[5] < positions[6]);
  for (let i = 2; i <= 5; i++) near(positions[i], positions[1]);
  near(base.mechanism.entry.energy, 4.5);
});
test('水平反向带先折返再共速，从入口离开；短带则直接滑出', () => {
  const p = physicsStudioExample('reverse-belt').spec.mechanism;
  const sim = run(p),
    f = sim.frames.at(-1);
  near(f.t, 3.125);
  near(f.bodies.m.pos[0], 0);
  near(f.bodies.m.vel[0], 2);
  near(run({ ...p, length: 1 }).frames.at(-1).bodies.m.vel[0], -Math.sqrt(5));
});
test('轻放后共速，陡坡瞬时共速后反向摩擦，正反镜像轨道', () => {
  const raw = {
    kind: 'belt_motion',
    angleDeg: 0,
    entry: { kind: 'speed', speed: 0 },
    length: 2,
    beltSpeed: 2,
    friction: 0.4,
    mass: 0.5,
    direction: 'right',
  };
  const sim = run(raw);
  near(sim.frames.at(-1).t, 1.25);
  for (const direction of ['left', 'right']) {
    const p = mechanismSchema.parse({
      ...raw,
      direction,
      angleDeg: -37,
      sinAngle: 0.6,
      length: 16,
      beltSpeed: 10,
      friction: 0.5,
    });
    const motion = beltTimeline(p);
    near(motion.exitSpeed, 12);
    near(motion.exit, 2);
    near(motion.heat, 12);
    near(motion.work, 0);
    near(motion.sample(2).m[0], direction === 'left' ? -12.8 : 12.8);
    near(motion.sample(2).m[1], -9.6);
  }
});
test('自由木板反推摩擦，检验临界长度、短板滑离和水平动量', () => {
  const p = {
    kind: 'free_plank',
    mass: 2,
    boardMass: 3,
    velocity: 5,
    boardVelocity: 0,
    length: 4.8,
    commonTime: 1.5,
  };
  const spec = makeMechanismScene(mechanismSchema.parse(p));
  assert.match(spec.conservationNotes.join(' '), /μ = 0.2/);
  const f = runWebSimulation(spec).frames.at(-1);
  near(f.bodies.M.vel[0], 2);
  near(f.bodies.m.vel[0], 2);
  const short = runWebSimulation(applyPhysicsParameters(spec, { velocity: 6 }));
  for (const frame of short.frames) near(frame.totalMomentumX, 12);
  const last = short.frames.at(-1);
  near(last.bodies.m.pos[0] - last.bodies.M.pos[0], 2.4);
  near(last.bodies.m.vel[0] - last.bodies.M.vel[0], 2);
  near(short.frames[0].totalKe - last.totalKe, 19.2);
  assert.throws(() => run({ ...p, length: 1 }), /板长不足/);
});
test('人船和可动斜面的水平质心不变，光滑斜面机械能守恒', () => {
  for (const id of ['person-boat', 'free-wedge']) {
    const spec = physicsStudioExample(id).spec;
    const frames = runWebSimulation(spec).frames;
    const massMoment = (f) => Object.values(f.bodies).reduce((s, b) => s + b.mass * b.pos[0], 0);
    for (const frame of frames) {
      near(frame.totalMomentumX, 0);
      near(massMoment(frame), massMoment(frames[0]));
      if (id === 'free-wedge') near(frame.totalKe + frame.totalPe, frames[0].totalPe);
    }
  }
  const boat = run({
    kind: 'relative_walk',
    mass: 60,
    direction: 'left',
    distance: 4,
    recoilDistance: 1,
  });
  near(boat.frames.at(-1).bodies.M.mass, 180);
  near(boat.frames.at(-1).bodies.M.pos[0], 1);
});
test('弹开反冲用释放能量、速度差、冲量及一侧速度得到相同结果', () => {
  for (const [kind, value] of [
    ['energy', 3],
    ['impulse', 2],
    ['relativeSpeed', 3],
    ['velocityA', 2],
    ['velocityB', 5],
  ]) {
    const sim = run({
      kind: 'separation',
      initialSpeed: 3,
      massA: 2,
      massB: 1,
      spring: true,
      release: { kind, value },
    });
    const last = sim.frames.at(-1);
    near(last.bodies.A.vel[0], 2);
    near(last.bodies.B.vel[0], 5);
    near(last.totalMomentumX, 9);
    near(last.totalKe - sim.frames[0].totalKe, 3);
  }
});
test('追碰可由任一物体的已知末速度或冲量反解，不用默认恢复系数', () => {
  const line = (impact) =>
    run({
      kind: 'line_impacts',
      objects: [
        { id: 'A', mass: 1, v: 6, x: 0 },
        { id: 'B', mass: 2, v: 3, x: 2 },
      ],
      impacts: [{ a: 'A', b: 'B', e: null, ...impact }],
    });
  for (const observed of [{ afterA: 2 }, { afterB: 5 }, { impulseMagnitude: 4 }]) {
    const f = line(observed).frames.at(-1);
    near(f.bodies.A.vel[0], 2);
    near(f.bodies.B.vel[0], 5);
  }
  assert.throws(() => line({ afterA: 1 }), /不一致/);
  assert.throws(() => line({ afterA: 2, impulseMagnitude: 3 }), /不一致/);
});
test('读图即使先返回无法表达，也能从转录量复原弹簧和斜带', async (t) => {
  mockVision(t, { text, model: { kind: 'other' } });
  const { spec } = await generatePhysicsScene(problem(''), 'data:image/jpeg;base64,/9j/test');
  verify(physicsSceneSchema.parse(spec));
});
test('图片漏掉冲量条件时，二次读数经物理校验后补入，不能使用默认恢复系数', async (t) => {
  mockVision(
    t,
    {
      text: '光滑水平面两球发生正碰',
      model: {
        kind: 'line_impacts',
        objects: [
          { id: 'A', mass: 1, x: 0, v: 4 },
          { id: 'B', mass: 3, x: 2, v: 2 },
        ],
        impacts: [{ a: 'A', b: 'B', e: null }],
      },
    },
    { evidence: '碰撞过程中冲量大小为2 N·s', impulseMagnitude: 2, afterA: null, afterB: null },
  );
  const { spec } = await generatePhysicsScene(problem(''), 'data:image/jpeg;base64,/9j/test');
  const f = runWebSimulation(spec).frames.at(-1);
  near(f.bodies.A.vel[0], 2);
  near(f.bodies.B.vel[0], 8 / 3);
});
test('碰撞题误选释放模型后，按直线碰撞协议重读', async (t) => {
  const statement = '小球以 5 m/s 撞上静止小球，发生弹性碰撞。';
  mockVision(
    t,
    {
      text: statement,
      model: {
        kind: 'separation',
        massA: 1,
        massB: 1,
        initialSpeed: 0,
        release: { kind: 'energy', value: 1 },
      },
    },
    {
      text: statement,
      model: {
        kind: 'line_impacts',
        objects: [
          { id: '甲', mass: 1, x: 0, v: 5 },
          { id: '乙', mass: 1, x: 2, v: 0 },
        ],
        impacts: [{ a: '甲', b: '乙', e: 1 }],
        alternateElastic: null,
      },
    },
  );
  const { spec } = await generatePhysicsScene(problem(statement));
  assert.equal(spec.mechanism.kind, 'line_impacts');
  near(runWebSimulation(spec).frames.at(-1).bodies['乙'].vel[0], 5);
});
async function reconstructedPhoto() {
  const { default: sharp } = await import('sharp');
  const lines = [
    '弹簧左端固定，弹性势能 Eₚ=4.5 J。右端放一静止滑块，质量 m=1.0 kg。',
    '光滑水平导轨 AB 右端与倾角 θ=30° 的传送带平滑连接。传送带长 8.0 m，',
    '带速为 8.0 m/s，顺时针转动。解除锁定后，滑块滑上传送带，从顶端滑离后落地。',
    '动摩擦因数 μ=√3/2，g 取 10 m/s²。求离带速度、电动机多消耗的电能及',
    '改变弹性势能而落点不变的最小弹性势能。',
  ];
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="440"><rect width="1080" height="440" fill="white"/><g font-family="Noto Serif CJK SC" font-size="24">' +
    lines.map((l, i) => '<text x="40" y="' + (45 + 43 * i) + '">' + l + '</text>').join('') +
    '<path d="M100 317v60h300l208 -120m-208 150 208 -120m-240 130h315 M100 364l10 -12 10 24 10 -24 10 24 10 -24 10 24 10 -24 10 12" stroke="black" fill="none" stroke-width="2"/><rect x="180" y="346" width="31" height="30"/><text x="104" y="404">A</text><text x="353" y="404">B</text><text x="476" y="399">θ</text></g></svg>';
  const image = await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
  return 'data:image/jpeg;base64,' + image.toString('base64');
}

test(
  '本地 OCR 在模型配置缺失时独立识别重排图并生成完整仿真',
  { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
  async (t) => {
    const key = process.env.ZHIXU_AI_API_KEY;
    delete process.env.ZHIXU_AI_API_KEY;
    t.after(() => {
      if (key !== undefined) process.env.ZHIXU_AI_API_KEY = key;
    });
    const { spec, source, recognizedText } = await generatePhysicsScene(
      problem(''),
      await reconstructedPhoto(),
    );
    assert.equal(source, 'template');
    assert.match(recognizedText, /4\.5/);
    verify(spec);
  },
);

test(
  '实测重排题图：根式、上倾传送带、滑块抛出',
  { skip: process.env.ZHIXU_TEST_LIVE_PHYSICS !== '1' },
  async () => {
    const { spec } = await generatePhysicsScene(problem(''), await reconstructedPhoto());
    verify(spec, 0.001);
  },
);
test('静摩擦上坡、滑动换向、端点共速和折返时的能量收支', () => {
  const seed = base.mechanism;
  for (const angleDeg of [-45, -15, 0, 15, 45]) {
    for (const speed of [1, 3, 7]) {
      for (const beltSpeed of [-2, 0, 3, 8]) {
        for (const friction of [0, 0.3, 0.8, 1.1]) {
          const p = {
            ...seed,
            entry: { kind: 'speed', speed },
            angleDeg,
            beltSpeed,
            friction,
            landingDrop: null,
            length: 3,
          };
          const b = beltTimeline(p);
          const [x, y, vx, vy] = b.sample(b.duration).m;
          assert.ok(Number.isFinite(x + y + vx + vy + b.duration));
          assert.ok(b.heat >= 0);
          near(
            p.mass * ((vx ** 2 + vy ** 2 - speed ** 2) / 2 + p.gravity * y),
            b.work - b.heat,
            1e-5,
          );
          for (let n = 0; n <= 20; n++) {
            const [px, py] = b.sample((b.duration * n) / 20).m;
            const s = px * b.dx + py * b.dy;
            assert.ok(s >= -1e-7 && s <= p.length + 1e-7);
          }
        }
      }
    }
  }
});
test('上坡带静摩擦做功但不发热，释放能量滑块的范围固定', () => {
  const p = applyPhysicsParameters(base, { energy: 32 });
  const b = beltTimeline(p.mechanism);
  near(b.heat, 0);
  near(b.work, 40);
  near(b.exitSpeed, 8);
  near(p.parameters[0].max, base.parameters[0].max);
  near(applyPhysicsParameters(p, { energy: 132 }).parameters[0].max, base.parameters[0].max);
  assert.throws(() => run({ ...p.mechanism, staticFriction: 0.3 }), /静摩擦/);
});
test('连续碰撞中可以用 AB 表示已经粘合的整体，仅限已粘连的物体', () => {
  const p = {
    kind: 'line_impacts',
    objects: [
      { id: 'A', mass: 1, x: 0, v: 6 },
      { id: 'B', mass: 1, x: 2, v: 0 },
      { id: 'C', mass: 1, x: 4, v: 0 },
    ],
    impacts: [
      { a: 'A', b: 'B', e: 0 },
      { a: 'AB', b: 'C', e: 1 },
    ],
  };
  const f = run(p).frames.at(-1);
  near(f.bodies.C.vel[0], 4);
  near(f.bodies.A.vel[0], 1);
  near(f.bodies.B.vel[0], 1);
  assert.throws(() => run({ ...p, impacts: [p.impacts[1]] }), /缺失/);
});
test('只读题干中的动量变化量，保持选项中的冲量和非恒力组合题独立', async () => {
  const { checkTransport, needsImpactReview } =
    await import('../src/server/ai/physics-transport.ts');
  const model = mechanismSchema.parse({
    kind: 'line_impacts',
    objects: [
      { id: 'A', mass: 1, x: 0, v: 6 },
      { id: 'B', mass: 2, x: 2, v: 3 },
    ],
    impacts: [{ a: 'A', b: 'B', e: null }],
  });
  checkTransport(model, '碰撞后，以下说法正确的是 A. 冲量为3 N·s');
  assert.equal(model.impacts[0].impulseMagnitude, undefined);
  checkTransport(model, '碰撞前后 A 的动量变化量为 −4 kg·m/s，下列说法正确的是 A. 冲量为3 N·s');
  near(model.impacts[0].impulseMagnitude, 4);
  assert.equal(needsImpactReview('separation', '水平面上发生弹性碰撞'), true);
  assert.equal(needsImpactReview('compose', '先施加变力，再与 B 碰撞'), false);
  assert.equal(needsImpactReview('separation', '两车由压缩弹簧弹开，分离后不再碰撞'), false);
});
test('传送带从上端进入，倾角、图中高端位置与转向分别确定', async () => {
  const { default: sharp } = await import('sharp');
  const { readBeltTilt } = await import('../src/server/ai/physics-belt-diagram.ts');
  const { checkTransport } = await import('../src/server/ai/physics-transport.ts');
  for (const highRight of [true, false]) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="410" height="240"><rect width="100%" height="100%" fill="white"/><path stroke="black" stroke-width="3" fill="none" d="' +
      (highRight ? 'M50 200 L300 40 M60 218 L310 58' : 'M40 40 L300 200 M30 58 L290 218') +
      '"/></svg>';
    const bytes = await sharp(Buffer.from(svg)).jpeg().toBuffer();
    const tilt = await readBeltTilt('data:image/jpeg;base64,' + bytes.toString('base64'), 37);
    assert.equal(tilt, highRight ? 'upRight' : 'upLeft');
    const p = {
      ...base.mechanism,
      angleDeg: 37,
      entry: { kind: 'speed', speed: 0 },
      landingDrop: null,
    };
    checkTransport(p, '在传送带上端 A 无初速释放物块，轮子顺时针转动。', tilt);
    near(p.angleDeg, -37);
    assert.equal(p.direction, highRight ? 'left' : 'right');
    near(p.beltSpeed, highRight ? -8 : 8);
  }
  const original = { ...base.mechanism, direction: 'left', angleDeg: -30, landingDrop: null };
  checkTransport(original, text);
  verify(makeMechanismScene(original));
});
test('符号题按代表质量、速度缩放冲量，允许中文物体名', async () => {
  const { checkTransport, needsMovingPlankReview } =
    await import('../src/server/ai/physics-transport.ts');
  const model = mechanismSchema.parse({
    kind: 'line_impacts',
    alternateElastic: null,
    objects: [
      { id: '绿球', mass: 2, x: 0, v: 8 },
      { id: '黄球', mass: 6, x: 3, v: 4 },
    ],
    impacts: [{ a: '绿球', b: '黄球', e: null }],
  });
  checkTransport(
    model,
    'A body of mass m moving with speed 4u. The magnitude of the impulse on B is 2mu.',
  );
  near(model.impacts[0].impulseMagnitude, 8);
  near(run(model).frames.at(-1).bodies['绿球'].vel[0], 4);
  assert.ok(needsMovingPlankReview('motion_stages', '光滑水平面上有平板小车，车长 8m。'));
  assert.ok(!needsMovingPlankReview('motion_stages', '平抛后经圆弧滑上光滑水平面上足够长的木板。'));
});
test('在线服务不可用时仍可从明确的动量、时间与摩擦条件建模，条件不全时不替换成参考题', async (t) => {
  const key = process.env.ZHIXU_AI_API_KEY;
  delete process.env.ZHIXU_AI_API_KEY;
  t.after(() => {
    if (key !== undefined) process.env.ZHIXU_AI_API_KEY = key;
  });
  const collision = await generatePhysicsScene(
    problem(
      '光滑水平面上A、B两球质量 mA=3kg,mB=6kg。动量均为12kg·m/s，运动中两球发生碰撞，A球动量变化量为−6kg·m/s。',
    ),
  );
  const last = runWebSimulation(collision.spec).frames.at(-1);
  near(last.bodies.A.vel[0], 2);
  near(last.bodies.B.vel[0], 3);
  const plank = await generatePhysicsScene(
    problem(
      '质量1kg的物块以4m/s滑上静止在光滑水平面上的木板，木板质量为3kg，长5m，物块滑行2s后相对木板静止。',
    ),
  );
  near(runWebSimulation(plank.spec).frames.at(-1).t, 2);
  await assert.rejects(
    generatePhysicsScene(problem('把一个物块放到传送带上，求速度。')),
    (error) => error.code === 'MODEL_CONFIG',
  );
});

test(
  '模拟在线模型 402，重新识别上下排版的根式分数并完成弹射、上带与离带',
  { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
  async (t) => {
    mockVision(t, new Response('', { status: 402 }));
    const { default: sharp } = await import('sharp');
    const lines = [
      '弹簧左端固定并锁定，弹性势能 Ep=4.5J。右端放一静止滑块，质量 m=1.0kg。',
      '滑块可沿光滑水平导轨 AB 向右加速。导轨与倾角 θ=30°的传送带底端平滑相连。',
      '传送带长度 L=8.0m，以 v₀=8.0m/s 顺时针转动。解除锁定，滑块被弹射到传送带上。',
      '滑块从传送带顶端滑离落到地面。滑块与传送带之间的动摩擦因数 μ=',
      '求离带速度、摩擦热和电机多消耗的电能。',
    ];
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="640"><rect width="1100" height="640" fill="white"/><g font-family="Noto Serif CJK SC" font-size="19">' +
      lines.map((l, i) => '<text x="66" y="' + (55 + 54 * i) + '">' + l + '</text>').join('') +
      '<text x="712" y="207">√3</text><line x1="710" x2="742" y1="211" y2="211" stroke="black" stroke-width="1.6"/><text x="719" y="231">2</text><text x="745" y="217">，重力加速度 g 取 10m/s²。</text></g><path d="M100 508v60h300l208 -120m-208 150 208 -120m-240 130h315 M100 555l10 -12 10 24 10 -24 10 24 10 -24 10 24 10 -24 10 12" stroke="black" fill="none" stroke-width="2"/><rect x="180" y="537" width="31" height="30"/></svg>';
    const img = await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();

    const { spec, source } = await generatePhysicsScene(
      problem(''),
      'data:image/jpeg;base64,' + img.toString('base64'),
    );
    assert.equal(source, 'template');
    verify(spec);
  },
);
