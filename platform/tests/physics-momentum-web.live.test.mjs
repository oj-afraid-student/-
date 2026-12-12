import './helpers/server-loader.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');

const live = { skip: process.env.ZHIXU_TEST_LIVE_PHYSICS !== '1' };
const input = (text) => ({
  title: '我的物理题',
  text,
  conditions: [],
  questions: [],
  uncertainties: [],
});
function near(a, b, tol = 1e-5) {
  assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
}

// Chinese adaptations. Expected quantities are never passed to the planner.
// https://cdn.gaokzx.com/zixunzhan/202403/3895c222-7e20-408c-8bda-9b9985c92118.pdf Q13, with m=1 kg and v=1 m/s.
const exam = '光滑水平面上，左方 A 质量 5 kg、速度向右 1.2 m/s，右方 B 质量 1 kg，起初静止。';
const cases = [
  ['四校联考 · 瞬时冲量', exam + '两者弹性正碰。求碰撞中 A 的动量变化。', 0.8, 2],
  // https://openstax.org/books/college-physics-ap-courses-2e/pages/8-test-prep-for-ap-r-courses Q30,31,32,39
  [
    '相向不等质量',
    '水平气垫导轨上，3 kg 的 A 以 12 m/s 向右，迎面遇到以 12 m/s 向左的 1 kg 滑块 B。完全弹性正碰后各自怎样运动？',
    0,
    24,
  ],
  [
    '等质量相向',
    '光滑水平线上，两颗各 1 kg 的球 A、B 相向弹性碰撞，A 向右 5 m/s，B 向左 3 m/s。求碰后速度。',
    -3,
    5,
  ],
  [
    '相向反冲',
    '一对等质量的冰壶各重 2 kg。A 向右 4 m/s，B 向左 8 m/s。假设发生一维弹性碰撞，求各自的末速度。',
    -8,
    4,
  ],
  [
    '粘连与质心',
    '在光滑水平面上 A 质量 1 kg，以 8 m/s 向右撞上静止的 3 kg 物体 B 并粘在一起，求碰后质心速度。',
    2,
    2,
  ],
  // https://www.physicsclassroom.com/actprep/act4.pdf Experiment 1 trials 3,6; Experiment 2 trial 9.
  [
    '低速粘连轻撞重',
    '水平实验轨上 A 为 0.50 kg，以 36 cm/s 向右撞向静止的 1.50 kg 小车 B。粘扣让两车结合，随后速度是多少？',
    0.09,
    0.09,
  ],
  [
    '低速粘连重撞轻',
    '水平实验轨上 1.50 kg 小车 A 向右速度 36 cm/s，小车 B 质量 0.50 kg 且静止。碰撞后两车粘连，求共同速度。',
    0.27,
    0.27,
  ],
  [
    '低速弹性反弹',
    '水平线上 500 g 的小车 A 向右以 36 cm/s 与一辆静止的 1 kg 小车 B 做弹性正碰，求两车末速度。',
    -0.12,
    0.24,
  ],
];
for (const [name, text, a, b] of cases)
  test(name, live, async () => {
    const { spec } = await generatePhysicsScene(input(text));
    assert.equal(spec.mechanism.kind, 'line_impacts');
    const sim = runWebSimulation(spec);
    assert.equal(sim.events.length, 1);
    const first = sim.frames[0],
      last = sim.frames.at(-1);
    const [left, right] = Object.values(first.bodies)
      .filter((body) => body.mass > 0)
      .sort((a, b) => a.pos[0] - b.pos[0]);
    near(last.bodies[left.id].vel[0], a);
    near(last.bodies[right.id].vel[0], b);
    near(last.totalMomentumX, first.totalMomentumX);
    if (name.includes('冲量'))
      near(last.bodies[left.id].momentumX - first.bodies[left.id].momentumX, -2);
  });
