import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { readArcTransfer } = await import('../src/server/ai/physics-arc-transfer.ts');
const { readFlightArcImpact } = await import('../src/server/ai/physics-flight-arc.ts');
const { readPendulum } = await import('../src/server/ai/physics-pendulum.ts');
const { readRepeated } = await import('../src/server/ai/physics-repeated.ts');
const { readCartArc } = await import('../src/server/ai/physics-cart-arc.ts');
const { sanitizeGeneralScene } = await import('../src/server/ai/physics-general-composer.ts');
const {
  detectMomentumFamilies,
  buildFocusedMomentumPrompt,
  normalizeModelPayload,
  normalizePrimitiveScene,
  recoverMomentumScene,
  readSpringBumperCart,
  readInclineCollision,
  readTwoBlocksPlank,
} = await import('../src/server/ai/physics-momentum-router.ts');
const { makeMechanismScene } = await import('../src/features/physics/mechanisms.ts');
const { runWebSimulation } = await import('../src/features/physics/web-simulator.ts');
const { physicsSceneSchema } = await import('../src/features/physics/scene-spec.ts');

test('uploaded problem 1: wall spring + elastic collision + movable quarter arc (and phrasing variant)', () => {
  const stem =
    '如图所示，置于光滑水平面上的轻弹簧左端固定，右端放置质量为2m的小球A，小球A置于弹簧原长位置。质量为m的小球B和质量为4m、半径为R的光滑四分之一圆弧体C静止在足够长的光滑水平面上，圆弧体C的水平面刚好与圆弧面的最底端相切。用力向左推动小球A压缩弹簧，由静止释放小球A后A与小球B发生弹性碰撞。小球B运动到圆弧体的最高点时，恰好与圆弧体相对静止。两小球均可视为质点，重力加速度为g。';
  const parsed = readArcTransfer(stem);
  assert.ok(parsed, 'problem 1 should parse into arc_transfer');
  assert.equal(parsed.model.kind, 'arc_transfer');
  assert.equal(parsed.model.spring, true);
  assert.equal(parsed.model.entry.kind, 'top');
  const spec = makeMechanismScene(parsed.model);
  const sim = runWebSimulation(spec);
  assert.ok(sim.frames.length > 50);

  // Variant phrasing: "圆弧槽" + "静置在光滑水平面上"
  const variant =
    '光滑水平面上静置一质量为4m、半径为R的光滑四分之一圆弧槽C，质量为m的小球B静止在水平面上。质量为2m的小球A被左端固定弹簧弹出后与B发生弹性碰撞，B滑上圆弧槽恰好到达最高点。重力加速度为g。';
  const parsedVariant = readArcTransfer(variant);
  assert.ok(parsedVariant, 'arc_transfer phrasing variant should also parse');
  assert.equal(parsedVariant.model.kind, 'arc_transfer');
});

test('uploaded problem 2: elevated platform elastic collision + bidirectional projectile + fixed circular arc', () => {
  const stem =
    '如图所示，可视为质点的小球A、B放置在光滑水平平台上。现使小球A以一定初速度沿水平平台向右运动，小球A、B发生弹性碰撞（碰撞时间极短）。碰撞后小球A从平台左边缘飞出，落到比平台低h=0.8m的水平地面时离平台左边缘的水平位移x=0.4m。小球B从平台右边缘飞出后刚好沿切线进入固定的竖直光滑圆弧轨道的D点，且恰好能通过圆弧轨道最高点C。已知小球B的质量m2=2kg，圆弧轨道的轨道半径R=0.4m，D点和圆弧轨道圆心O点的连线与竖直方向的夹角θ=60°，重力加速度大小g=10m/s²。';
  const parsed = readFlightArcImpact(stem);
  assert.ok(parsed, 'problem 2 should parse into flight_arc_impact');
  assert.equal(parsed.model.kind, 'flight_arc_impact');
  assert.equal(parsed.model.height, 0.8);
  assert.equal(parsed.model.distance, 0.4);
  assert.equal(parsed.model.radius, 0.4);
  assert.equal(parsed.model.angleDeg, 60);
  assert.equal(parsed.model.massB, 2);
  const spec = makeMechanismScene(parsed.model);
  const sim = runWebSimulation(spec);
  assert.ok(sim.frames.length > 50);

  // Variant phrasing: "高台"
  const variant = stem.replaceAll('平台', '高台');
  const parsedVariant = readFlightArcImpact(variant);
  assert.ok(parsedVariant, '高台 variant should parse into flight_arc_impact');
});

