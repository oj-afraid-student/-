import { makeArcTransferScene, arcTransferTimeline } from './arc-transfer';
import { inclineCollisionTimeline, makeInclineCollisionScene } from './incline-collision';
import { twoBlocksPlankTimeline, makeTwoBlocksPlankScene } from './two-blocks-plank';
import { flightArcImpactTimeline, makeFlightArcImpactScene } from './flight-arc-impact';
import { makeArcPlankScene, arcPlankTimeline } from './arc-plank';
import { makeWallBoardScene, wallBoardTimeline } from './wall-board';
import { makeReturnBeltScene, returnBeltTimeline } from './return-belt';
import { angularPath } from './angular-path';
import { makeSpringCartArcScene, springCartArcTimeline } from './spring-cart-arc';
import { beltTimeline, makeBeltScene } from './belt-motion';
import { exchangeTimeline, makeExchangeScene } from './momentum-exchange';
import { pendulumTimeline, makePendulumScene } from './string-pendulum';
import { forceProgramTimeline, makeForceProgramScene } from './force-program';
import {
  verticalSpringTimeline,
  makeVerticalSpringScene,
  inclineSpringTimeline,
  bumperTimeline,
  makeSpringImpactScene,
} from './spring-impact';
import { makeStraightScene, straightTimeline } from './straight-flight';
import { makeMotionScene, motionTimeline } from './motion-stages';
import { impactTimeline, makeImpactScene } from './impact-models';
import {
  physicsSceneSchema,
  type PhysicsSceneSpec,
  type SimulationResult,
  type SimulationFrame,
} from './scene-spec';
import type { Mechanism } from './mechanism-schema';

const blue = '#2f6feb';
const orange = '#ea753a';
const round = (x: number) => Number(x.toFixed(4));
const block = (id: string, mass: number, x: number, y = 0.15) => ({
  kind: 'block',
  id,
  label: id,
  mass,
  size: [0.3, 0.3, 0.35],
  position: [x, y, 0],
  color: id === 'A' ? orange : blue,
});

