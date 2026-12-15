import { movingArc } from './moving-arc';
import { angularPath } from './angular-path';
import { eventMotion, showValue as fmt, type PointState } from './event-motion';
import type { StringPendulum } from './transport-schema';
import { physicsSceneSchema, type PhysicsSceneSpec } from './scene-spec';

type Sample = Record<string, PointState>;
type CartState = { block: PointState; cart: PointState; heat: number };

// Horizontal distances in this function increase from the collision point
// towards the arc. The track translates with the cart, including in flight.
function cartPath(p: StringPendulum, speed: number, timeLimit: number) {
  const { gravity: g, hit } = p;
  const b = hit!.blockMass;
  const { distance: s, radius: R, cartMass: M, friction: mu } = hit!.cart!;
  const beta = b / (M + b),
    alpha = M / (M + b);
  const drift = beta * speed,
    a = (mu * g) / alpha;
  const sign = p.direction === 'right' ? 1 : -1;
  const motion = eventMotion<CartState>();
  let capped = false;
  const phase = (duration: number, at: (t: number) => CartState, label: string) => {
    const left = timeLimit - motion.duration;
    if (left <= 0 || capped) return;
    capped = duration > left;
    motion.add(Math.min(duration, left), at);
    motion.mark(capped ? '演示至 20 秒' : label);
  };
  // Reconstruct both positions from the horizontal centre of mass.
  const state = (t: number, x: number, u: number, heat: number, y = 0, vy = 0): CartState => ({
    block: [sign * (drift * t + alpha * x), y, sign * (drift + alpha * u), vy],
    cart: [sign * (drift * t - beta * x + (s + R) / 2), 0, sign * (drift - beta * u), 0],
    heat,
  });
  function flat(v: number, direction: 1 | -1) {
    const start = motion.duration;
    const distance = a > 0 ? Math.min(s, (v * v) / (2 * a)) : s;
    const endSpeed = Math.sqrt(Math.max(0, v * v - 2 * a * s));
    const sync = endSpeed < 1e-7;
    phase(
      (2 * distance) / (v + endSpeed),
      (t) => {
        const d = t * (v - (a * t) / 2);
        const x = direction === 1 ? d : s - d;
        return state(
          start + t,
          x,
          direction * (v - a * t),
          mu * b * g * (direction === 1 ? d : s + d),
        );
      },
      sync
        ? '物块与小车达到共速'
        : direction === -1
          ? '物块从起始端滑离小车'
          : R
            ? '物块进入随车移动的光滑圆弧'
            : '物块滑到水平轨道末端',
    );
    if (sync) {
      const x = direction === 1 ? distance : s - distance;
      const time = motion.duration;
      phase(
        Math.min(0.45, 0.65 / Math.max(drift, 0.1)),
        (t) => state(time + t, x, 0, mu * b * g * (direction === 1 ? distance : s + distance)),
        '物块相对小车静止',
      );
    }
    return sync ? 0 : endSpeed;
  }
  const entry = flat(speed, 1);
  const arc = entry && R && !capped ? movingArc(b, M, R, g, entry) : null;
  const rise = arc?.rise ?? 0;
  const flight = arc?.flight ?? false;
  if (arc) {
    const heat = mu * b * g * s;
    const { vertical, at, duration } = arc;
    function curve(up: boolean) {
      const start = motion.duration;
      phase(
        duration,
        (t) => {
          const { x, y, vx, vy } = at(t, up);
          return state(start + t, s + x, vx, heat, y, vy);
        },
        up ? (flight ? '物块从弧顶沿切线飞出' : '物块在圆弧上折返') : '回到水平轨道，摩擦方向反转',
      );
    }
    curve(true);
    if (flight && !capped) {
      const start = motion.duration,
        half = vertical / g;
      const at = (t: number) =>
        state(start + t, s + R, 0, heat, R + vertical * t - (g * t * t) / 2, vertical - g * t);
      phase(half, at, '物块离轨后到达最高点');
      phase(half, (t) => at(half + t), '物块沿竖直切线落回弧顶');
    }
    curve(false);
    if (!capped) flat(entry, -1);
  }
  return { motion, rise, flight, entry, drift };
}

