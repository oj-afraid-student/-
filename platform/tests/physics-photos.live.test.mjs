// Opt in from platform with ZHIXU_TEST_LIVE_PHYSICS=1 node --env-file=.env.local --test tests/physics-photos.live.test.mjs
import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { generatePhysicsScene } = await import('../src/server/ai/physics-scene.ts');
const { simulatePhysicsScene } = await import('../src/server/physics/sim-client.ts');

const near = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);
const { applyPhysicsParameters } = await import('../src/features/physics/scene-spec.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const cases = {
  54(spec, sim) {
    assert.equal(spec.mechanism.kind, 'motion_stages');
    assert.deepEqual(
      spec.mechanism.stages.map((s) => s.kind),
      ['horizontal_flight', 'fixed_arc', 'sliding_plank'],
    );
    const [flight, arc, plank] = spec.mechanism.stages;
    assert.equal(flight.direction, 'left');
    assert.equal(spec.bodies.find((b) => b.id === 'm').kind, 'block');
    near(arc.radius, 0.4);
    near(arc.entryElevationDeg, 30);
    assert.equal(arc.smooth, false);
    near(plank.mass, 0.5);
    assert.equal(plank.kineticFriction, null);
    const [entry, exit, shared] = sim.events.map((e) => sim.frames.find((f) => f.t === e.t));
    near(sim.frames[0].bodies.m.pos[1] - entry.bodies.m.pos[1], 0.15);
    near(exit.bodies.m.vel[0], 3);
    near(shared.bodies.M.vel[0], 2);
    assert.match(spec.conservationNotes.join(' '), /32.5 N.*−?\-?3.5 J/);
  },
  ...Object.fromEntries(
    [
      ['01', 0.01, 8, 0, 0.05, 1.7],
      ['02', 0.1, 7, 5, null, null],
      ['05', 0.2, 6, 3, 0.2, 11],
      ['18', 0.5, 10, 3, 0.0125, 525],
      ['19', 50, 9, 8, 0.5, 2200],
    ].map(([id, mass, u, v, dt, force]) => [
      id,
      (spec, sim) => {
        assert.equal(spec.mechanism.kind, 'vertical_impact');
        const event = sim.events[0],
          before = sim.frames.find((f) => f.t === event.beforeT),
          after = sim.frames.find((f) => f.t === event.afterT);
        near(before.bodies.A.mass, mass);
        near(before.bodies.A.vel[1], -u, 0.0001);
        near(after.bodies.A.vel[1], v);
        near(after.totalMomentumY - before.totalMomentumY, mass * (v + u), 0.001);
        if (dt) {
          near(spec.mechanism.contactTime, dt);
          assert.ok(spec.conservationNotes.some((note) => note.includes(force + ' N')));
        }
        if (id === '18') {
          const buffered = applyPhysicsParameters(spec, { buffered: 1 });
          const other = runWebSimulation(buffered);
          near(other.events[0].afterT - other.events[0].beforeT, 0.05, 0.00001);
          near(other.frames.at(-1).bodies.A.vel[1], 0);
        }
        if (id === '19') assert.match(spec.conservationNotes.join(' '), /1100 N·s/);
      },
    ]),
  ),
  14(spec) {
    assert.equal(spec.mechanism.kind, 'line_impacts');
    assert.ok(spec.parameters.some((k) => k.id === 'e'));
    for (const [e, v, w] of [
      [0.6, -4, 2],
      [1, -7, 3],
    ]) {
      const sim = runWebSimulation(applyPhysicsParameters(spec, { e }));
      const f = sim.frames.at(-1);
      near(f.bodies.A.vel[0], v);
      near(f.bodies.B.vel[0], w);
    }
  },
  22(spec, sim) {
    assert.equal(sim.events.length, 2);
    const first = sim.frames.find((f) => f.t === sim.events[0].t);
    near(first.bodies.C.vel[0], 1);
    near(first.bodies.A.vel[0], 6);
    near(sim.frames.at(-1).bodies.B.vel[0], 4);
    near(first.totalKe - sim.frames.at(-1).totalKe, 12);
    const alt = runWebSimulation(applyPhysicsParameters(spec, { elastic: 1 }));
    near(alt.frames.at(-1).bodies.B.vel[0], 8);
  },
  23(spec, sim) {
    assert.equal(sim.events.length, 3);
    const [first, wall, last] = sim.events.map((ev) => sim.frames.find((f) => f.t === ev.t));
    near(first.t, 0.5);
    near(first.bodies.A.vel[0], 2);
    near(first.bodies.B.vel[0], 6);
    near(wall.bodies.B.vel[0], -6);
    near(last.t - first.t, 0.5);
    near(last.bodies.A.vel[0], 0);
    near(last.bodies.B.vel[0], 0);
    near(wall.totalKe - last.totalKe, 24);
  },

  '06'(spec, sim) {
    assert.equal(spec.mechanism.kind, 'rod_fall');
    const { upperMass, lowerMass, length } = spec.mechanism;
    near(upperMass / lowerMass, 2);
    near(sim.frames.find((f) => f.t === sim.events[0].t).bodies.B.pos[0], (2 * length) / 3);
  },
  13(spec, sim) {
    assert.equal(spec.mechanism.kind, 'force_graph');
    near(spec.mechanism.mass, 0.2);
    for (const [t, v] of [
      [0, 0],
      [1, 5],
      [2, 10],
      [2.5, 8.75],
      [3, 5],
      [4, 0],
    ])
      near(sim.frames.find((f) => f.t === t).bodies.A.vel[0], v);
  },
  15(spec, sim) {
    assert.equal(spec.mechanism.kind, 'collision_graph');
    const impact = sim.frames.find((f) => f.t === 1);
    near(impact.bodies.A.mass, 0.2);
    near(impact.bodies.A.vel[0], 0.2);
    near(impact.bodies.B.vel[0], 0.8);
    near(sim.frames.find((f) => f.t === 2).bodies.B.vel[0], 0.64);
    near(sim.frames.at(-1).t, 6);
  },
  26(spec, sim) {
    assert.equal(spec.mechanism.kind, 'arc_stick_belt');
    const [hit, exit] = sim.events.map((e) => sim.frames.find((f) => f.t === e.t));
    near(hit.bodies.A.vel[0], 4);
    near(exit.bodies.A.vel[0], 6);
    near(exit.bodies.B.vel[0], 6);
    near(exit.bodies.A.pos[0], 5);
    near(exit.t - hit.t, 1);
    assert.match(spec.conservationNotes.join(' '), /60 N/);
    assert.match(spec.conservationNotes.join(' '), /0\.2，.*8 J/);
  },
};
for (const [id, verify] of Object.entries(cases)) {
  test('live photo PHY-' + id, { skip: process.env.ZHIXU_TEST_LIVE_PHYSICS !== '1' }, async () => {
    const png = await readFile(new URL(`../../docs/test/physics/PHY-${id}.png`, import.meta.url));
    const { spec } = await generatePhysicsScene(
      { title: '我的物理题', text: '', conditions: [], questions: ['分析题图'], uncertainties: [] },
      'data:image/png;base64,' + png.toString('base64'),
    );
    verify(spec, await simulatePhysicsScene(spec));
  });
}

