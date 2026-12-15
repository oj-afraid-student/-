import './helpers/server-loader.mjs';
import { mockVision } from './helpers/physics-vision.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { readCartArc } = await import('../src/server/ai/physics-cart-arc.ts');
const { applyPhysicsParameters } = await import('../src/features/physics/scene-spec.ts');
const { springCartArcTimeline } = await import('../src/features/physics/spring-cart-arc.ts');
const { physicsStudioExample } = await import('../src/features/physics/studio-examples.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const { displayPose } = await import('../src/features/physics/track-geometry.ts');
const { simulatePhysicsScene } = await import('../src/server/physics/sim-client.ts');
const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { authorPhysicsScene } = await import('../src/server/ai/physics-author.ts');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b);

const lines = [
  '11．如图所示，光滑轨道 abcd 固定竖直平面内，ab 水平，bcd 为半圆，圆弧轨道的半径 R=0.32m，在 b 处',
  '与 ab 相切。在直轨道 ab 上放着质量分别为 m_A=2kg、m_B=1kg 的物块 A、B（均可视为质点），用轻质细',
  '绳将 A、B 连接在一起，且 A、B 间夹着一根被压缩的轻质弹簧（未被拴接）。轨道左侧的光滑水平地面上',
  '停着一质量为 M、长 L=0.5m 的小车，小车上表面与 ab 等高。现将细绳剪断，与弹簧分开之后 A 向左滑上',
  '小车，B 向右滑动且恰好能冲到圆弧轨道的最高点 d 处。物块 A 与小车之间的动摩擦因数 μ=0.2，小车质',
  '量 M 满足 1kg≤M≤3.5kg，重力加速度 g 取 10m/s²。求',
  '（1）物块 B 运动到最低点 b 时对轨道的压力；',
  '（2）细绳剪断之前弹簧的弹性势能；',
  '（3）物块 A 在小车上滑动过程中产生的热量 Q（计算结果可含有 M）。',
];
const text = lines.join('');
const problem = (text) => ({
  title: '物理题',
  text,
  conditions: [],
  questions: ['求压力、初始弹性势能和热量。'],
  uncertainties: [],
});
const preset = physicsStudioExample('spring-cart-arc');
async function reflowedPhoto(width = 1080, quality = 85) {
  const { default: sharp } = await import('sharp');
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="590"><rect width="1080" height="590" fill="white"/><g font-family="Noto Serif CJK SC" font-size="18">' +
    lines.map((line, i) => '<text x="74" y="' + (47 + i * 43) + '">' + line + '</text>').join('') +
    '<path stroke="black" stroke-width="2" fill="none" d="M138 510h112v16h-112z M250 510h185a46 46 0 0 0 0 -92 M305 510v-27h24v27m23 0v-27h24v27m-47 -12 3 -7 4 14 4 -14 4 14 4 -14 4 7 M122 535H250"/><circle cx="160" cy="527" r="8"/><circle cx="225" cy="527" r="8"/><text x="310" y="503">A</text><text x="357" y="503">B</text><text x="430" y="532">b</text><text x="409" y="424">d</text></g></svg>';
  const typeset = svg.replace(
    /m_([AB])=/g,
    '<tspan font-family="serif" font-style="italic">m</tspan><tspan dy="4" font-size="13">$1</tspan><tspan dy="-4">=</tspan>',
  );
  const image = await sharp(Buffer.from(typeset)).resize(width).jpeg({ quality }).toBuffer();
  return 'data:image/jpeg;base64,' + image.toString('base64');
}
test('拍照学题带入完整题干，包括 LaTeX 数值和图时直接建立两条路径', async (t) => {
  mockVision(t);
  for (const input of [
    text,
    preset.problem.text,
    text.replace('m_A=2kg、m_B=1kg', 'm=2kg、mg=1kg'),
    text
      .replace('m_A=2kg', 'm_{A} = 2\\,\\mathrm{kg}')
      .replace('μ', '\\mu')
      .replace('1kg≤M≤3.5kg', '1\\mathrm{kg} \\leqslant M \\le 3.5\\mathrm{kg}'),
  ]) {
    const { spec, source } = await generatePhysicsScene(
      problem(input),
      'data:image/jpeg;base64,/9j/photo',
    );
    assert.equal(source, 'template');
    assert.deepEqual(spec.mechanism, preset.spec.mechanism);
    assert.equal(spec.bodies.find((b) => b.id === 'arc').sweepDeg, 180);
    const sim = await simulatePhysicsScene(spec);
    assert.equal(sim.engine, 'web-fallback');
    near(sim.frames[0].springPe, 12);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('质量区间内验证弹簧分离、弧上支持力、动量和车尾滑离边界', () => {
  for (const M of [1, 1.9, 2, 2.1, 3.5]) {
    const spec = applyPhysicsParameters(preset.spec, { cartMass: M });
    near(spec.parameters[0].value, M);
    const motion = springCartArcTimeline(spec.mechanism);
    near(motion.threshold, 2);
    const { frames, events } = runWebSimulation(spec);
    const at = (t) => frames.find((f) => f.t === t);
    near(at(motion.released).bodies.A.vel[0], -2);
    near(at(motion.released).bodies.B.vel[0], 4);
    near(at(motion.bottom).trackNormal, 60);
    near(at(motion.bottom).bodies.B.pos[1], 0);
    near(at(motion.onCart).bodies.A.pos[0] - at(motion.onCart).bodies.M.pos[0], 0.25);
    near(frames[0].springPe, 12);
    const end = frames.at(-1);
    near(end.bodies.B.pos[1], 0.64);
    near(end.bodies.B.vel[0], -Math.sqrt(3.2));
    near(end.bodies.B.vel[1], 0);
    near(end.trackNormal, 0);
    near(end.frictionHeat, Math.min((4 * M) / (2 + M), 2));
    assert.equal(events.at(-1).label.includes('开始滑离'), M > 2);
    if (M <= 2) near(end.bodies.A.vel[0], end.bodies.M.vel[0]);
    else assert.ok(end.bodies.A.vel[0] < end.bodies.M.vel[0]);
    if (M >= 2) near(end.bodies.A.pos[0] - end.bodies.M.pos[0], -0.25);
    const blockB = spec.bodies.find((b) => b.id === 'B');
    const plank = spec.bodies.find((b) => b.kind === 'plank');
    const cartPose = displayPose(spec, plank, end.bodies.M.pos);
    near(cartPose.pos[1] + plank.thickness / 2, 0);
    let previousHeat = 0;
    for (const f of frames) {
      const { A, B, M: cart } = f.bodies;
      near(f.totalKe + f.totalPe + f.springPe + f.frictionHeat, 12);
      assert.ok(f.frictionHeat >= previousHeat - 1e-8);
      previousHeat = f.frictionHeat;
      if (f.t <= motion.bottom) near(f.totalMomentumX, 0);
      if (f.t >= motion.released) near(A.momentumX + cart.momentumX, -4);
      if (f.t >= motion.onCart) assert.ok(Math.abs(A.pos[0] - cart.pos[0]) <= 0.25 + 1e-8);
      if (f.t < motion.bottom) {
        assert.equal(f.trackNormal, undefined);
        continue;
      }
      const dx = B.pos[0] - motion.base,
        dy = B.pos[1] - 0.32;
      near(Math.hypot(dx, dy), 0.32);
      near(dx * B.vel[0] + dy * B.vel[1], 0);
      const pose = displayPose(spec, blockB, B.pos);
      near(Math.hypot(pose.pos[0] - motion.base, pose.pos[1] - 0.32), 0.32 - blockB.size[1] / 2);
      near(f.trackNormal, (B.vel[0] ** 2 + B.vel[1] ** 2 - 10 * dy) / 0.32);
    }
  }
  near(applyPhysicsParameters(preset.spec, { cartMass: 4 }).mechanism.cartMass, 2);
});
test('镜像位置、不同半径、质量和给定车质量从题干读取', async () => {
  const mirrored = text
    .replace('轨道左侧', '轨道右侧')
    .replace('A 向左', 'A 向右')
    .replace('B 向右', 'B 向左')
    .replace('1kg≤M≤3.5kg', 'M=2.5kg')
    .replace('0.32m', '0.2m')
    .replace('m_B=1kg', 'm_B=2kg');
  const { spec } = await generatePhysicsScene(problem(mirrored));
  assert.equal(spec.mechanism.arcSide, 'left');
  near(spec.mechanism.cartMass, 2.5);
  assert.deepEqual(spec.parameters, []);
  const motion = springCartArcTimeline(spec.mechanism);
  near(motion.energy, 20);
  near(motion.pressure, 120);
  near(motion.sample(motion.released).A[2], Math.sqrt(10));
  near(motion.sample(motion.released).B[2], -Math.sqrt(10));
  assert.ok(motion.sample(motion.bottom + 0.02).B[0] < motion.base);
  near(motion.sample(motion.duration).B[2], Math.sqrt(2));
});

test('不把圆管、拴接弹簧、缺读数或无临界条件的题当成临界半圆题', () => {
  for (const s of [
    text.replace('为半圆', '为半圆形圆管'),
    text.replace('恰好', ''),
    text.replace('未被拴接', '拴接'),
    text.replace('μ=0.2', '未知'),
    text.replace('0.32m', '未知'),
    text.replace('1kg≤M≤3.5kg', '某范围'),
  ])
    assert.equal(readCartArc(s), null);
  assert.throws(
    () => springCartArcTimeline({ ...preset.spec.mechanism, massRange: [3.5, 1] }),
    /上下限/,
  );
});

test('视觉模型把双路径题交给自编时，直接从完整转录复原，不执行错误方案', async (t) => {
  mockVision(t, { text, model: { kind: 'compose' } });
  const result = await generatePhysicsScene(problem(''), 'data:image/jpeg;base64,/9j/test');
  assert.deepEqual(result.spec.mechanism, preset.spec.mechanism);
  assert.equal(fetch.mock.callCount(), 1);
});
test('视觉模型漏读数据时只要求复核原始条件，保留整个区间', async (t) => {
  const partial = text.replace('R=0.32m', 'R见图');
  mockVision(
    t,
    { text: partial, model: { ...preset.spec.mechanism, massRange: null } },
    { text: partial, model: { ...preset.spec.mechanism, cartMass: null } },
  );
  const result = await generatePhysicsScene(problem(''), 'data:image/jpeg;base64,/9j/test');
  assert.deepEqual(result.spec.mechanism, preset.spec.mechanism);
  assert.equal(fetch.mock.callCount(), 2);
});
const empty = {
  text: '某运动方案',
  model: {
    kind: 'force_program',
    title: '自编方案',
    summary: '运动建模',
    gravity: 10,
    bodies: [],
    stages: [],
  },
};
test('空物体和阶段仍然拒绝，学生界面隐藏内部字段', async (t) => {
  mockVision(t, empty, empty, empty);
  const result = await authorPhysicsScene('test', 'test');
  assert.match(result.missing, /缺少物体或运动阶段/);
  assert.doesNotMatch(result.missing, /Too small|model\.|array/);
});
test('首稿穿透时，后续空数组不会覆盖有用的失败原因', async (t) => {
  const block = (id) => ({
    id,
    label: id,
    shape: 'block',
    axis: 'x',
    mass: 1,
    size: 0.2,
    x: 0,
    y: 0.1,
  });
  const overlap = {
    text: '某运动方案',
    model: {
      ...empty.model,
      bodies: [block('A'), block('C')],
      stages: [{ label: '结束', seconds: 1 }],
    },
  };
  mockVision(t, overlap, empty, empty);
  const result = await authorPhysicsScene('test', 'test');
  assert.match(result.missing, /穿透|重叠/);
  assert.doesNotMatch(result.missing, /Too small|model\./);
});

test(
  '本地 OCR 在上游不可用时识别重排题图并生成仿真',
  { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
  async (t) => {
    mockVision(t, new Response('', { status: 402 }));
    const { spec, recognizedText } = await generatePhysicsScene(problem(''), await reflowedPhoto());
    assert.match(recognizedText, /0\.32/);
    assert.deepEqual(spec.mechanism, preset.spec.mechanism);
    near(runWebSimulation(spec).frames.at(-1).frictionHeat, 2);
  },
);

test('模糊的质量下标不干扰 g，直接给定小数质量时不截断', () => {
  const model = readCartArc(text.replace('m_A=2kg、m_B=1kg', '12kg、1.5kg'));
  near(model.massA, 12);
  near(model.massB, 1.5);
  assert.equal(readCartArc(text.replace('m_B=1kg', 'mg=1kg').replace('g 取 10m/s²', '')), null);
});

test(
  '重排题图被错误送去自编且三次空稿后，按本地读数恢复双路径',
  { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
  async (t) => {
    mockVision(t, { text: '物块运动', model: { kind: 'compose' } }, empty, empty, empty);
    const { spec } = await generatePhysicsScene(problem(''), await reflowedPhoto(896, 78));
    assert.deepEqual(spec.mechanism, preset.spec.mechanism);
    assert.equal(fetch.mock.callCount(), 4);
  },
);

test(
  '带入的题干漏掉半径时从图里补读，保留题干明确给定的车长',
  { skip: process.env.ZHIXU_TEST_LOCAL_OCR !== '1' },
  async (t) => {
    mockVision(t);
    const partial = text.replace('R=0.32m', 'R见图').replace('L=0.5m', 'L=0.6m');
    const { spec } = await generatePhysicsScene(problem(partial), await reflowedPhoto(750, 85));
    near(spec.mechanism.radius, 0.32);
    near(spec.mechanism.length, 0.6);
    assert.equal(fetch.mock.callCount(), 0);
  },
);

test('用户补充更正优先于自动识别的题干读数', async (t) => {
  mockVision(t, { text, model: { ...preset.spec.mechanism, radius: 0.4, cartMass: null } });
  const { spec } = await generatePhysicsScene({
    ...problem(text),
    supplements: [{ text: '半径改为 0.4 m', evidence: '题目更正' }],
  });
  near(spec.mechanism.radius, 0.4);
  assert.equal(fetch.mock.callCount(), 1);
});