// Pendulum bob strikes the board/cart directly while the block starts at rest on top.
function cartHitPath(p: StringPendulum, cartSpeed: number, timeLimit: number) {
  const { gravity: g, hit } = p;
  const b = hit!.blockMass;
  const { distance: s, radius: R, cartMass: M, friction: mu, groundFriction = 0 } = hit!.cart!;
  const sign = p.direction === 'right' ? 1 : -1;
  const motion = eventMotion<CartState>();
  const aBlock = mu * g;
  const aCart = (mu * b * g + groundFriction * (M + b) * g) / M;
  const aRel = aBlock + aCart;
  const tSync = aRel > 1e-7 ? cartSpeed / aRel : 0;
  const vSync = aBlock * tSync;
  const sRel = 0.5 * cartSpeed * tSync;
  const staysOn = sRel <= s + 1e-6;
  const tSlide = staysOn
    ? tSync
    : aRel > 1e-7
      ? (cartSpeed - Math.sqrt(Math.max(0, cartSpeed * cartSpeed - 2 * aRel * s))) / aRel
      : 0;
  const xCart0 = (s + R) / 2;
  const xBlock0 = Math.min(s * 0.25, 0.35);

  const slideDur = Math.min(Math.max(0.05, tSlide), timeLimit);
  motion.add(slideDur, (t) => {
    const xb = xBlock0 + 0.5 * aBlock * t * t;
    const vb = aBlock * t;
    const xc = xCart0 + cartSpeed * t - 0.5 * aCart * t * t;
    const vc = Math.max(0, cartSpeed - aCart * t);
    const rel = Math.max(0, cartSpeed * t - 0.5 * aRel * t * t);
    return {
      block: [sign * xb, 0, sign * vb, 0],
      cart: [sign * xc, 0, sign * vc, 0],
      heat: mu * b * g * rel,
    };
  });
  motion.mark(staysOn ? '物块与木板达到共速' : '物块从木板后端滑离');

  const xb1 = xBlock0 + 0.5 * aBlock * slideDur * slideDur;
  const xc1 = xCart0 + cartSpeed * slideDur - 0.5 * aCart * slideDur * slideDur;
  const heat1 = mu * b * g * Math.min(sRel, s);
  const left = timeLimit - motion.duration;
  if (staysOn && left > 0.05) {
    if (groundFriction > 1e-6 && vSync > 1e-4) {
      const aStop = groundFriction * g;
      const tStop = Math.min(left, vSync / aStop);
      motion.add(tStop, (t) => {
        const d = vSync * t - 0.5 * aStop * t * t;
        const v = Math.max(0, vSync - aStop * t);
        return {
          block: [sign * (xb1 + d), 0, sign * v, 0],
          cart: [sign * (xc1 + d), 0, sign * v, 0],
          heat: heat1,
        };
      });
      motion.mark('物块与木板共同减速至静止');
    } else {
      const tCoast = Math.min(left, 0.5);
      motion.add(tCoast, (t) => ({
        block: [sign * (xb1 + vSync * t), 0, sign * vSync, 0],
        cart: [sign * (xc1 + vSync * t), 0, sign * vSync, 0],
        heat: heat1,
      }));
      motion.mark('物块与木板共同匀速运动');
    }
  }
  return { motion, rise: 0, flight: false, entry: 0, drift: vSync };
}