test('uploaded problem 3: pendulum impact + block on cart with rough flat deck and quarter arc', () => {
  const stem =
    '如图所示，质量M=3kg的小车静止在光滑水平面上，其上表面有长度s=2m的粗糙水平轨道（位于左侧）和半径R=0.25m的光滑四分之一圆弧轨道（位于右侧），圆弧轨道与水平轨道相切于圆弧轨道最低点。质量m0=1kg的物块静止于小车最左端，质量m=0.5kg的小球用不可伸长的轻绳悬挂于O点正下方，并轻靠在物块左侧。现将轻绳拉直到与O等高处，由静止释放小球，小球运动到最低点时与物块发生弹性碰撞，碰撞时间极短。碰撞后，撤去小球，物块沿着小车上的轨道运动。已知轻绳长L=1.8m，物块与小车水平轨道间的动摩擦因数μ=0.1，重力加速度g取10m/s²。';
  const parsed = readPendulum(stem);
  assert.ok(parsed, 'problem 3 should parse into string_pendulum');
  assert.equal(parsed.model.kind, 'string_pendulum');
  assert.equal(parsed.model.length, 1.8);
  assert.equal(parsed.model.bobMass, 0.5);
  assert.equal(parsed.model.hit?.blockMass, 1);
  assert.equal(parsed.model.hit?.cart?.cartMass, 3);
  assert.equal(parsed.model.hit?.cart?.distance, 2);
  assert.equal(parsed.model.hit?.cart?.radius, 0.25);
  assert.equal(parsed.model.hit?.cart?.friction, 0.1);
  const spec = makeMechanismScene(parsed.model);
  const sim = runWebSimulation(spec);
  assert.ok(sim.frames.length > 50);
});

test('momentum router detects sub-families and builds focused compact prompts', () => {
  const f1 = detectMomentumFamilies(
    '光滑水平高台上A、B弹性碰撞后分别飞出，B沿切线进入竖直圆弧轨道',
  );
  assert.ok(f1.includes('flight_arc'));
  const f2 = detectMomentumFamilies('轻绳悬挂摆球与小车左端物块碰撞');
  assert.ok(f2.includes('pendulum'));
  const prompt = buildFocusedMomentumPrompt(f2, {
    symbol: 'SYM',
    lineImpact: 'LINE',
    springImpact: 'SPRING',
    transport: 'TRANS',
  });
  assert.ok(prompt && prompt.includes('string_pendulum'));
  assert.ok(!prompt.includes('flight_arc_impact'));
});

test('payload normalizers repair nested type->kind, unit strings, and 2D primitive vectors', () => {
  const model = normalizeModelPayload({
    type: 'arc_transfer',
    massA: '2 kg',
    massB: '1 kg',
    arcMass: '4 kg',
    radius: '1 m',
    gravity: '10',
    direction: 'right',
    spring: true,
    entry: { type: 'top' },
  });
  assert.deepEqual(model, {
    kind: 'arc_transfer',
    massA: 2,
    massB: 1,
    arcMass: 4,
    radius: 1,
    gravity: 10,
    direction: 'right',
    spring: true,
    entry: { kind: 'top' },
  });

  const rawScene = normalizePrimitiveScene({
    title: '两球碰撞',
    bodies: [
      {
        type: 'ball',
        id: 'A',
        label: 'A',
        mass: 2,
        radius: 0.35,
        position: [-2, 0.1],
        velocity: [4, 0],
      },
      {
        type: 'block',
        id: 'B',
        label: 'B',
        mass: 3,
        size: [0.8, 0.6],
        position: [1, 0.1],
        velocity: [0, 0],
      },
    ],
  });
  const checked = physicsSceneSchema.safeParse(rawScene);
  assert.ok(checked.success, 'normalized 2D primitive scene should satisfy schema');
  assert.equal(checked.data.bodies[0].position[1], 0.35);
  assert.equal(checked.data.bodies[1].position[1], 0.3);
});

