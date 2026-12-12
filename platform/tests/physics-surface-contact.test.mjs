import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { physicsSceneSchema } = await import('../src/features/physics/scene-spec.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const { makeMechanismScene } = await import('../src/features/physics/mechanisms.ts');
const { displayPose } = await import('../src/features/physics/track-geometry.ts');
const { physicsStudioExample } = await import('../src/features/physics/studio-examples.ts');
const { advanceBallOnInclines, inclineCollider } =
  await import('../src/features/physics/incline-contact.ts');

for (const facing of ['left', 'right'])
  for (const angle of [15, 45, 70])
    for (const radius of [0.1, 0.45]) {
      test('球面贴合抬高的斜面 ' + [facing, angle, radius].join(' '), () => {
        const theta = (angle * Math.PI) / 180,
          sign = facing === 'right' ? 1 : -1;
        const nx = sign * Math.sin(theta),
          ny = Math.cos(theta);
        const x = 3,
          y = 2,
          length = 6;
        const spec = physicsSceneSchema.parse({
          title: '小球滑下斜面',
          duration: 1,
          dt: 0.05,
          ground: { y: -4 },
          bodies: [
            {
              kind: 'incline',
              id: 'r',
              label: '斜面',
              angleDeg: angle,
              length,
              facing,
              position: [x, y, 0],
              friction: 0,
            },
            {
              kind: 'ball',
              id: 'm',
              label: '小球',
              radius,
              mass: 1,
              position: [x - sign * 5 * ny, y + 5 * Math.sin(theta) + radius, 0],
            },
          ],
        });
        const frames = runWebSimulation(spec).frames;
        for (const f of frames) {
          const [cx, cy] = f.bodies.m.pos;
          const along = -(cx - x) * sign * ny + (cy - y) * Math.sin(theta);
          if (along >= 0 && along <= length)
            assert.ok(Math.abs((cx - x) * nx + (cy - y) * ny - radius) < 0.00009);
        }
        assert.ok(Math.abs(frames.at(-1).bodies.m.pos[0] - frames[0].bodies.m.pos[0]) > 0.5);
      });
    }
test('高速落球跨过整个斜面时仍被首次接触拦截；深度不重合的球自由通过', () => {
  const ramp = inclineCollider(0, 2, 0, Math.PI / 4, 5, 'right', 0);
  const ball = { x: -1, y: 5, z: 0, radius: 0.25, vx: 0, vy: -500 };
  const off = { ...ball, z: 2 };
  advanceBallOnInclines(ball, [ramp], 0.01);
  assert.ok(ball.vx > 0 && ball.vy > -500);
  assert.ok((ball.x + ball.y - 2) / Math.sqrt(2) >= ball.radius - 1e-8);
  advanceBallOnInclines(off, [ramp], 0.01);
  assert.equal(off.y, 0);
  assert.equal(off.vy, -500);
});
test('小球可落到有限斜面的顶角、从侧面撞到立壁或从端点飞离', () => {
  const ramp = inclineCollider(0, 0, 0, Math.PI / 4, Math.sqrt(8), 'right', 0);
  const above = { x: -2, y: 4, z: 0, radius: 0.25, vx: 0, vy: -100 };
  advanceBallOnInclines(above, [ramp], 0.03);
  assert.ok(Math.abs(above.y - 2.25) < 1e-7);
  const side = { ...above, x: -4, y: 1, vx: 100, vy: 0 };
  advanceBallOnInclines(side, [ramp], 0.03);
  assert.ok(Math.abs(side.x + 2.25) < 1e-7);
  const away = { ...side, vx: -5 };
  advanceBallOnInclines(away, [ramp], 0.1);
  assert.ok(away.x < side.x - 0.49);
});
test('解析斜面质点保留物理坐标，小球球心沿法线偏移，出射位置连续', () => {
  for (const direction of ['left', 'right'])
    for (const angleDeg of [-60, 25]) {
      const spec = makeMechanismScene({
        kind: 'straight_flight',
        shape: 'ball',
        mass: 1,
        gravity: 10,
        speed: 8,
        direction,
        angleDeg,
        segments: [{ length: 2, friction: 0, appliedForce: 0 }],
        landingDrop: 2,
      });
      const ball = spec.bodies[0],
        rad = ((direction === 'right' ? 1 : -1) * angleDeg * Math.PI) / 180;
      for (const f of runWebSimulation(spec).frames) {
        const p = f.bodies.m.pos,
          q = displayPose(spec, ball, p).pos;
        assert.ok(Math.abs(q[0] - p[0] + ball.radius * Math.sin(rad)) < 1e-10);
        assert.ok(Math.abs(q[1] - p[1] - ball.radius * Math.cos(rad)) < 1e-10);
      }
    }
});
test('可动曲面上球心相对轨道的半径为 R-r', () => {
  const spec = physicsStudioExample('arc-track').spec;
  const sim = runWebSimulation(spec);
  const [ball, ramp] = spec.bodies;
  const start = sim.events.find((e) => e.label.includes('滑入')).t;
  const end = sim.events.find((e) => e.label.includes('滑离')).t;
  for (const f of sim.frames.filter((f) => f.t > start && f.t < end)) {
    const [x, y] = f.bodies.ball.pos,
      [tx, ty] = f.bodies.track.pos;
    assert.ok(
      Math.abs(Math.hypot(x - tx, y - ty - ramp.radius) - (ramp.radius - ball.radius)) < 0.0002,
    );
  }
});
test('平抛接圆弧后滑上木板，小球在各交界处连续且沿内侧相切', () => {
  const spec = physicsStudioExample('flight-arc-plank').spec;
  const ball = { ...spec.bodies[0], kind: 'ball', radius: 0.028 };
  const sim = runWebSimulation(spec);
  for (const f of sim.frames) {
    const p = displayPose(spec, ball, f.bodies.m.pos).pos;
    if (f.t >= sim.events[0].t && f.t <= sim.events[1].t)
      assert.ok(Math.abs(Math.hypot(p[0], p[1] - 0.4) - (0.4 - ball.radius)) < 1e-8);
    if (f.t >= sim.events[1].t) assert.ok(Math.abs(p[1] - ball.radius) < 1e-8);
  }
});
