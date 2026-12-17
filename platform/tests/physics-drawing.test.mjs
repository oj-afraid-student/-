import './helpers/server-loader.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { truckModel, truckDrawing } = await import('../src/features/physics/truck.ts');
const { drawingSchema } = await import('../src/shared/physics-drawing.ts');
const text =
  '小货车沿坡度为5%的斜坡向上，车厢长度 L=2.7 m，冰块厚度 d=0.2 m，v₀=36 km/h，滑向尾挡板相对车厢等速反弹，反应时间 t₀=0.5 s 后刹车，μ=0.03，g=10 m/s²，恰好回到前端';
test('truck follows actual dimensions, bounce, reaction and limiting brake', () => {
  const m = truckModel(text);
  assert.equal(m.hit, 5);
  assert.equal(m.brake * m.speed, 55);
  assert.ok(Math.abs(m.limit - 5 / 7) < 1e-9);
  assert.equal(m.at(m.hit).x, 0);
  assert.ok(Math.abs(m.at(m.hit).v - 1) < 1e-8);
  const drawing = drawingSchema.parse(truckDrawing(m));
  assert.deepEqual(
    drawing.stages.map((s) => s.objects[1].direction),
    ['none', 'left', 'right', 'right', 'none'],
  );
  assert.ok(Math.abs(m.at(m.brake).x - 0.4) < 1e-9);
  for (let i = 0; i <= 1000; i++) {
    const { x } = m.at((i * m.end) / 1000);
    assert.ok(x >= -1e-9 && x <= 2.50000001);
  }
  assert.ok(Math.abs(m.at(m.end).x - 2.5) < 1e-9);
  assert.ok(Math.abs(m.at(m.end).v) < 1e-9);
  assert.notEqual(truckModel(text.replace('2.7', '3.0')).hit, 5);
  for (const bad of [
    '某货车',
    text.replace('等速', '减速'),
    text.replace('0.03', '0.08'),
    text.replace('t₀=0.5', '未知'),
  ])
    assert.equal(truckModel(bad), null);
});
test('only bounded numeric diagrams and known shapes are accepted', () => {
  const obj = { name: 'B', x: 80, y: 40, direction: 'left', shape: 'ball' };
  const parse = (o) =>
    drawingSchema.safeParse({ stages: [{ title: '初态', note: '', lines: [], objects: [o] }] })
      .success;
  assert.ok(parse(obj));
  assert.ok(!parse({ ...obj, x: -20 }));
  assert.ok(!parse({ ...obj, shape: 'script' }));
});

test('货车仿真往返拍照页保留原图、识别选区、裁剪图和运动模型', async (t) => {
  const { saveStudyReturn, readStudyReturn, studyLabInput, clearStudyReturns } =
    await import('@/features/study/study-return');
  t.after(clearStudyReturns);
  const draft = {
    problem: { text },
    fullPhoto: 'original',
    photo: 'question',
    croppedPhoto: 'figure',
    selectedQuestion: 0,
    answers: { 0: '先求相对加速度' },
  };
  const id = saveStudyReturn('student', draft, 'PHYSICS');
  const input = studyLabInput('student', id, 'PHYSICS');
  assert.equal(input.photo, 'question');
  const task = input.studyContext.simulation;
  await task.start(input, async () => ({
    subject: 'PHYSICS',
    truck: truckModel(input.problem.text),
  })).promise;
  const restored = readStudyReturn('student', id, 'PHYSICS');
  assert.deepEqual(restored, draft);
  assert.equal(saveStudyReturn('student', { ...restored }, 'PHYSICS'), id);
  const resumed = studyLabInput('student', id, 'PHYSICS').studyContext.simulation;
  assert.equal(resumed.snapshot(), 'ready');
  const { truck } = await resumed.current.promise;
  assert.ok(Math.abs(truck.at(truck.brake).x - 0.4) < 1e-9);
});

test('标准图元统一跨阶段外形，兼容旧线段，弹簧不能画成质点', () => {
  const obj = { name: 'A', x: 30, y: 60, direction: 'right', shape: 'block' };
  const line = { x: 10, y: 67, x2: 90, y2: 67 };
  const stage = {
    title: '初态',
    note: '',
    objects: [obj, { ...obj, name: '弹簧', shape: 'point', x: 50 }],
    lines: [line],
  };
  const { stages } = drawingSchema.parse({
    stages: [
      stage,
      { ...stage, objects: [{ ...obj, shape: 'point' }], lines: [{ ...line, kind: 'spring' }] },
    ],
  });
  assert.equal(stages[0].objects.length, 1);
  assert.equal(stages[0].lines[1].kind, 'spring');
  assert.equal(stages[1].objects[0].shape, 'block');
  assert.equal(stages[1].lines.length, 1);
  assert.equal(
    drawingSchema.safeParse({ stages: [{ ...stage, lines: [{ ...line, kind: 'script' }] }] })
      .success,
    false,
  );
});