test('momentum fallback synthesizer recovers general collision, plank, and recoil problems but rejects non-momentum topics', () => {
  const collision = recoverMomentumScene(
    '光滑水平面上质量为2kg的小球A以6m/s的速度向右运动，与静止的质量为4kg的小球B发生弹性碰撞。',
    '',
  );
  assert.ok(collision && collision.spec.mechanism?.kind === 'line_impacts');

  const recoil = recoverMomentumScene(
    '炮弹在空中水平飞行时突然爆炸分裂为质量为1kg和3kg的两块，求爆炸后两块速度关系。',
    '',
  );
  assert.ok(recoil && recoil.spec.mechanism?.kind === 'separation');

  const plank = recoverMomentumScene(
    '光滑水平面上静置一质量为2kg、长度4m的长木板，质量为1kg的滑块以5m/s的速度滑上木板，动摩擦因数为0.2。',
    '',
  );
  assert.ok(plank && plank.spec.mechanism?.kind === 'free_plank');

  const nonMomentum = recoverMomentumScene(
    '一质量为m、电荷量为q的带电粒子垂直进入匀强磁场，求其在磁场中做圆周运动的半径。',
    '',
  );
  assert.equal(nonMomentum, null);
});

test('semicircle track with criticalTop + bottom elastic collision + sliding plank (Example 4 pattern)', () => {
  const spec = makeMechanismScene({
    kind: 'motion_stages',
    shape: 'block',
    mass: 1,
    gravity: 10,
    stages: [
      {
        kind: 'fixed_arc',
        radius: 0.32,
        entryElevationDeg: 90,
        exitDirection: 'right',
        entrySpeed: null,
        criticalTop: true,
        smooth: true,
        frictionWork: null,
        bottomSpeed: null,
      },
      {
        kind: 'sliding_plank',
        mass: 3,
        direction: 'right',
        entrySpeed: null,
        finalCommonSpeed: null,
        kineticFriction: 0.2,
        impact: { targetMass: 1, restitution: 1 },
      },
    ],
  });
  const track = spec.bodies.find((b) => b.id === 'track');
  assert.ok(track && track.kind === 'arc_track' && track.sweepDeg === 180);
  assert.ok(spec.bodies.some((b) => b.id === 'b'));
  const sim = runWebSimulation(spec);
  assert.ok(sim.frames.length > 50);
  // v_E = sqrt(10 * 0.32) = sqrt(3.2), v_G = sqrt(5 * 10 * 0.32) = 4.0 m/s
  // Equal-mass elastic collision -> b gets 4.0 m/s, common speed with M=3kg plank -> 1.0 m/s
  const last = sim.frames[sim.frames.length - 1];
  assert.ok(
    Math.abs(last.bodies.b.vel[0] - 1.0) < 0.05,
    `expected v_b ≈ 1.0, got ${last.bodies.b.vel[0]}`,
  );
  assert.ok(
    Math.abs(last.bodies.M.vel[0] - 1.0) < 0.05,
    `expected v_M ≈ 1.0, got ${last.bodies.M.vel[0]}`,
  );
});

