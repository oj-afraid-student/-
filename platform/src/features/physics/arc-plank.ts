import { angularPath } from './angular-path';
import { check, eventMotion, showValue, type PointState } from './event-motion';
import { physicsSceneSchema, type PhysicsSceneSpec } from './scene-spec';
import type { ArcPlank } from './transport-schema';

// Work in coordinates relative to the material point B. Q is at rest in
// the lab until impact, not pinned to the translating foot of the arc.
export function arcPlankTimeline(p: ArcPlank) {
  const { boardMass: M, massP: a, massQ: b, radius: R, gravity: g, drop, bc, cd } = p;
  const pair = a + b,
    total = M + pair,
    reduced = (M * pair) / total;
  const share = a / (M + a);
  const hit = (a / M) * R;
  check(hit <= bc + 1e-9, 'Q 会先进入粗糙段，无法按光滑段碰撞计算。请核对质量比与 BC 长度。');
  const incoming = Math.sqrt((2 * g * (drop + R) * M) / (M + a));
  const boardV = (-a / M) * incoming;
  const loss = (a * b * incoming ** 2) / (2 * pair);
  const speed = (a * incoming) / pair - boardV;
  const energy = (reduced * speed ** 2) / 2;
  // On the return to C, both the relative and centre-of-mass speeds vanish.
  // Two equal traversals of CD remove all post-impact kinetic energy.
  const friction = energy / (2 * pair * g * cd);
  check(
    p.friction == null || Math.abs(p.friction - friction) < 1e-6,
    '给定动摩擦因数与第二次到 C 时相对静止的条件不符。',
  );
  const decel = (friction * pair * g) / reduced;
  const atD = Math.sqrt(speed ** 2 - 2 * decel * cd);
  // k only fixes the depth and time scale of the conservative rebound.
  const stiffness = p.stiffness ?? energy / (0.25 * R) ** 2;
  const omega = Math.sqrt(stiffness / reduced);
  const compression = atD / omega;
  const rest = Math.max(0.6 * R, compression * 1.6);
  const D = bc + cd,
    length = R + D + rest + 0.08 * R;
  const center = length / 2 - R;
  const timeline = eventMotion<{
    bodies: Record<string, PointState>;
    spring: number;
    heat: number;
  }>();
  const free = (x: number, v: number, P: PointState) => ({
    bodies: { board: [x + center, 0, v, 0] as PointState, P, Q: [0, 0, 0, 0] as PointState },
    spring: 0,
    heat: 0,
  });
  const fall = Math.sqrt((2 * drop) / g);
  timeline.add(fall, (t) => free(0, 0, [-R, R + drop - (g * t ** 2) / 2, 0, -g * t]));
  timeline.mark('P 沿切线进入 A，木板开始后退');
  // Eliminate horizontal centre-of-mass motion in the Lagrangian.
  const arc = angularPath(Math.PI / 2, (-g * fall) / R, 0, (q, w) => {
    const c = Math.cos(q);
    return (-Math.sin(q) * (g / R + share * c * w ** 2)) / (1 - share * c ** 2);
  });
  timeline.add(arc.duration, (t) => {
    const [q, w] = arc.at(t);
    const x = -R * Math.sin(q),
      v = -R * Math.cos(q) * w;
    const B = -share * (R + x),
      V = -share * v;
    return free(B, V, [B + x, R * (1 - Math.cos(q)), V + v, R * Math.sin(q) * w]);
  });
  timeline.mark('P 到达 B，Q 仍对地静止');
  const gap = share * R;
  timeline.add(gap / incoming, (t) =>
    free(-gap + boardV * t, boardV, [-gap + incoming * t, 0, incoming, 0]),
  );
  timeline.mark('P 与 Q 碰撞并粘连，木板左移 ' + showValue(hit) + ' m', true);
  const joint = (s: number, v: number, heat: number, spring = 0) => {
    const B = -hit - (pair / total) * (s - hit);
    const block: PointState = [B + s, 0, (v * M) / total, 0];
    return {
      bodies: { board: [B + center, 0, (-pair * v) / total, 0] as PointState, P: block, Q: block },
      spring,
      heat,
    };
  };
  if (bc > hit + 1e-9) {
    timeline.add((bc - hit) / speed, (t) => joint(hit + speed * t, speed, 0));
    timeline.mark('第一次到达 C，进入粗糙段');
  } else {
    timeline.events.at(-1)!.label += '，首次到达 C';
  }
  const heatPerMetre = friction * pair * g;
  timeline.add((speed - atD) / decel, (t) => {
    const travel = speed * t - (decel * t ** 2) / 2;
    return joint(bc + travel, speed - decel * t, heatPerMetre * travel);
  });
  timeline.mark('到达 D，开始压缩弹簧');
  const quarter = Math.PI / (2 * omega);
  const rebound = (t: number) => {
    const x = compression * Math.sin(omega * t);
    return joint(D + x, atD * Math.cos(omega * t), energy / 2, (stiffness * x ** 2) / 2);
  };
  timeline.add(quarter, rebound);
  timeline.mark('弹簧压缩到最短，弹性势能最大');
  timeline.add(quarter, (t) => rebound(quarter + t));
  timeline.mark('弹簧恢复原长，离开 D');
  timeline.add(atD / decel, (t) => {
    const travel = atD * t - (decel * t ** 2) / 2;
    return joint(D - travel, -atD + decel * t, energy / 2 + heatPerMetre * travel);
  });
  timeline.mark('第二次到达 C，物块与木板相对静止');
  return {
    friction,
    stiffness,
    compression,
    rest,
    length,
    center,
    loss,
    hit,
    energy,
    duration: timeline.duration,
    events: timeline.events,
    sample: (t: number) => timeline.at(t).bodies,
    springEnergy: (t: number) => timeline.at(t).spring,
    readings: (t: number) => ({ frictionHeat: timeline.at(t).heat }),
  };
}

