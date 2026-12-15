// Opt-in benchmark. The only input sent to the planner is one unlabeled JPEG.
// Never include a question ID, the crop coordinates or any expected quantities.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import '../tests/helpers/server-loader.mjs';
const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const [cn, en] = process.argv.slice(2);
if (!cn || !en) throw new Error('使用方法见 docs/physics-photo-check.md');

const close = (x, y, tolerance = 1e-4) => assert.ok(Math.abs(x - y) <= tolerance, x + ' ≠ ' + y);
function collision(check) {
  return ({ first, last }) => {
    const bodies = Object.values(first.bodies)
      .filter((b) => b.mass > 0)
      .sort((a, b) => a.pos[0] - b.pos[0]);
    const [a, b, c] = bodies;
    const out = bodies.map((b) => last.bodies[b.id].vel[0]);
    close(first.totalMomentumX, last.totalMomentumX);
    assert.ok(last.totalKe <= first.totalKe + 1e-4);
    check(a.mass, b.mass, a.vel[0], b.vel[0], ...out, c, first, last);
  };
}
const one = (massRatio, speedRatio, check) =>
  collision((m, M, v, u, x, y) => {
    assert.ok(v > 0 && y >= x - 1e-6);
    close(m / M, massRatio);
    close(u / v, speedRatio);
    check?.(v, x, y, m);
  });
const elastic = ({ first, last }) => close(first.totalKe, last.totalKe);
const board =
  (check) =>
  ({ first, last }) => {
    close(first.totalMomentumX, last.totalMomentumX);
    close(last.bodies.m.vel[0], last.bodies.M.vel[0]);
    check(first.bodies.m, first.bodies.M, last.bodies.m.vel[0], last.t);
  };