test('Example 3: spring bumper separation followed by block A sliding onto wheeled cart M', () => {
  const stem =
    '【例3】如图，足够长的水平轨道 ab 光滑，在轨道 ab 上放着质量分别为 m_A=2kg、m_B=1kg 的物块 A、B（均可视为质点），B 的左端水平拴接一轻质弹簧。轨道左侧光滑水平地面上停着一辆质量 M=2kg、长 L=0.5m 的小车，小车上表面与轨道 ab 等高。现给 B 物体以 v_0=3m/s 向左运动的初速度，已知 A 滑上小车前已经与弹簧分离，A 与小车之间的动摩擦因数 μ=0.2，g 取 10m/s²。';
  const parsed = readSpringBumperCart(stem);
  assert.ok(parsed, 'Example 3 should parse into spring_bumper with cart');
  assert.equal(parsed.model.kind, 'spring_bumper');
  assert.equal(parsed.model.cart?.side, 'left');
  assert.equal(parsed.model.cart?.mass, 2);
  assert.equal(parsed.model.cart?.length, 0.5);
  assert.equal(parsed.model.cart?.friction, 0.2);

  const spec = makeMechanismScene(parsed.model);
  const cartBody = spec.bodies.find((b) => b.id === 'C');
  assert.ok(cartBody && cartBody.kind === 'plank' && cartBody.wheeled === true);

  const sim = runWebSimulation(spec);
  assert.ok(sim.frames.length > 60);
  const first = sim.frames[0];
  const last = sim.frames[sim.frames.length - 1];
  // Total horizontal momentum P_x = m_B * (-3) = -3 kg·m/s conserved across spring + cart!
  assert.ok(Math.abs(first.totalMomentumX - -3) < 0.05);
  assert.ok(Math.abs(last.totalMomentumX - -3) < 0.05);
  // Final velocities: v_B = +1 m/s, v_A = v_C = -1 m/s
  assert.ok(Math.abs(last.bodies.B.vel[0] - 1.0) < 0.05);
  assert.ok(Math.abs(last.bodies.A.vel[0] - -1.0) < 0.05);
  assert.ok(Math.abs(last.bodies.C.vel[0] - -1.0) < 0.05);
});

test('pendulum distinguishes ball hitting board/cart vs ball hitting block (with fractional mass & ground friction)', () => {
  const stem =
    '4. 如图所示，用长 l=2m 的绳子拴住一质量为 m0=15/22 kg 的小球，绳的一端固定在 O 点。小球运动到最低点与质量为 M=1.5kg 的木板发生弹性碰撞，木板最左端静止放一质量为 m=1kg 的物块，木板与地面动摩擦因数为 0.1，木板与物块间动摩擦因数为 0.3，g=10m/s²。';
  const parsed = readPendulum(stem);
  assert.ok(parsed, 'ball-hits-board problem should parse into string_pendulum');
  assert.equal(parsed.model.hit?.target, 'cart');
  assert.ok(Math.abs(parsed.model.bobMass - 15 / 22) < 1e-4);
  assert.equal(parsed.model.hit?.blockMass, 1);
  assert.equal(parsed.model.hit?.cart?.cartMass, 1.5);
  assert.equal(parsed.model.hit?.cart?.friction, 0.3);
  assert.equal(parsed.model.hit?.cart?.groundFriction, 0.1);

  const spec = makeMechanismScene(parsed.model);
  const sim = runWebSimulation(spec);
  assert.ok(sim.events.some((e) => e.label.includes('碰撞木板/小车')));
  // Right after impact, cart has non-zero speed while block starts from rest and accelerates
  const impactEvent = sim.events.find((e) => e.label.includes('碰撞木板/小车'));
  assert.ok(impactEvent);
  const justAfter = sim.frames.find((f) => f.t > impactEvent.t + 0.01);
  assert.ok(justAfter);
  assert.ok(justAfter.bodies.cart.vel[0] > 1.0, 'cart should receive impact impulse');
  assert.ok(
    justAfter.bodies.block.vel[0] < justAfter.bodies.cart.vel[0],
    'block should start slower than struck cart and accelerate by friction',
  );
});

test('purely symbolic wall_board problem automatically assigns physically valid representative values', () => {
  const stem =
    '【例3】一质量为 m 的木板 B（足够长）静止在光滑的水平面上，B 的右端与竖直挡板的距离为 s。一个质量为 3m 的小物块 A 以初速度 v_0 从 B 的左端水平滑上 B。设物块 A 可视为质点，A、B 间的动摩擦因数为 μ，木板 B 首次与挡板发生碰撞之前，A、B 已达到共同速度，B 与竖直挡板发生多次弹性碰撞，最终 A、B 静止（A 未碰墙），重力加速度为 g。';
  const parsed = readRepeated(stem);
  assert.ok(parsed && parsed.kind === 'wall_board', 'symbolic wall_board should parse');
  assert.equal(parsed.boardMass, 1);
  assert.equal(parsed.massB, 3);
  assert.equal(parsed.wallSide, 'right');
  assert.equal(parsed.gravity, 10);
  assert.equal(parsed.friction, 0.2);
  assert.ok(parsed.gap != null && parsed.gap > 0.75, 'auto gap should exceed s_min=0.75m');
  const spec = makeMechanismScene(parsed);
  const sim = runWebSimulation(spec);
  assert.ok(sim.frames.length > 60);
  assert.ok(sim.events.length >= 2, 'should include common-speed and wall rebound events');
});