for (const [name, text, check] of [
  [
    '镜像切线入轨',
    '质量 1 kg 的物块以 1 m/s 水平向右抛出，沿切线进入凹形固定圆弧的右上端，入口半径高于水平 30°，半径 0.4 m。物块滑至最低点后向左滑上静止且足够长的 0.5 kg 木板，地面光滑，木板最终速度大小为 2 m/s。g=10，求摩擦功。',
    (spec, sim) => {
      assert.equal(spec.mechanism.kind, 'motion_stages');
      near(sim.frames.at(-1).bodies.M.vel[0], -2);
    },
  ],
  [
    '斜抛同高落地',
    '质量 0.5 kg 的小球从平地以 10 m/s 的速度向左上方抛出，与水平夹角 30°，回到同一高度。取 g=10 m/s²，忽略空气阻力，求射程。',
    (spec, sim) => {
      assert.equal(spec.mechanism.kind, 'straight_flight');
      near(sim.frames.at(-1).bodies.m.pos[0], -Math.sqrt(75));
    },
  ],
  [
    '独立木板',
    '光滑地面上静止的 2 kg 长木板，质量 1 kg 的滑块从左端向右以 6 m/s 滑上，板足够长，板面动摩擦因数为 0.4。g=10，求两者第一次共速的时间。',
    (spec, sim) => {
      assert.equal(spec.mechanism.kind, 'motion_stages');
      near(sim.frames.at(-1).t, 1);
      near(sim.frames.at(-1).bodies.M.vel[0], 2);
    },
  ],
])
  test('live transfer ' + name, { skip: process.env.ZHIXU_TEST_LIVE_PHYSICS !== '1' }, async () => {
    const { spec } = await generatePhysicsScene({
      title: '物理题',
      text,
      conditions: [],
      questions: [],
      uncertainties: [],
    });
    check(spec, await simulatePhysicsScene(spec));
  });