function belt(initialX, time, vx, vy, x, y, mass) {
  return ({ first, last }) => {
    const a = Object.values(first.bodies).find((b) => b.mass > 0);
    const b = last.bodies[a.id];
    if (mass) close(a.mass, mass);
    close(a.vel[0], initialX);
    close(last.t, time, 0.01);
    close(b.vel[0], vx);
    close(b.vel[1], vy);
    close(b.pos[0] - a.pos[0], x);
    close(b.pos[1] - a.pos[1], y);
  };
}
// PDF page, exercise, crop top and bottom, independent physical checks.
const chinese = [
  [77, 3, 396, 580, belt(-4, 2.25, 2, 0, 0, 0)],
  [77, 4, 581, 720, belt(0, 1.25, 2, 0, 2, 0, 0.5)],
  [78, 7, 497, 725, belt(-3, 3.125, 2, 0, 0, 0)],
  [81, 4, 486, 690, belt(4.8, 2.2, 0, 0, 4, 3, 10)],
  [82, 1, 510, 746, belt(0, 2, -9.6, -7.2, -12.8, -9.6, 0.5)],
  [83, 4, 568, 717, belt(0, 2, 9.6, -7.2, 12.8, -9.6, 0.5)],
  [
    130,
    1,
    93,
    233,
    (o) => {
      elastic(o);
      collision((m, M, v, u, x, y, z, c) => {
        close(c.mass / m, 4);
        close(c.vel[0], 0);
        close(u, 0);
        close(z / v, (4 * m * M) / ((m + M) * (M + c.mass)));
      })(o);
    },
  ],
  [
    130,
    2,
    236,
    342,
    (o) => {
      elastic(o);
      one(3, 0, (v, x, y) => close((y / v) ** 2 / 3, 0.75))(o);
    },
  ],
  [
    130,
    3,
    342,
    531,
    (o) => {
      elastic(o);
      collision((m, M, v, u, x, y) => {
        close(u, 0);
        assert.ok(y > 0);
        close(y - x, v);
      })(o);
    },
  ],
  [
    133,
    4,
    382,
    619,
    collision((m, M, v, u, x, y, z, c) => {
      close(m, M);
      close(m, c.mass);
      close(u, 0);
      close(c.vel[0], 0);
      close(x / v, 1 / 6);
      close(y, x);
      close(z / v, 2 / 3);
    }),
  ],
  [
    134,
    1,
    239,
    354,
    one(0.5, 1 / 3, (v, x, y, m) => {
      close(m, 1);
      close(v, 6);
    }),
  ],
  [
    134,
    2,
    354,
    530,
    one(0.5, 0.5, (v, x, y, m) => {
      close(m, 1);
      close(v, 6);
      close(x, 2);
      close(y, 5);
    }),
  ],
  [134, 3, 530, 611, one(3, 0)],
  [143, 1, 498, 680, board((a, b) => assert.ok(a.vel[0] > 0 && b.vel[0] < 0))],
  [
    144,
    3,
    216,
    392,
    board((a, b, v) => {
      close(b.mass / a.mass, 2);
      assert.ok(b.vel[0] > 0);
      close(a.vel[0], -b.vel[0]);
      close(v, b.vel[0] / 3);
    }),
  ],
  [
    144,
    4,
    494,
    678,
    board((a, b, v, t) => {
      close(a.mass, 2);
      close(b.mass, 3);
      close(a.vel[0], 5);
      close(b.vel[0], 0);
      close(t, 1.5);
      close(v, 2);
    }),
  ],
  [
    151,
    1,
    416,
    597,
    ({ first, last }) => {
      const [a, b] = Object.values(first.bodies)
        .filter((o) => o.mass > 0)
        .sort((a, b) => a.pos[0] - b.pos[0]);
      close(a.mass / b.mass, 2);
      close(first.totalKe, 0);
      close(last.totalMomentumX, 0);
      const x = last.bodies[a.id].vel[0];
      assert.ok(x < 0);
      close(last.bodies[b.id].vel[0], -2 * x);
    },
  ],
  [
    155,
    2,
    448,
    602,
    ({ first, last }) => {
      const dx = (id) => last.bodies[id].pos[0] - first.bodies[id].pos[0];
      const m = first.bodies.m.mass,
        M = first.bodies.M.mass;
      assert.ok(dx('m') * dx('M') < 0);
      close(m * dx('m') + M * dx('M'), 0);
      close(first.totalKe, 0);
      close(last.totalKe, 0);
    },
  ],
];
const english = [
  [
    3,
    55,
    155,
    one(0.5, 2.5 / 4, (v, x, y) => {
      close(v, 4);
      close(x, 2);
      close(y, 3.5);
    }),
  ],
  [
    4,
    156,
    220,
    one(1 / 3, -1.5, (v, x, y, m) => {
      close(m, 2);
      close(v, 4);
      close(x, -5);
      close(y, -3);
    }),
  ],
  [
    5,
    220,
    282,
    one(2 / 3, -1, (v, x, y) => {
      close(y, 0);
      close(x / v, -0.5);
    }),
  ],
  [6, 282, 345, one(0.5, 1 / 3)],
  [7, 345, 407, one(1, -1.5, (v, x, y) => assert.ok(x < 0 && y > 0))],
  [
    10,
    598,
    720,
    one(1 / 3, 0.5, (v, x, y) => {
      close(x / v, 0.5);
      close(y / v, 2 / 3);
    }),
  ],
];
const cases = [
  ...chinese.map(([page, n, a, b, check]) => ({
    name: 'p' + page + '-' + n + '.jpg',
    pdf: cn,
    page,
    dpi: 144,
    x: 74,
    w: 1042,
    y: a * 2,
    h: (b - a) * 2,
    check,
  })),
  ...english.map(([n, a, b, check]) => ({
    name: 'en' + n + '.jpg',
    pdf: en,
    page: 5,
    dpi: 180,
    x: 26,
    w: 1270,
    y: Math.floor(a * 2.5),
    h: Math.floor((b - a) * 2.5),
    check,
  })),
];
function render({ pdf, page, dpi, x, w, y, h }) {
  return execFileSync(
    'pdftoppm',
    [
      '-singlefile',
      '-f',
      page,
      '-r',
      dpi,
      '-x',
      x,
      '-W',
      w,
      '-y',
      y,
      '-H',
      h,
      '-jpeg',
      '-jpegopt',
      'quality=94',
      resolve(pdf),
    ].map(String),
  );
}
const results =
  cn === '--score'
    ? readFileSync(en, 'utf8')
        .trim()
        .split('\n')
        .map((s) => JSON.parse(s))
    : null;
async function generate(test) {
  const image = 'data:image/jpeg;base64,' + render(test).toString('base64');
  const { spec } = await generatePhysicsScene(
    {
      title: '我的物理题',
      text: '',
      questions: ['分析受力、运动与动量变化过程'],
      conditions: [],
      uncertainties: [],
    },
    image,
  );
  const { frames } = runWebSimulation(spec);
  return {
    name: test.name,
    kind: spec.mechanism?.kind ?? spec.templateId,
    first: frames[0],
    last: frames.at(-1),
    valid:
      frames.length > 1 &&
      frames.every((f) =>
        Number.isFinite(f.totalKe + f.totalPe + f.totalMomentumX + f.totalMomentumY),
      ),
  };
}
let generated = 0,
  passed = 0;
for (const test of cases) {
  let result;
  try {
    result = results ? results.find((r) => r.name === test.name) : await generate(test);
    assert.ok(result?.valid && result.last.t > result.first.t, '未生成有效帧');
    generated++;
    test.check(result);
    passed++;
    console.log('PASS', test.name, result.kind);
  } catch (error) {
    console.error('FAIL', test.name, error.message.slice(0, 160), result?.kind ?? '');
    if (
      error.code === 'MODEL_RATE_LIMIT' ||
      (error.code === 'MODEL_UPSTREAM' && /账户余额|密钥/.test(error.message))
    ) {
      console.error('本轮因模型服务限制中止。');
      break;
    }
  }
}
console.log({ total: cases.length, generated, passed });
if (passed !== cases.length) process.exitCode = 1;