test('inclined-plane board with lower baffle + repeated elastic collisions matches exact Gaokao answers', () => {
  const stem =
    '2. 如图所示，放置在足够长斜面上的木板 B 上表面光滑、下表面粗糙，下端有一挡板；滑块 A 可视为质点，A 与 B 挡板的距离 L=3m，A 与 B 上端的距离足够大，开始时 A、B 在外力的作用下均静止。现撤去外力，A 在运动过程中与 B 发生弹性碰撞，碰撞时间极短，已知斜面倾角 θ=37°，A 的质量为 1kg，B（连同挡板）的质量为 2kg，B 与斜面间的动摩擦因数为 0.5，重力加速度 g=10m/s²。求：(1) A、B 第一次碰撞后 B 的速率；(2) 第二次碰撞前最大距离；(3) 从开始到第三次碰撞摩擦生热。';
  const parsed = readInclineCollision(stem);
  assert.ok(parsed && parsed.model.kind === 'incline_collision');
  assert.equal(parsed.model.angleDeg, 37);
  assert.equal(parsed.model.massA, 1);
  assert.equal(parsed.model.massB, 2);
  assert.equal(parsed.model.gap, 3);
  assert.equal(parsed.model.onBoard, true);
  assert.equal(parsed.model.frictionA, 0);
  assert.equal(parsed.model.frictionB, 0.5);
  assert.equal(parsed.model.maxImpacts, 3);

  const spec = makeMechanismScene(parsed.model);
  assert.ok(spec.bodies.some((b) => b.kind === 'incline'));
  const sim = runWebSimulation(spec);
  assert.equal(sim.events.length, 3, 'should record all 3 elastic impacts');
  // 1st impact around t = 1.0 s -> v_B' ≈ 4.0 m/s
  assert.ok(Math.abs(sim.events[0].t - 1.0) < 0.05);
  const afterFirst = sim.frames.find((f) => f.t > sim.events[0].t + 0.02);
  assert.ok(afterFirst);
  const speedB1 = Math.hypot(afterFirst.bodies.B.vel[0], afterFirst.bodies.B.vel[1]);
  assert.ok(Math.abs(speedB1 - 4.0) < 0.08, `expected v_B' ≈ 4.0 m/s, got ${speedB1}`);
  // 3rd impact around t = 5.0 s
  assert.ok(Math.abs(sim.events[2].t - 5.0) < 0.15);
});

test('two blocks A and B sliding on baffled long plank C preserves 3 bodies, baffle template, and exact analytic speeds', () => {
  const stem =
    '2.（多选题）如图，C 是放在光滑水平面上的一块右端有固定挡板的长木板，在木板的上面有两块可视为质点的小滑块 A 和 B，A 的质量为 m、B 的质量为 2m、C 的质量为 3m，A、B 与木板间的动摩擦因数均为 μ。最初木板静止，A 以初速度 v_0 从 C 的左端、B 以初速度 2v_0 从木板中间某一位置同时以水平向右的方向滑上木板 C。在之后的运动过程中 B 恰好不与 C 的右挡板碰撞；重力加速度为 g。';
  const parsed = readTwoBlocksPlank(stem);
  assert.ok(parsed && parsed.model.kind === 'two_blocks_plank');
  assert.equal(parsed.model.massA, 1);
  assert.equal(parsed.model.massB, 2);
  assert.equal(parsed.model.boardMass, 3);
  assert.equal(parsed.model.baffle, 'right');
  // Ratio vB / vA = 2
  assert.equal(parsed.model.velocityB, 2 * parsed.model.velocityA);

  const spec = makeMechanismScene(parsed.model);
  assert.equal(spec.bodies.length, 3, 'must render both blocks A, B and baffled plank C');
  const plankC = spec.bodies.find((b) => b.id === 'C');
  assert.ok(plankC && plankC.kind === 'plank' && plankC.baffle === 'right');

  const sim = runWebSimulation(spec);
  const v0 = parsed.model.velocityA;
  const last = sim.frames[sim.frames.length - 1];
  // Final common speed = (1*v0 + 2*2v0) / (1+2+3) = 5/6 * v0
  assert.ok(Math.abs(last.bodies.A.vel[0] - (5 / 6) * v0) < 0.05);
  assert.ok(Math.abs(last.bodies.B.vel[0] - (5 / 6) * v0) < 0.05);
  assert.ok(Math.abs(last.bodies.C.vel[0] - (5 / 6) * v0) < 0.05);
  // Minimum speed of A during Phase 1 = 0.5 * v0
  const minVA = Math.min(...sim.frames.map((f) => f.bodies.A.vel[0]));
  assert.ok(Math.abs(minVA - 0.5 * v0) < 0.06, `expected min v_A ≈ ${0.5 * v0}, got ${minVA}`);
});