export function pendulumTimeline(p: StringPendulum) {
  const { length: L, bobMass: m, gravity: g, hit } = p;
  const sign = p.direction === 'right' ? 1 : -1;
  const angle = (p.angleDeg * Math.PI) / 180;
  const acceleration = (q: number) => (-g * Math.sin(q)) / L;
  const fall = angularPath(-angle, 0, 0, acceleration);
  const bottom = fall.duration,
    incoming = 2 * Math.sqrt(g * L) * Math.sin(angle / 2);
  const point = (q: number, w: number): PointState => [
    sign * L * Math.sin(q),
    L * (1 - Math.cos(q)),
    sign * L * Math.cos(q) * w,
    L * Math.sin(q) * w,
  ];
  const events: ReturnType<typeof eventMotion>['events'] = [];
  if (!hit) {
    const duration = p.stopAtBottom ? bottom : Math.min(20, bottom * 4);
    for (const [i, label] of [
      '经过最低点',
      '到达另一侧最高点',
      '返回最低点',
      '回到释放点',
    ].entries()) {
      const t = (i + 1) * bottom;
      if (t <= duration) events.push({ t, label });
    }
    return {
      duration,
      events,
      incoming,
      bottom,
      sample(t: number): Sample {
        const descending = t <= bottom || t >= 3 * bottom;
        const first = t <= 2 * bottom;
        const [q, w] = fall.at(
          Math.min(bottom, Math.abs((first ? 0 : 4 * bottom) - t), Math.abs(t - 2 * bottom)),
        );
        return { bob: point(descending ? q : -q, first ? w : -w) };
      },
    };
  }
  const hitsCart = hit.target === 'cart' && !!hit.cart;
  const struckMass = hitsCart ? hit.cart!.cartMass : hit.blockMass;
  const target = ((1 + hit.restitution) * m * incoming) / (m + struckMass);
  const outgoing = incoming - (struckMass * target) / m;
  const rail = hit.cart
    ? hitsCart
      ? cartHitPath(p, target, 20 - bottom)
      : cartPath(p, target, 20 - bottom)
    : null;
  const after = rail?.motion.duration ?? Math.min(1.25, 2 / Math.max(target, 0.1));
  const duration = bottom + after;
  const swing = hit.removeBob
    ? null
    : angularPath(0, outgoing / L, { duration: after }, acceleration);
  events.push({
    t: bottom,
    beforeT: bottom - 1e-7,
    afterT: bottom,
    label:
      '小球在最低点碰撞' +
      (hitsCart ? '木板/小车' : '物块') +
      '，碰前 ' +
      fmt(incoming) +
      ' m/s，' +
      (hitsCart ? '木板/小车' : '物块') +
      '碰后 ' +
      fmt(target) +
      ' m/s',
  });
  if (hit.removeBob) {
    // Even a very light cart can reach a shared speed before the next frame.
    const firstBoundary = rail?.motion.events[0]?.t ?? after;
    events.push({
      t: bottom + Math.min(1e-5, firstBoundary / 2),
      label: '撤去小球，仅跟踪其余物体',
    });
  }
  if (rail) events.push(...rail.motion.events.map((e) => ({ ...e, t: bottom + e.t })));
  else events.push({ t: duration, label: '碰后运动示意' });
  function sample(t: number): Sample {
    const dt = t - bottom;
    const result: Sample = {};
    if (dt === 0) result.bob = point(0, outgoing / L);
    else if (dt < 0 || swing) {
      const [q, w] = dt < 0 ? fall.at(t) : swing!.at(dt);
      result.bob = point(q, w);
    }
    if (rail) {
      const { block, cart } = rail.motion.at(Math.max(0, dt));
      result.block = block;
      result.cart = cart;
    } else result.block = [sign * target * Math.max(0, dt), 0, sign * target, 0];
    if (dt < 0) {
      result.block[2] = 0;
      if (result.cart) result.cart[2] = 0;
    }
    return result;
  }
  return {
    duration,
    events,
    sample,
    bottom,
    incoming,
    target,
    outgoing,
    rail,
    readings: (t: number) =>
      rail ? { frictionHeat: rail.motion.at(Math.max(0, t - bottom)).heat } : {},
  };
}