test('四校联考 · 车载缓冲弹簧', live, async () => {
  const { spec } = await generatePhysicsScene(
    input(exam + '改在 B 的左端装一根原长轻弹簧，A 压缩此弹簧。求其最大弹性势能。'),
  );
  assert.equal(spec.mechanism.kind, 'spring_bumper');
  const sim = runWebSimulation(spec);
  near(Math.max(...sim.frames.map((f) => f.springPe)), 0.6);
});
test('实拍题图 · 固定端斜面弹簧', live, async () => {
  const photo = await readFile(
    new URL('../../docs/test/physics/PHY-incline-spring.png', import.meta.url),
  );
  const { spec } = await generatePhysicsScene(
    input(''),
    'data:image/png;base64,' + photo.toString('base64'),
  );
  const p = spec.mechanism;
  assert.equal(p.kind, 'incline_spring_impact');
  assert.equal(p.contact, 'unbonded');
  assert.equal(p.release.from, 'natural_length');
  assert.equal(p.uphill, 'right');
  near(p.massA, p.massB);
  assert.equal(p.representative, true);
  const sim = runWebSimulation(spec);
  const at = (e) => sim.frames.find((f) => f.t === e.t);
  const [hit, low, high] = sim.events.map(at);
  const ell =
    p.compression ?? (p.massA * p.gravity * Math.sin((p.angleDeg * Math.PI) / 180)) / p.stiffness;
  const delta = (f) =>
    (f.bodies.A.pos[0] - hit.bodies.A.pos[0]) / Math.cos((p.angleDeg * Math.PI) / 180) / ell;
  near(delta(low), -1 - Math.sqrt(2));
  near(delta(high), Math.sqrt(2) - 1);
});

// Re-typeset abbreviated questions from 全品学练考, 选择性必修第一册 (RJ),
// section 5, PDF pp. 17–18: 北仑中学 & 宜昌一中. Directions only appear in the sketch.
async function headOnPhoto(lines, leftSpeed, rightSpeed) {
  const { default: sharp } = await import('sharp');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="980" height="255">
 <rect width="980" height="255" fill="white"/><g fill="#171717" font-family="Noto Serif CJK SC" font-size="24">
 ${lines.map((line, i) => `<text x="22" y="${44 + i * 41}">${line}</text>`).join('')}
 <text x="282" y="146">${leftSpeed}</text><text x="575" y="146">${rightSpeed}</text>
 <path d="M280 160h115l-12 -6v12l12 -6 M675 160H560l12 -6v12l-12 -6" stroke="#111" fill="#111"/>
 <rect x="248" y="170" width="57" height="42" fill="#eee" stroke="#111"/>
 <rect x="648" y="170" width="57" height="42" fill="#eee" stroke="#111"/>
 <text x="265" y="201">A</text><text x="666" y="201">B</text><path d="M150 213h670" stroke="#222"/></g></svg>`;
  return (
    'data:image/png;base64,' + (await sharp(Buffer.from(svg)).png().toBuffer()).toString('base64')
  );
}
test('北仑月考改编题图 · 速度方向只在图中给出', live, async () => {
  const photo = await headOnPhoto(
    [
      'A、B 在光滑直轨上运动，质量分别为 1 kg、2 kg。',
      '初速度见图，两物体发生弹性正碰。求各自的碰后速度。',
    ],
    '2 m/s',
    '1 m/s',
  );
  const { spec } = await generatePhysicsScene(input(''), photo);
  assert.equal(spec.mechanism.kind, 'line_impacts');
  const { frames } = runWebSimulation(spec);
  const [a, b] = spec.mechanism.objects;
  near(frames[0].bodies[a.id].vel[0], 2);
  near(frames[0].bodies[b.id].vel[0], -1);
  near(frames.at(-1).bodies[a.id].vel[0], -2);
  near(frames.at(-1).bodies[b.id].vel[0], 1);
});
test('宜昌月考改编题图 · 未知碰撞类型的能量区间', live, async () => {
  const photo = await headOnPhoto(
    [
      '光滑水平轨道上，A、B 的质量分别为 1 kg 和 4 kg，初速度如图。',
      '二者发生正碰。碰撞过程中系统损失的机械能可能在什么范围内？',
    ],
    '4 m/s',
    '6 m/s',
  );
  const { spec } = await generatePhysicsScene(input(''), photo);
  assert.equal(spec.mechanism.kind, 'line_impacts');
  assert.ok(spec.parameters.some((p) => p.id === 'e'));
  const { applyPhysicsParameters } = await import('../src/features/physics/scene-spec.ts');
  for (const [e, loss] of [
    [0, 40],
    [0.5, 30],
    [1, 0],
  ]) {
    const { frames } = runWebSimulation(applyPhysicsParameters(spec, { e }));
    near(frames[0].totalKe - frames.at(-1).totalKe, loss);
  }
});