test('spring_cart_arc supports sufficiently long cart (足够长的小车) without explicit numeric length', () => {
  const stem =
    '58. 如图，半径 R=0.32m，光滑轨道 abcd 固定在竖直平面内，ab 水平，bcd 为半圆，在 b 处与 ab 相切，在直轨道 ab 上放着质量分别为 m_A=2kg、m_B=1kg 的物块 A、B（均可视为质点），用轻质细绳将 A、B 连接在一起，且 A、B 间夹着一根被压缩的轻质弹簧（未被拴接）。轨道左侧的光滑水平地面上停着一质量 M=2kg，足够长的小车，小车上表面与 ab 等高。现将细绳剪断。已知 A 与小车之间的动摩擦因数 μ=0.1，要满足 B 在竖直光滑轨道上运动时恰好经过最高点，g 取 10m/s²。';
  const parsed = readCartArc(stem);
  assert.ok(parsed && parsed.kind === 'spring_cart_arc');
  assert.equal(parsed.massA, 2);
  assert.equal(parsed.massB, 1);
  assert.equal(parsed.cartMass, 2);
  assert.equal(parsed.radius, 0.32);
  assert.equal(parsed.friction, 0.1);
  assert.ok(parsed.length >= 1.4, 'auto length should exceed s_rel = 1.0 m');
  const spec = makeMechanismScene(parsed);
  const sim = runWebSimulation(spec);
  assert.ok(sim.frames.length > 60);
});

test('general physics engine simulates composite conveyor + wheeled baffled cart (Problem 59) without per-problem parser', () => {
  const spec = physicsSceneSchema.parse({
    version: 1,
    templateId: 'custom_scene',
    title: '水平传送带 → 带挡板小车复合仿真',
    gravity: 10,
    duration: 5,
    dt: 0.01,
    ground: { y: -0.3, length: 30, defaultFriction: 0, restitution: 0.8, frictionZones: [] },
    bodies: [
      {
        kind: 'conveyor',
        id: 'belt',
        label: '传送带',
        length: 4.5,
        speed: 6,
        position: [-2.25, -0.14, 0],
        friction: 0.5,
        color: '#334155',
      },
      {
        kind: 'plank',
        id: 'cart',
        label: '小车 M',
        mass: 1,
        length: 4.5,
        thickness: 0.3,
        depth: 1.0,
        wheeled: true,
        baffle: 'right',
        baffleHeight: 0.6,
        baffleThickness: 0.18,
        groundFriction: 0,
        topFriction: 0.5,
        restitution: 1,
        position: [2.35, -0.15, 0],
        velocity: [0, 0, 0],
        color: '#475569',
      },
      {
        kind: 'block',
        id: 'A',
        label: '物块 A',
        mass: 1,
        size: [0.36, 0.36, 0.36],
        position: [-4.3, 0.18, 0],
        velocity: [1, 0, 0],
        friction: 0.5,
        restitution: 1,
        color: '#eb9860',
      },
    ],
  });
  const sim = runWebSimulation(spec);
  assert.ok(sim.frames.length > 100);
  // Block A accelerates on conveyor toward belt speed 6 m/s, then boards cart and transfers momentum to cart!
  const maxVA = Math.max(...sim.frames.map((f) => f.bodies.A.vel[0]));
  const maxVCart = Math.max(...sim.frames.map((f) => f.bodies.cart.vel[0]));
  assert.ok(maxVA > 4.5, `A should accelerate on conveyor, got maxVA=${maxVA}`);
  assert.ok(maxVCart > 1.5, `cart should accelerate after A boards it, got maxVCart=${maxVCart}`);
});