export function makePendulumScene(p: StringPendulum): PhysicsSceneSpec {
  const motion = pendulumTimeline(p);
  const { hit, length: L } = p,
    cart = hit?.cart;
  const start = motion.sample(0);
  const size = Math.min(
    0.22,
    L * 0.15,
    cart?.radius ? cart.radius * 0.5 : Infinity,
    cart ? cart.distance * 0.28 : Infinity,
  );
  const position = (id: string) => [start[id][0], start[id][1], 0];
  const notes = [
    '以最低点为势能零点，下降高度 h = L(1 − cos θ)。小球到达最低点的速率为 √(2gh) = ' +
      fmt(motion.incoming) +
      ' m/s。',
  ];
  if (hit) {
    const hitsCart = hit.target === 'cart' && !!cart;
    notes.push(
      '碰撞瞬间沿水平方向动量守恒。小球撞击' +
        (hitsCart ? '木板/小车' : '物块') +
        '后速率 ' +
        fmt(Math.abs(motion.outgoing!)) +
        ' m/s，' +
        (hitsCart ? '木板/小车' : '物块') +
        '碰后速率 ' +
        fmt(motion.target!) +
        ' m/s。',
    );
    if (hit.removeBob) notes.push('撤去小球后，图表只统计剩余物体。小球带走的动能不计入摩擦生热。');
    if (motion.rail && cart) {
      const rail = motion.rail;
      notes.push(
        '小车和物块的水平质心速度大小为 ' +
          fmt(rail.drift) +
          ' m/s。摩擦生热按物块相对小车的滑动距离计算。',
      );
      if (rail.entry && cart.radius)
        notes.push(
          '入弧相对速率 ' +
            fmt(rail.entry) +
            ' m/s，物块相对车面最大上升高度 ' +
            fmt(rail.rise) +
            ' m。' +
            (rail.flight ? '离轨后水平速度与车速相同，因此能落回弧顶。' : '物块沿弧返回。'),
        );
    }
  }
  const param = (
    id: string,
    label: string,
    value: number,
    unit: string,
    min: number,
    max: number,
    step: number,
  ) => ({
    id,
    label,
    unit,
    value,
    min: Math.min(min, value),
    max: Math.max(max, value),
    step,
    target: 'swing.' + id,
  });
  return physicsSceneSchema.parse({
    mechanism: p,
    gravity: p.gravity,
    dt: 0.005,
    duration: Math.max(1, motion.duration),
    title: cart
      ? cart.radius
        ? '绳摆碰撞 · 小车与圆弧轨道'
        : '绳摆碰撞 · 小车滑动'
      : hit
        ? '绳摆与物块正碰'
        : '固定悬点单摆',
    summary: hit
      ? '按质点计算，碰撞时间忽略。' +
        (hit.removeBob ? '碰后撤去小球。' : '演示首次碰撞及后续独立运动。')
      : '轻绳不可伸长，按实际摆角计算，忽略空气阻力。',
    ...(p.stopAtBottom ? { partial: true } : {}),
    ...(p.assumptions.length ? { preview: '示意演示 · ' + p.assumptions.join('，') } : {}),
    bodies: [
      {
        kind: 'ball',
        id: 'O',
        label: 'O',
        fixed: true,
        mass: 1,
        radius: size * 0.26,
        position: [0, L, 0],
        color: '#91a5b9',
      },
      {
        kind: 'ball',
        id: 'bob',
        label: '小球',
        mass: p.bobMass,
        radius: size / 2,
        position: position('bob'),
        color: '#2ed1b1',
      },
      ...(hit
        ? [
            {
              kind: 'block',
              id: 'block',
              label: '物块',
              mass: hit.blockMass,
              size: [size, size, size],
              position: position('block'),
              color: '#ffa34e',
            },
          ]
        : []),
      ...(cart
        ? [
            {
              kind: 'plank',
              id: 'cart',
              label: '小车',
              mass: cart.cartMass,
              position: position('cart'),
              length: cart.distance + cart.radius,
              wheeled: true,
              thickness: 0.15,
              depth: 0.65,
              topFriction: cart.friction,
              color: '#337b99',
            },
          ]
        : []),
    ],
    connectors: [
      { kind: 'rod', id: 'rope', label: '轻绳', bodyA: 'O', bodyB: 'bob', rigid: false, length: L },
    ],
    parameters: [
      param('length', '绳长 L', L, 'm', 0.2, 4, 0.05),
      param('angleDeg', '释放角 θ', p.angleDeg, '°', 5, 90, 1),
      param('bobMass', '小球质量', p.bobMass, 'kg', 0.05, 4, 0.05),
      ...(hit
        ? [
            param('blockMass', '物块质量', hit.blockMass, 'kg', 0.05, 5, 0.05),
            param('restitution', '恢复系数 e', hit.restitution, '', 0, 1, 0.05),
          ]
        : []),
      ...(cart
        ? [
            param('cartMass', '小车质量', cart.cartMass, 'kg', 0.1, 8, 0.1),
            param('friction', '动摩擦因数 μ', cart.friction, '', 0, 1, 0.01),
            param('distance', '水平段长度', cart.distance, 'm', 0.1, 5, 0.05),
            ...(cart.radius
              ? [param('radius', '圆弧半径 R', cart.radius, 'm', 0.05, 2, 0.05)]
              : []),
          ]
        : []),
    ],
    conservationNotes: notes,
  });
}