export function makeMechanismScene(p: Mechanism): PhysicsSceneSpec {
  const base = { mechanism: p, dt: 0.02, gravity: 'gravity' in p ? p.gravity : 10 };
  switch (p.kind) {
    case 'two_blocks_plank':
      return makeTwoBlocksPlankScene(p);
    case 'incline_collision':
      return makeInclineCollisionScene(p);
    case 'arc_transfer':
      return makeArcTransferScene(p);
    case 'flight_arc_impact':
      return makeFlightArcImpactScene(p);
    case 'string_pendulum':
      return makePendulumScene(p);
    case 'arc_plank_spring':
      return makeArcPlankScene(p);
    case 'wall_board':
      return makeWallBoardScene(p);
    case 'return_belt':
      return makeReturnBeltScene(p);
    case 'spring_cart_arc':
      return makeSpringCartArcScene(p);
    case 'belt_motion':
      return makeBeltScene(p);
    case 'relative_walk':
    case 'free_wedge':
    case 'free_plank':
    case 'separation':
      return makeExchangeScene(p);
    case 'force_program':
      return makeForceProgramScene(p);
    case 'vertical_spring_impact':
      return makeVerticalSpringScene(p);
    case 'incline_spring_impact':
    case 'spring_bumper':
      return makeSpringImpactScene(p);
    case 'straight_flight':
      return makeStraightScene(p);
    case 'motion_stages':
      return makeMotionScene(p);
    case 'vertical_impact':
    case 'line_impacts':
      return makeImpactScene(p);
    case 'rod_fall': {
      const ball = (id: string, mass: number, y: number) => ({
        kind: 'ball',
        id,
        label: id,
        mass,
        radius: 0.15,
        position: [0, y, 0],
        color: id === 'A' ? orange : blue,
      });
      return physicsSceneSchema.parse({
        ...base,
        title: '轻杆双球下摆与弹性反弹',
        summary: 'B 可沿光滑地面移动，轻杆保持定长。',
        duration: 10,
        bodies: [ball('A', p.upperMass, p.length + 0.15), ball('B', p.lowerMass, 0.15)],
        connectors: [{ kind: 'rod', id: 'AB', bodyA: 'A', bodyB: 'B', length: p.length }],
        conservationNotes: [
          `上球 ${p.upperMass} kg，下球 ${p.lowerMass} kg，杆长 ${p.length} m。符号量以代表值演示。`,
          '从竖直位置施加微小相对角速度，水平质心保持静止。',
          '触地瞬间杆水平，上球的竖直速度反向，随后沿原路径返回。',
        ],
      });
    }
    case 'force_graph':
      return physicsSceneSchema.parse({
        ...base,
        title: '分段合力驱动的直线运动',
        summary: '按原图的时间和力逐段积分，得到物块的速度与位移。',
        duration: p.knots.at(-1)![0],
        bodies: [block('A', p.mass, 0)],
        parameters: [
          {
            id: 'mass',
            label: '物块质量',
            unit: 'kg',
            target: 'body:A.mass',
            value: p.mass,
            min: Math.min(0.05, p.mass),
            max: Math.min(1000, Math.max(1, 2 * p.mass)),
            step: 0.01,
          },
        ],
        conservationNotes: [
          `图像折点（秒，牛）：${p.knots.map((v) => '(' + v.join(', ') + ')').join(' → ')}`.slice(
            0,
            200,
          ),
          '曲线与时间轴之间的有向面积给出动量变化。',
        ],
      });
    case 'collision_graph': {
      const massA = (p.massB * p.afterB) / (p.beforeA - p.afterA);
      const distance = ((p.initialA + p.beforeA) * p.impactTime) / 2;
      return physicsSceneSchema.parse({
        ...base,
        title: '两滑块碰撞的速度图像',
        summary: '按图像斜率模拟摩擦减速，在碰撞时刻切换两滑块速度。',
        duration: p.stopB,
        bodies: [block('A', massA, -distance - 0.15), block('B', p.massB, 0.15)],
        conservationNotes: [
          `碰撞时刻 ${p.impactTime} s，A 由 ${p.beforeA} 变为 ${p.afterA} m/s，B 由静止变为 ${p.afterB} m/s。`,
          `由碰撞前后总动量相等，A 的质量为 ${round(massA)} kg。B 在 ${p.stopB} s 停止。`,
        ],
      });
    }
    case 'arc_stick_belt': {
      const bottom = Math.sqrt(2 * p.gravity * p.radius);
      const shared = (bottom * p.massA) / (p.massA + p.massB);
      const accel = (p.beltSpeed ** 2 - shared ** 2) / (2 * p.length);
      const beltTime = (2 * p.length) / (p.beltSpeed + shared);
      const heat = Math.abs(accel * (p.massA + p.massB) * (p.beltSpeed * beltTime - p.length));
      return physicsSceneSchema.parse({
        ...base,
        title: '圆弧下滑、粘连碰撞与传送带',
        summary: '两物块在圆弧底端粘连，到带端恰好共速，随后水平飞出。',
        duration: Math.min(20, Math.max(1, 2 * Math.sqrt(p.radius / p.gravity) + beltTime + 0.4)),
        ground: { y: -3 },
        bodies: [
          {
            kind: 'arc_track',
            id: 'arc',
            label: '光滑圆弧',
            position: [0, 0, 0],
            radius: p.radius,
            facing: 'right',
            movable: false,
          },
          {
            kind: 'conveyor',
            id: 'belt',
            label: '传送带',
            length: p.length,
            speed: p.beltSpeed,
            position: [p.length / 2, 0, 0],
          },
          block('A', p.massA, -p.radius, p.radius + 0.29),
          block('B', p.massB, 0.3, 0.29),
        ],
        conservationNotes: [
          `底端碰前速度 ${round(bottom)} m/s，压力 ${round(p.massA * (p.gravity + bottom ** 2 / p.radius))} N，粘连后速度 ${round(shared)} m/s。`,
          `共速条件给出 μ = ${round(Math.abs(accel) / p.gravity)}，带上摩擦生热 ${round(heat)} J。`,
          '飞出后仅展示平抛初段，题目没有给出落地高度。',
        ],
      });
    }
  }
}

type Motion = [x: number, y: number, vx: number, vy: number];
type Sample = (t: number) => Record<string, Motion>;
type Event = SimulationResult['events'][number];