test('sanitizeGeneralScene repairs real LLM alias keys (beltSpeed, width, xMin, baffle:none, static)', () => {
  const messyLlm = {
    title: '传送带与带挡板小车',
    ground: { y: -0.3, frictionZones: [{ xMin: -5, xMax: 0, friction: 0.5 }] },
    bodies: [
      {
        kind: 'conveyor',
        id: 'belt',
        width: 4.5,
        height: 0.28,
        beltSpeed: 6,
        static: true,
        position: [-2.25, -0.14],
        friction: 0.5,
      },
      {
        kind: 'plank',
        id: 'cart',
        size: [4.0, 0.3, 1.0],
        friction: 0.5,
        baffle: 'right',
        static: false,
        position: [2.2, -0.15],
      },
      { kind: 'plank', id: 'dummy', baffle: 'none', position: [8, -0.15] },
      {
        kind: 'block',
        id: 'A',
        mass: 1,
        size: [0.36, 0.36],
        velocity: [1, 0],
        position: [-4.3, 0.18],
        static: false,
      },
    ],
  };
  const clean = sanitizeGeneralScene(messyLlm);
  const parsed = physicsSceneSchema.safeParse(clean);
  assert.ok(parsed.success, 'sanitized messy LLM output must satisfy strict physicsSceneSchema');
  const belt = parsed.data.bodies.find((b) => b.id === 'belt');
  assert.ok(belt && belt.kind === 'conveyor' && belt.speed === 6 && belt.length === 4.5);
  const cart = parsed.data.bodies.find((b) => b.id === 'cart');
  assert.ok(cart && cart.kind === 'plank' && cart.baffle === 'right' && cart.topFriction === 0.5);
});

