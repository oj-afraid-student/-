import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { applyPhysicsParameters, physicsSceneSchema } =
  await import('../src/features/physics/scene-spec.ts');
const { PHYSICS_STUDIO_EXAMPLES, physicsStudioExample, matchPhysicsTemplate } =
  await import('../src/features/physics/studio-examples.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');

const close = (actual, expected, eps = 0.05) =>
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ≈ ${expected} (tol ${eps})`);

test('all physics studio presets pass schema and simulate cleanly', () => {
  for (const preset of PHYSICS_STUDIO_EXAMPLES) {
    const parsed = physicsSceneSchema.parse(preset.spec);
    const sim = runWebSimulation(parsed);
    assert.ok(sim.frames.length > 50, `${preset.id} produced too few frames`);
    assert.equal(sim.engine, 'web-fallback');
  }
});

test('elastic collision conserves horizontal momentum and kinetic energy', () => {
  const spec = physicsStudioExample('collision').spec;
  const sim = runWebSimulation(spec);
  const f0 = sim.frames[0];
  const fEnd = sim.frames[sim.frames.length - 1];
  assert.ok(sim.events.some((e) => e.label.includes('碰撞')));
  close(f0.totalMomentumX, 8.0, 1e-3);
  close(fEnd.totalMomentumX, 8.0, 1e-3);
  close(f0.totalKe, 16.0, 1e-3);
  close(fEnd.totalKe, 16.0, 1e-3);
});

test('completely inelastic collision (e=0) conserves momentum and matches analytic KE loss', () => {
  const base = physicsStudioExample('collision').spec;
  const spec = applyPhysicsParameters(base, { e: 0 });
  const sim = runWebSimulation(spec);
  const fEnd = sim.frames[sim.frames.length - 1];
  // mA=2, vA=4, mB=3, vB=0 -> v_common = 8/5 = 1.6, KE_final = 0.5*5*1.6^2 = 6.4 J
  close(fEnd.totalMomentumX, 8.0, 1e-3);
  close(fEnd.totalKe, 6.4, 0.05);
  close(fEnd.bodies.A.vel[0], 1.6, 0.05);
  close(fEnd.bodies.B.vel[0], 1.6, 0.05);
});

test('spring-cart system conserves zero total horizontal momentum on smooth ground', () => {
  const spec = physicsStudioExample('spring-cart').spec;
  const sim = runWebSimulation(spec);
  for (const frame of sim.frames) {
    close(frame.totalMomentumX, 0, 0.06);
  }
});

test('movable quarter-circle arc track conserves horizontal momentum while climbing', () => {
  const spec = physicsStudioExample('arc-track').spec;
  const sim = runWebSimulation(spec);
  const p0 = sim.frames[0].totalMomentumX;
  assert.ok(sim.events.some((e) => e.label.includes('滑入')));
  for (const frame of sim.frames) {
    close(frame.totalMomentumX, p0, 0.08);
  }
});

test('mid-air recoil explosion conserves horizontal momentum before landing and increases KE', () => {
  const spec = physicsStudioExample('recoil').spec;
  const sim = runWebSimulation(spec);
  const before = sim.frames.find((f) => Math.abs(f.t - 0.1) < 0.015);
  const after = sim.frames.find((f) => Math.abs(f.t - 0.35) < 0.015);
  assert.ok(before && after);
  close(before.totalMomentumX, after.totalMomentumX, 0.05);
  assert.ok(after.totalKe > before.totalKe + 1.0, 'explosion should increase kinetic energy');
});

test('template matcher maps momentum problem texts to expected templates', () => {
  const arc = matchPhysicsTemplate({
    title: '小球滑上可动圆弧轨道',
    text: '光滑水平面上放置1/4圆弧轨道，小球以初速度滑上圆弧轨道。',
    conditions: [],
    questions: ['求最高点共同速度'],
    uncertainties: [],
  });
  assert.equal(arc.templateId, 'movable_arc_track');

  const inelastic = matchPhysicsTemplate({
    title: '两滑块完全非弹性碰撞',
    text: '光滑水平面上两滑块发生完全非弹性碰撞并粘在一起共速。',
    conditions: [],
    questions: ['求共同速度'],
    uncertainties: [],
  });
  assert.equal(inelastic.templateId, 'inelastic_collision');
});

const { makeMechanismScene } = await import('../src/features/physics/mechanisms.ts');
const { mechanismSchema } = await import('../src/features/physics/mechanism-schema.ts');
const simulateModel = (p) => runWebSimulation(makeMechanismScene(mechanismSchema.parse(p)));
const at = (sim, t) => sim.frames.reduce((a, b) => (Math.abs(a.t - t) < Math.abs(b.t - t) ? a : b));

test('grounded rod preserves length, horizontal momentum and energy across elastic impact', () => {
  for (const [upperMass, lowerMass, length] of [
    [2, 1, 1],
    [3, 2, 1.7],
  ]) {
    const sim = simulateModel({ kind: 'rod_fall', upperMass, lowerMass, length, gravity: 10 });
    const initial = sim.frames[0];
    for (const f of sim.frames) {
      const { A, B } = f.bodies;
      close(Math.hypot(A.pos[0] - B.pos[0], A.pos[1] - B.pos[1]), length, 1e-8);
      close(f.totalMomentumX, 0, 1e-8);
      close(f.totalKe + f.totalPe, initial.totalKe + initial.totalPe, 0.002);
    }
    const impact = at(sim, sim.events[0].t);
    close(impact.bodies.B.pos[0], (upperMass * length) / (upperMass + lowerMass), 1e-6);
    assert.ok(impact.bodies.A.vel[1] > 0);
    close(sim.frames.at(-1).bodies.A.pos[1], initial.bodies.A.pos[1], 1e-8);
  }
});

test('integrates a signed force graph and updates all frames after a mass edit', () => {
  const p = {
    kind: 'force_graph',
    mass: 0.2,
    initialSpeed: 0,
    knots: [
      [0, 0],
      [1, 2],
      [3, -2],
      [4, 0],
    ],
  };
  const spec = makeMechanismScene(p);
  for (const m of [0.2, 0.4]) {
    const sim = runWebSimulation(applyPhysicsParameters(spec, { mass: m }));
    for (const [t, impulse] of [
      [0, 0],
      [1, 1],
      [2, 2],
      [2.5, 1.75],
      [3, 1],
      [4, 0],
    ])
      close(at(sim, t).bodies.A.vel[0], impulse / m, 1e-8);
    close(at(sim, 4).bodies.A.pos[0], 4 / m, 1e-8);
  }
  assert.equal(
    mechanismSchema.safeParse({
      ...p,
      knots: [
        [0, 2],
        [0, -2],
      ],
    }).success,
    false,
  );
});

test('collision graph separates incoming speed, impact and stopping times', () => {
  const sim = simulateModel({
    kind: 'collision_graph',
    massB: 0.2,
    impactTime: 1,
    initialA: 1.2,
    beforeA: 1,
    afterA: 0.2,
    afterB: 0.8,
    stopB: 6,
  });
  const { A, B } = at(sim, 1).bodies;
  close(A.mass, 0.2);
  close(A.vel[0], 0.2);
  close(B.vel[0], 0.8);
  close(at(sim, 1).totalMomentumX, 0.2, 1e-8);
  close(at(sim, 1).totalKe, 0.068, 1e-8);
  close(at(sim, 2).bodies.A.vel[0], 0, 1e-8);
  close(at(sim, 2).bodies.B.vel[0], 0.64, 1e-8);
  close(at(sim, 6).bodies.B.vel[0], 0, 1e-8);
});

test('quarter circle releases from rest, impact sticks, belt slip ends at exit, then free flight', () => {
  const sim = simulateModel({
    kind: 'arc_stick_belt',
    radius: 3.2,
    length: 5,
    beltSpeed: 6,
    massA: 2,
    massB: 2,
    gravity: 10,
  });
  const [hit, exit] = sim.events.map((e) => e.t);
  const pre = at(sim, hit - 0.021).bodies.A;
  close(Math.hypot(...pre.vel) ** 2 / 2 + 10 * (pre.pos[1] - 0.29), 32, 0.001);
  for (const id of ['A', 'B']) {
    close(at(sim, hit).bodies[id].vel[0], 4, 1e-8);
    close(at(sim, exit).bodies[id].vel[0], 6, 1e-8);
  }
  close(exit - hit, 1, 1e-8);
  close(at(sim, exit).bodies.A.pos[0], 5, 1e-8);
  close(sim.frames.at(-1).bodies.A.vel[1], -4, 1e-8);
});

test('a stuck pair shares later impulses as a combined mass', () => {
  const spec = makeMechanismScene(
    mechanismSchema.parse({
      kind: 'line_impacts',
      objects: [
        { id: 'L', mass: 2, x: -3, v: 3 },
        { id: 'M', mass: 1, x: 0, v: 0 },
        { id: 'R', mass: 3, x: 2, v: 0 },
      ],
      impacts: [
        { a: 'L', b: 'M', e: 0 },
        { a: 'M', b: 'R', e: 1 },
      ],
    }),
  );
  const sim = runWebSimulation(spec);
  const last = sim.frames.at(-1);
  close(last.bodies.L.vel[0], 0, 1e-8);
  close(last.bodies.M.vel[0], 0, 1e-8);
  close(last.bodies.R.vel[0], 2, 1e-8);
  for (const f of sim.frames) close(f.totalMomentumX, 6, 1e-8);
});

test('rejects a collision schedule that would pass through the intervening mass', () => {
  assert.throws(
    () =>
      simulateModel({
        kind: 'line_impacts',
        objects: [
          { id: 'A', mass: 1, x: 0, v: 5 },
          { id: 'B', mass: 2, x: 1, v: 0 },
          { id: 'C', mass: 3, x: 4, v: 0 },
        ],
        impacts: [{ a: 'A', b: 'C', e: 1 }],
      }),
    /穿过/,
  );
});

test('vertical impact keeps signed momentum, mass conversion and contact interval separate', () => {
  const sim = simulateModel({
    kind: 'vertical_impact',
    mass: 0.08,
    incoming: { kind: 'speed', value: -4 },
    outgoing: { kind: 'speed', value: 2 },
    contactTime: 0.08,
    gravity: 10,
  });
  const e = sim.events[0];
  close(at(sim, e.afterT).totalMomentumY - at(sim, e.beforeT).totalMomentumY, 0.48, 0.00001);
  assert.ok(sim.frames.every((f) => f.t <= e.beforeT + 1e-9 || f.t >= e.afterT));
});

test('two-ball photo scene can vary second mass without altering the original elastic collision', () => {
  const spec = makeMechanismScene(
    mechanismSchema.parse({
      kind: 'line_impacts',
      shape: 'ball',
      objects: [
        { id: 'A', mass: 1, x: -2, v: 6 },
        { id: 'B', mass: 2, x: 0, v: 0 },
      ],
      impacts: [{ a: 'A', b: 'B', e: 1 }],
    }),
  );
  const changed = applyPhysicsParameters(spec, { middleMass: 1 });
  for (const [scene, a, b] of [
    [spec, -2, 4],
    [changed, 0, 6],
  ]) {
    const last = runWebSimulation(scene).frames.at(-1);
    close(last.bodies.A.vel[0], a, 1e-8);
    close(last.bodies.B.vel[0], b, 1e-8);
    close(last.totalMomentumX, 6, 1e-8);
    close(last.totalKe, 18, 1e-8);
  }
});