export function makeArcPlankScene(p: ArcPlank): PhysicsSceneSpec {
  const m = arcPlankTimeline(p);
  const { radius: R, massP, massQ, boardMass } = p;
  const base = massP === massQ && massP === boardMass && p.drop === R && p.bc === R && p.cd === R;
  const size = Math.min(R * 0.14, p.bc * 0.18, p.cd * 0.18, (m.rest - m.compression) * 0.4);
  const block = (id: 'P' | 'Q', mass: number) => ({
    kind: 'block',
    id,
    label: id,
    mass,
    size: [size, size, size],
    position: [...m.sample(0)[id].slice(0, 2), 0],
    color: id === 'P' ? '#fd9d41' : '#37a4ed',
  });
  return physicsSceneSchema.parse({
    mechanism: p,
    templateId: 'movable_arc_track',
    title: '可动圆弧木板 · 粘连与弹簧折返',
    summary:
      'P、Q 按质点计算，只有 CD 粗糙，D 右侧光滑。' +
      (p.stiffness == null
        ? '弹簧演示取 k = ' + showValue(m.stiffness) + ' N/m，只影响压缩距离和用时。'
        : ''),
    gravity: p.gravity,
    dt: 0.005,
    duration: Math.max(1, m.duration),
    bodies: [
      {
        kind: 'plank',
        id: 'board',
        label: '木板',
        position: [m.center, 0, 0],
        length: m.length,
        thickness: Math.max(0.15, Math.min(1, R * 0.15)),
        depth: Math.min(3, Math.max(0.5, R * 0.6)),
        mass: boardMass,
        wheeled: false,
        topFriction: 0,
        color: '#ba7940',
      },
      block('P', massP),
      block('Q', massQ),
    ],
    conservationNotes: [
      '地面光滑，系统水平动量始终为零。碰前 Q 对地静止，B 随木板左移，P 到 B 后还要继续追上 Q。',
      '碰撞前木板向左移动 ' + (base ? 'R = ' : '') + showValue(m.hit) + ' m。',
      '粘连碰撞损失机械能 ' + (base ? 'mgR/2 = ' : '') + showValue(m.loss) + ' J。',
      '第二次到 C 时系统静止。CD 往返的摩擦热相等，由此反推 μ = ' +
        (base ? '3/8 = ' : '') +
        showValue(m.friction) +
        '。',
      '从 D 到压缩最短处机械能守恒。最大弹性势能为 ' +
        (base ? '3mgR/4 = ' : '') +
        showValue(m.energy / 2) +
        ' J。',
    ],
  });
}