test('Problem 59 full general composite (fixed left rail + conveyor + rough/smooth cart + right springBumper) matches exact momentum & energy', () => {
  const spec = physicsSceneSchema.parse({
    version: 1,
    templateId: 'custom_scene',
    title: '第59题：光滑水平面 + 传送带 + 小车与轻弹簧',
    gravity: 10,
    duration: 4.5,
    dt: 0.01,
    ground: { y: -0.3, length: 30, defaultFriction: 0, restitution: 0.8, frictionZones: [] },
    bodies: [
      {
        kind: 'plank',
        id: 'left_rail',
        label: '左侧光滑水平面',
        mass: 100,
        length: 2.0,
        thickness: 0.3,
        depth: 1.0,
        position: [-5.5, -0.15, 0],
        velocity: [0, 0, 0],
        groundFriction: 0,
        topFriction: 0,
        restitution: 1,
        wheeled: false,
        fixed: true,
        color: '#64748b',
      },
      {
        kind: 'conveyor',
        id: 'belt',
        label: '传送带',
        length: 4.5,
        speed: 6,
        position: [-2.25, -0.14, 0],
        friction: 0.5,
        color: '#226874',
      },
      {
        kind: 'plank',
        id: 'cart',
        label: '小车 M',
        mass: 1,
        length: 2.4,
        thickness: 0.3,
        depth: 1.0,
        wheeled: true,
        fixed: false,
        baffle: 'right',
        baffleHeight: 0.62,
        baffleThickness: 0.16,
        springBumper: { side: 'right', restLength: 1.2, stiffness: 40 },
        topFrictionZones: [
          { minLocalX: 0, maxLocalX: 1.04, mu: 0.5 },
          { minLocalX: 1.04, maxLocalX: 2.4, mu: 0 },
        ],
        groundFriction: 0,
        topFriction: 0.5,
        restitution: 1,
        position: [1.2, -0.15, 0],
        velocity: [0, 0, 0],
        color: '#475569',
      },
      {
        kind: 'block',
        id: 'A',
        label: '物块 A',
        mass: 1,
        size: [0.28, 0.28, 0.28],
        position: [-5.2, 0.14, 0],
        velocity: [1, 0, 0],
        friction: 0.5,
        restitution: 1,
        color: '#eb9860',
      },
    ],
  });
  const sim = runWebSimulation(spec);
  // 1. Block A never drops below y=0.14 (seamless height alignment!)
  const minY = Math.min(...sim.frames.map((f) => f.bodies.A.pos[1]));
  assert.ok(minY >= 0.13, `Block A should stay flush at y=0.14, got minY=${minY}`);
  // 2. Reaches exact belt speed 6.0 m/s before boarding cart
  const maxVA = Math.max(...sim.frames.map((f) => f.bodies.A.vel[0]));
  assert.ok(Math.abs(maxVA - 6.0) < 0.05, `expected v_exit ≈ 6.0 m/s, got ${maxVA}`);
  // 3. Compresses right spring bumper to ~4.5 J elastic potential energy
  const maxSpringPe = Math.max(...sim.frames.map((f) => f.springPe ?? 0));
  assert.ok(
    maxSpringPe > 3.8 && maxSpringPe < 5.2,
    `expected max springPe ≈ 4.5 J, got ${maxSpringPe}`,
  );
  // 4. Rebounds and locks at exact common velocity 3.0 m/s near left end P (conserving P_x = 6 kg·m/s)
  const last = sim.frames[sim.frames.length - 1];
  assert.ok(
    Math.abs(last.bodies.A.vel[0] - 3.0) < 0.08,
    `expected final v_A ≈ 3.0, got ${last.bodies.A.vel[0]}`,
  );
  assert.ok(
    Math.abs(last.bodies.cart.vel[0] - 3.0) < 0.08,
    `expected final v_cart ≈ 3.0, got ${last.bodies.cart.vel[0]}`,
  );
  assert.ok(
    Math.abs(last.totalMomentumX - 6.0) < 0.1,
    `expected totalMomentumX ≈ 6.0, got ${last.totalMomentumX}`,
  );
  const finalLocalX = last.bodies.A.pos[0] - (last.bodies.cart.pos[0] - 1.2);
  assert.ok(
    finalLocalX >= -0.05 && finalLocalX < 0.35,
    `A should stop right near left end P, got localX=${finalLocalX}`,
  );
});

test('sanitizeGeneralScene auto-converts far-field spring connector to plank.springBumper and clamps dt', () => {
  const messy = {
    physicsCheck: 'v_exit=6, v_common=3, x=0.9',
    title: '远端弹簧自动修正测试',
    dt: 0.002,
    duration: 7,
    ground: { y: -0.3 },
    bodies: [
      {
        kind: 'conveyor',
        id: 'belt',
        length: 4.5,
        speed: 6,
        position: [-2.25, 0, 0],
        friction: 0.5,
      },
      {
        kind: 'plank',
        id: 'cart',
        mass: 1,
        length: 2.4,
        thickness: 0.3,
        baffle: 'right',
        position: [1.2, -0.15, 0],
        frictionZones: [
          { minX: 0, maxX: 1.0, mu: 0.5 },
          { minX: 1.0, maxX: 2.4, mu: 0 },
        ],
      },
      { kind: 'block', id: 'A', mass: 1, position: [-4.3, 0.18, 0], velocity: [1, 0, 0] },
    ],
    connectors: [
      { kind: 'spring', id: 'S1', bodyA: 'A', bodyB: 'cart', stiffness: 40, restLength: 1.2 },
    ],
  };
  const parsed = physicsSceneSchema.parse(sanitizeGeneralScene(messy));
  assert.equal(parsed.dt, 0.01);
  assert.equal(
    parsed.connectors.length,
    0,
    'far-field spring connector must be converted out of connectors',
  );
  const belt = parsed.bodies.find((b) => b.id === 'belt');
  assert.ok(belt && belt.kind === 'conveyor' && Math.abs(belt.position[1] - -0.14) < 1e-6);
  const cart = parsed.bodies.find((b) => b.id === 'cart');
  assert.ok(cart && cart.kind === 'plank' && cart.springBumper?.side === 'right');
  assert.equal(cart.topFrictionZones?.length, 2);
});