const { mechanicsDrawing } = await import('../src/features/physics/mechanics-drawing.ts');
const examples = [
  [
    '水平面上长木板C右端有固定挡板，滑块A、B可视为质点，从左端和中间向右运动，B恰好不与右挡板碰撞。',
    'stopBoard',
    3,
    2,
  ],
  ['斜面倾角θ=37°，木板B下端有一挡板，滑块A静止释放后发生碰撞。', 'stopBoard', 3, 1],
  ['轨道左侧等高小车，物块A、B，B左端的弹簧向左运动后与A分离。', 'flatCart', 3, 2],
  ['物块A向右，传送带顺时针转，PQ为小车粗糙区，右端挡板固定弹簧。', 'belt', 4, 1],
  ['半圆轨道左侧小车等高，物块A、B夹着未被拴接的弹簧，剪断后经过最高点。', 'arc', 4, 2],
];
for (const [source, kind, count, n] of examples) {
  test('拍照示意图保留支撑面和物块 · ' + source.slice(0, 12), () => {
    const result = drawingSchema.parse(mechanicsDrawing(source));
    assert.equal(result.stages.length, count);
    for (const frame of result.stages) {
      assert.equal(frame.objects.length, n);
      assert.ok(frame.objects.every((o) => o.shape === 'block'));
      const support = frame.lines.find((l) => l.kind === kind);
      assert.ok(support);
      if (kind === 'stopBoard') {
        const angle = ((frame.objects[0].tilt ?? 0) * Math.PI) / 180;
        for (const b of frame.objects) {
          const dx = (b.x - support.x) * 7,
            dy = (b.y - support.y) * 3.5;
          assert.ok(Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle) + 25) < 1e-6);
        }
      }
    }
  });
}
test('方向、挡板或角度不明确时交给通用绘图', () => {
  for (const t of [
    '物块A和B',
    examples[0][0].replace('右端', '左端'),
    examples[1][0].replace('37°', '未知'),
    examples[3][0].replace('顺时针', '逆时针'),
  ])
    assert.equal(mechanicsDrawing(t), undefined);
});

test('摆球碰平板车：绳长不变，最低点切触，滑块不穿过车面', () => {
  const text =
    '质量为M的平板车P，质量为m的小物块Q位于平板车左端。绳悬于Q正上方，系质量也为m的小球，悬线与竖直位置成60°角，由静止释放，最低点与Q碰撞，无能量损失，Q离开平板车。';
  for (const angle of [30, 60, 90]) {
    const { stages } = drawingSchema.parse(mechanicsDrawing(text.replace('60', String(angle))));
    assert.equal(stages.length, 4);
    for (const [i, s] of stages.entries()) {
      const [ball, q] = s.objects;
      const cart = s.lines.find((l) => l.kind === 'flatCart');
      assert.equal(s.lines.filter((l) => /Cart$/.test(l.kind)).length, 1);
      assert.equal(s.objects.length, 2);
      const rope = s.lines.find((l) => l.kind === 'rope');
      const dx = (rope.x - ball.x) * 7,
        dy = (ball.y - rope.y) * 3.5;
      assert.ok(Math.abs(Math.hypot(dx, dy) - s.pendulum.radius * 3.5) < 1e-6);
      assert.ok(Math.abs((Math.atan2(dx, dy) * 180) / Math.PI - (i ? 0 : angle)) < 1e-6);
      assert.ok(Math.abs((cart.y - q.y) * 3.5 - 25) < 1e-6);
      const gap = (q.x - ball.x) * 7 - 49.5;
      assert.ok(i === 1 ? Math.abs(gap) < 1e-6 : gap > 0);
    }
  }
  assert.equal(mechanicsDrawing(text.replace('左端', '右端')), undefined);
  assert.equal(mechanicsDrawing(text.replace('无能量损失', '非弹性碰撞')).stages.length, 2);
});