export function simulateMechanism(spec: PhysicsSceneSpec, p: Mechanism): SimulationResult {
  const events: Event[] = [];
  let duration = spec.duration;
  let springEnergy: ((t: number) => number) | undefined;
  let sample: Sample;
  let readings:
    | ((t: number) => Pick<SimulationFrame, 'frictionHeat' | 'trackNormal' | 'springLocked'>)
    | undefined;
  let keep = (t: number) => t >= 0;
  if (p.kind === 'string_pendulum' || p.kind === 'flight_arc_impact') {
    const m = p.kind === 'string_pendulum' ? pendulumTimeline(p) : flightArcImpactTimeline(p);
    sample = m.sample;
    duration = m.duration;
    events.push(...m.events);
    readings = m.readings;
  } else if (p.kind === 'two_blocks_plank') {
    const m = twoBlocksPlankTimeline(p);
    sample = m.sample;
    duration = m.duration;
    events.push(...m.events);
    readings = m.readings;
  } else if (p.kind === 'incline_collision') {
    const m = inclineCollisionTimeline(p);
    sample = m.sample;
    duration = m.duration;
    events.push(...m.events);
    readings = m.readings;
  } else if (p.kind === 'arc_plank_spring' || p.kind === 'arc_transfer') {
    const m = p.kind === 'arc_transfer' ? arcTransferTimeline(p) : arcPlankTimeline(p);
    sample = m.sample;
    duration = m.duration;
    events.push(...m.events);
    springEnergy = m.springEnergy;
    readings = m.readings;
  } else if (p.kind === 'spring_cart_arc' || p.kind === 'wall_board' || p.kind === 'return_belt') {
    const m =
      p.kind === 'wall_board'
        ? wallBoardTimeline(p)
        : p.kind === 'return_belt'
          ? returnBeltTimeline(p)
          : springCartArcTimeline(p);
    sample = m.sample;
    duration = m.duration;
    events.push(...m.events);
    if ('springEnergy' in m) springEnergy = m.springEnergy;
    readings = m.readings;
  } else if (
    p.kind === 'belt_motion' ||
    p.kind === 'free_plank' ||
    p.kind === 'free_wedge' ||
    p.kind === 'relative_walk' ||
    p.kind === 'separation'
  ) {
    const motion = p.kind === 'belt_motion' ? beltTimeline(p) : exchangeTimeline(p);
    sample = motion.sample;
    duration = motion.duration;
    events.push(...motion.events);
    if (p.kind !== 'belt_motion' || p.entry.kind === 'spring') springEnergy = motion.springEnergy;
  } else if (p.kind === 'force_program') {
    const m = forceProgramTimeline(p, { allowPartial: !!spec.preview });
    sample = m.sample;
    duration = m.duration;
    events.push(...m.events);
    springEnergy = m.springEnergy;
  } else if (p.kind === 'vertical_impact' || p.kind === 'line_impacts') {
    const m = impactTimeline(p, spec.parameters);
    sample = m.sample;
    duration = m.duration;
    keep = m.keep;
    events.push(...m.events);
  } else if (
    p.kind === 'incline_spring_impact' ||
    p.kind === 'spring_bumper' ||
    p.kind === 'vertical_spring_impact'
  ) {
    const motion =
      p.kind === 'incline_spring_impact'
        ? inclineSpringTimeline(p)
        : p.kind === 'vertical_spring_impact'
          ? verticalSpringTimeline(p)
          : bumperTimeline(p);
    sample = motion.sample;
    duration = motion.duration;
    springEnergy = motion.springEnergy;
    events.push(...motion.events);
  } else if (p.kind === 'motion_stages' || p.kind === 'straight_flight') {
    const timeline = p.kind === 'motion_stages' ? motionTimeline(p) : straightTimeline(p);
    sample = timeline.sample;
    duration = timeline.duration;
    events.push(...timeline.events);
  } else if (p.kind === 'rod_fall') {
    const { upperMass: a, lowerMass: b, length: L, gravity: g } = p;
    const reduced = (a * b) / (a + b);
    const path = angularPath(0, 0.005, Math.PI / 2, (q, w) => {
      const s = Math.sin(q),
        c = Math.cos(q);
      return ((a * g * s) / L - (a - reduced) * s * c * w * w) / (a * s * s + reduced * c * c);
    });
    duration = 2 * path.duration;
    events.push({ t: path.duration, label: 'A 触地，弹性反弹' });
    sample = (t) => {
      const returning = t >= path.duration;
      const [q, omega] = path.at(returning ? duration - t : t);
      const w = returning ? -omega : omega,
        s = Math.sin(q),
        c = Math.cos(q),
        lb = (L * b) / (a + b),
        la = (L * a) / (a + b);
      return {
        A: [-lb * s, L * c + 0.15, -lb * c * w, -L * s * w],
        B: [la * s, 0.15, la * c * w, 0],
      };
    };
  } else if (p.kind === 'force_graph') {
    const body = spec.bodies.find((b) => b.id === 'A');
    const mass = body?.kind === 'block' ? body.mass : p.mass;
    events.push(...p.knots.map(([t, F]) => ({ t, label: `合力 ${F} N` })));
    sample = (t) => {
      let v = p.initialSpeed,
        x = 0;
      for (let i = 1; i < p.knots.length; i++) {
        const [start, f] = p.knots[i - 1],
          [end, f1] = p.knots[i];
        const h = Math.min(t, end) - start;
        if (h <= 0) break;
        const slope = (f1 - f) / (end - start);
        x += v * h + ((f * h * h) / 2 + (slope * h ** 3) / 6) / mass;
        v += (f * h + (slope * h * h) / 2) / mass;
      }
      return { A: [x, 0.15, v, 0] };
    };
  } else if (p.kind === 'collision_graph') {
    const decA = (p.initialA - p.beforeA) / p.impactTime,
      decB = p.afterB / (p.stopB - p.impactTime);
    events.push(
      { t: p.impactTime, label: 'A 与 B 对心碰撞' },
      { t: p.impactTime + p.afterA / decA, label: 'A 停止' },
      { t: p.stopB, label: 'B 停止' },
    );
    sample = (t) => {
      if (t < p.impactTime) {
        const remaining = p.impactTime - t;
        return {
          A: [
            -0.15 - p.beforeA * remaining - (decA * remaining ** 2) / 2,
            0.15,
            p.initialA - decA * t,
            0,
          ],
          B: [0.15, 0.15, 0, 0],
        };
      }
      const motion = (x: number, v: number, dec: number): Motion => {
        const h = Math.min(t - p.impactTime, v / dec);
        return [x + v * h - (dec * h * h) / 2, 0.15, Math.max(0, v - dec * h), 0];
      };
      return { A: motion(-0.15, p.afterA, decA), B: motion(0.15, p.afterB, decB) };
    };
  } else {
    const { radius: r, gravity: g, length: L, beltSpeed: v } = p;
    const path = angularPath(Math.PI / 2, 0, 0, (q) => (-g * Math.sin(q)) / r);
    const u = (Math.sqrt(2 * g * r) * p.massA) / (p.massA + p.massB),
      beltTime = (2 * L) / (u + v),
      a = (v - u) / beltTime;
    const exit = path.duration + beltTime;
    duration = exit + 0.4;
    events.push(
      { t: path.duration, label: '底端碰撞，两物块粘连' },
      { t: exit, label: '到达右端，与带共速后平抛' },
    );
    sample = (t) => {
      if (t < path.duration) {
        const [q, w] = path.at(t);
        return {
          A: [
            -r * Math.sin(q),
            0.29 + r * (1 - Math.cos(q)),
            -r * Math.cos(q) * w,
            r * Math.sin(q) * w,
          ],
          B: [0.3, 0.29, 0, 0],
        };
      }
      const h = Math.min(beltTime, t - path.duration),
        flight = Math.max(0, t - exit);
      const x = u * h + (a * h * h) / 2 + v * flight,
        y = 0.29 - (g * flight ** 2) / 2,
        vx = u + a * h,
        vy = -g * flight;
      return { A: [x, y, vx, vy], B: [x + 0.3, y, vx, vy] };
    };
  }
  const count = Math.ceil(duration / spec.dt);
  const times = new Set(
    Array.from({ length: count + 1 }, (_, i) => Math.min(i * spec.dt, duration)),
  );
  for (const e of events) {
    times.add(e.t);
    if (e.beforeT !== undefined) times.add(e.beforeT);
  }
  const frames: SimulationFrame[] = Array.from(times)
    .filter(keep)
    .sort((a, b) => a - b)
    .map((t) => {
      const f: SimulationFrame = {
        t,
        bodies: {},
        totalMomentumX: 0,
        totalMomentumY: 0,
        totalKe: 0,
        totalPe: 0,
      };
      if (springEnergy) f.springPe = springEnergy(t);
      if (readings) Object.assign(f, readings(t));
      const moving = sample(t);
      for (const body of spec.bodies) {
        const state = moving[body.id];
        if (!state && p.kind === 'string_pendulum' && body.id === 'bob') continue;
        const [x, y, vx, vy] = state ?? [body.position[0], body.position[1], 0, 0];
        const mass =
          p.kind === 'free_wedge' && body.id === 'M'
            ? p.boardMass
            : state && 'mass' in body
              ? body.mass
              : 0;
        const ke = (mass * (vx ** 2 + vy ** 2)) / 2,
          pe =
            p.kind === 'wall_board' && body.id === 'C'
              ? 0
              : mass *
                spec.gravity *
                (y -
                  spec.ground.y -
                  (p.kind === 'vertical_impact' ||
                  p.kind === 'line_impacts' ||
                  p.kind === 'separation'
                    ? 0.18
                    : 0));
        f.bodies[body.id] = {
          id: body.id,
          label: body.label,
          kind: body.kind,
          pos: [x, y, 0],
          vel: [vx, vy, 0],
          mass,
          momentumX: mass * vx,
          momentumY: mass * vy,
          ke,
          pe,
        };
        f.totalMomentumX += mass * vx;
        f.totalMomentumY += mass * vy;
        f.totalKe += ke;
        f.totalPe += pe;
      }
      return f;
    });
  return {
    frames,
    events,
    engine: 'web-fallback',
    viserUrl: null,
    engineNote: '按题目约束计算，三维动画与曲线共用同一时间轴。',
  };
}