const { supportRules } = await import('@/features/physics/support-rules');
test('平板粘连题不会生成小车，物体初始在第一块板右端', () => {
  const text =
    '两块相同平板P₁、P₂置于光滑水平面上。P₂右端固定轻质弹簧，左端A与自由端B相距L，物体P在P₁最右端，向右碰撞后粘连，P停在A。';
  for (const q of [text, text.replaceAll('₁', '_1').replaceAll('₂', '_2')]) {
    const { stages } = drawingSchema.parse(mechanicsDrawing(q));
    assert.equal(stages.length, 4);
    stages.forEach((s, i) => {
      const plates = s.lines.filter((l) => l.kind === 'board');
      assert.equal(plates.length, 2);
      assert.equal(s.lines.filter((l) => l.kind === 'track').length, 1);
      assert.ok(!s.lines.some((l) => l.kind?.includes('Cart')));
      assert.equal(s.objects.length, 1);
      const p = s.objects[0];
      assert.ok(Math.abs((plates[0].y - p.y) * 3.5 - 25) < 1e-6);
      if (!i) {
        assert.ok(plates[0].x2 < plates[1].x);
        assert.ok(Math.abs((plates[0].x2 - p.x) * 7 - 25) < 1e-6);
      } else assert.equal(plates[0].x2, plates[1].x);
    });
  }
});
test('模型输出校验按题干区分平板、平板车和地面，拒绝重复车体', () => {
  const rules = supportRules('木板P₁与平板车P₂放在光滑水平面上，物体P向右运动');
  const s = {
    lines: [
      { name: 'P1', kind: 'flatCart' },
      { name: 'P₂', kind: 'flatCart' },
      { name: '地面', kind: 'stopCart' },
    ],
    objects: [{ name: 'P', shape: 'block' }],
  };
  assert.equal(rules.validate({ stages: [s] }), undefined);
  assert.deepEqual(
    s.lines.map((l) => l.kind),
    ['board', 'flatCart', 'track'],
  );
  s.objects.push({ name: 'P₂', shape: 'cart' });
  assert.ok(rules.validate({ stages: [s] }));
});

const { alignSupports } = await import('@/features/physics/support-rules');
test('板面按滑块底边对齐，优先使用正下方的板', () => {
  const s = {
    objects: [{ name: 'C', shape: 'block', x: 45, y: 66 }],
    lines: [
      { kind: 'board', name: '木板A', x: 15, x2: 42, y: 66, y2: 66 },
      { kind: 'board', name: '木板B', x: 43, x2: 80, y: 66, y2: 66 },
    ],
  };
  alignSupports({ stages: [s] }, '滑块在木板上');
  assert.ok(s.objects[0].x > 46);
  assert.ok(Math.abs((66 - s.objects[0].y) * 3.5 - 25) < 1e-6);
  assert.deepEqual(
    s.marks.map((m) => m.text),
    ['A', 'B'],
  );
});
test('两辆小车可单独作为运动物体，无需重复添加车厢', () => {
  const d = drawingSchema.parse(mechanicsDrawing('两辆小车靠压缩的弹簧分别向左、向右运动'));
  assert.equal(d.stages[0].objects.length, 0);
  assert.deepEqual(
    d.stages[1].lines.filter((l) => l.kind === 'flatCart').map((l) => l.motion),
    ['left', 'right'],
  );
  assert.equal(drawingSchema.safeParse({ stages: [{ ...d.stages[0], lines: [] }] }).success, false);
});
test('斜面弹簧两块都沿斜面，首次接触时紧邻', () => {
  const { stages } = drawingSchema.parse(
    mechanicsDrawing('光滑斜面上弹簧固定在斜面底端，连接物体A，B从弹簧原长位置释放后发生碰撞'),
  );
  const [a, b] = stages[1].objects;
  assert.equal(a.shape, 'block');
  assert.ok(a.tilt < 0 && a.tilt === b.tilt);
  assert.ok(Math.abs(Math.hypot((b.x - a.x) * 7, (b.y - a.y) * 3.5) - 51) < 1e-6);
});
test('挡板反弹前后由碰撞质量关系确定方向', () => {
  const { stages } = drawingSchema.parse(
    mechanicsDrawing(
      '光滑水平轨道，m_A=3kg、m_B=1kg，B静止，A向右，第一次碰撞为弹性碰撞，B与挡板发生弹性碰撞后两者粘在一起',
    ),
  );
  assert.deepEqual(
    stages.map((s) => s.objects.map((o) => o.direction)),
    [
      ['right', 'none'],
      ['right', 'right'],
      ['right', 'left'],
      ['none', 'none'],
    ],
  );
});
test('三滑块先弹碰再粘合，重块继续向右，粘合物体相接', () => {
  const { stages } = drawingSchema.parse(
    mechanicsDrawing(
      '光滑水平面，m_C=3kg滑块C，m_A=2kg滑块A，滑块B，A、B静止，C冲向A，与A发生弹性碰撞，A向右与B发生碰撞并粘在一起',
    ),
  );
  const [c, a, b] = stages[2].objects;
  assert.equal(c.direction, 'right');
  assert.equal(a.direction, b.direction);
  assert.ok(Math.abs((b.x - a.x) * 7 - 51) < 1e-6);
});
