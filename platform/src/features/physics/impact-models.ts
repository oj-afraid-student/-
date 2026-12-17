import { physicsSceneSchema, type PhysicsSceneSpec, type SimulationEventLog } from './scene-spec';
import type { ImpactModel } from './impact-schema';
type Motion = [number, number, number, number];
export class ImpactInputError extends Error {}
const show = (v: number) => Number(v.toFixed(4));
const epsilon = 0.000001;
const palette = ['#fe965e', '#4dd6eb', '#bca1ff', '#8de3ab', '#f1d16f'];

function verticalImpact(p: Extract<ImpactModel, { kind: 'vertical_impact' }>, buffered: boolean) {
  const speed = (d: Extract<ImpactModel, { kind: 'vertical_impact' }>['incoming']) =>
    d.kind === 'height' ? Math.sqrt(2 * p.gravity * d.value) : d.value;
  const u = speed(p.incoming),
    original = speed(p.outgoing);
  if (!u) throw new ImpactInputError('请核对触地前的速度或下落高度。');
  const normal = p.contactTime ? p.mass * (p.gravity + (u + original) / p.contactTime) : null;
  const netLimit =
    normal && p.bufferFraction ? (normal * p.bufferFraction) / p.mass - p.gravity : null;
  if (p.bufferFraction && (netLimit === null || netLimit <= 0))
    throw new ImpactInputError('缓冲限力需大于物体重力，并给出原接触时间。');
  const minTime = netLimit ? u / netLimit : null;
  const v = buffered ? 0 : original,
    dt = (buffered ? minTime : p.contactTime) ?? 0;
  // If only impact speed is given, start shortly before contact rather than inventing a release height.
  const fall = p.incoming.kind === 'height' ? u / p.gravity : Math.min(0.35, u / p.gravity);
  const end = fall + dt,
    duration = end + (v ? v / p.gravity : 0.3);
  const impulse = p.mass * (u + v);
  const notes = [
    `取向上为正。碰前速度 −${show(u)} m/s，碰后速度 ${show(v)} m/s，动量变化 +${show(impulse)} kg·m/s。`,
  ];
  if (dt)
    notes.push(
      `接触 ${show(dt)} s，平均支持力 ${show(p.mass * p.gravity + impulse / dt)} N。只显示接触前后状态，接触期间的力没有给定。`,
    );
  if (v)
    notes.push(
      `从演示起点到反弹最高点，重力冲量大小为 ${show(p.mass * p.gravity * (end + v / p.gravity))} N·s。`,
    );
  if (minTime)
    notes.push(
      `按原平均力的 ${show(p.bufferFraction! * 100)}% 限力并停止，最短接触时间 ${show(minTime)} s。`,
    );
  const sample = (t: number): Record<string, Motion> => {
    const h = fall - t;
    if (h > 0) return { A: [0, 0.18 + u * h - (p.gravity * h * h) / 2, 0, -u + p.gravity * h] };
    const flight = Math.max(0, Math.min(t - end, v / p.gravity));
    return {
      A: [0, 0.18 + v * flight - (p.gravity * flight * flight) / 2, 0, v - p.gravity * flight],
    };
  };
  return {
    title: buffered ? '缓冲层接触与停止' : '竖直接触与动量变化',
    duration,
    notes,
    sample,
    bodies: [
      {
        kind: 'ball',
        id: 'A',
        label: '物体',
        mass: p.mass,
        radius: 0.18,
        position: [0, sample(0).A[1], 0],
        color: palette[0],
      },
    ],
    walls: [],
    parameters: minTime
      ? [
          {
            id: 'buffered',
            label: '缓冲层（0 关闭 · 1 开启）',
            value: buffered ? 1 : 0,
            min: 0,
            max: 1,
            step: 1,
            target: 'impact.buffered',
          },
        ]
      : [],
    events: [
      {
        t: end,
        label: buffered || !v ? '碰撞后停止' : '碰撞后反弹',
        beforeT: Math.max(0, fall - epsilon),
        afterT: end,
      },
    ],
    keep: (t: number) => t < fall || t >= end,
  };
}

function lineImpacts(
  p: Extract<ImpactModel, { kind: 'line_impacts' }>,
  eOverride: number,
  alternate: boolean,
  middleMass?: number,
  ratio?: number,
) {
  const [first, mid, last] = p.objects;
  const transfer =
    p.objects.length === 3 &&
    mid.v === 0 &&
    last.v === 0 &&
    first.v > 0 &&
    p.impacts.length === 2 &&
    [p.impacts[0].a, p.impacts[0].b].includes(first.id) &&
    [p.impacts[0].a, p.impacts[0].b].includes(mid.id) &&
    [p.impacts[1].a, p.impacts[1].b].includes(mid.id) &&
    [p.impacts[1].a, p.impacts[1].b].includes(last.id);
  const optimize = transfer && (alternate || p.impacts.every((i) => i.e === 1));
  const explore = p.exploreMassRatio && p.representative && p.objects.length === 2;
  const pair = !explore && p.objects.length === 2 && p.wallX === null && p.impacts.length === 1;
  const selectedMass = explore
    ? first.mass * (ratio ?? mid.mass / first.mass)
    : optimize || pair
      ? (middleMass ?? mid.mass)
      : mid.mass;
  const objects = p.objects.map((o) => (o.id === mid.id ? { ...o, mass: selectedMass } : o));

  const particles = objects.map((o) => ({ ...o, group: o.id }));
  const ids = particles.map((o) => o.id);
  if (
    new Set(ids).size !== ids.length ||
    particles.some((o, i) => i > 0 && o.x <= particles[i - 1].x)
  )
    throw new ImpactInputError('物体编号须唯一并按初始位置从左到右排列。');
  if (p.wallX !== null && particles.some((o) => o.x >= p.wallX!))
    throw new ImpactInputError('右挡板应位于所有物体右侧。');
  const phases = [{ t: 0, objects: particles.map((o) => ({ ...o })) }];
  const events: SimulationEventLog[] = [];
  const notes: string[] = [];
  let time = 0;
  // A textbook may call a stuck pair “AB” in later stages. Resolve that
  // shorthand only if those bodies have already formed exactly this group.
  const resolve = (id: string) => {
    const direct = particles.find((o) => o.id === id);
    if (direct || id === 'wall') return direct;
    return particles.find(
      (o) =>
        particles
          .filter((q) => q.group === o.group)
          .map((q) => q.id)
          .join('') === id,
    );
  };
  for (const [i, impact] of p.impacts.entries()) {
    const a = resolve(impact.a),
      b = resolve(impact.b);
    if (!a || (!b && (impact.b !== 'wall' || p.wallX === null)) || a === b)
      throw new ImpactInputError('碰撞对象或挡板缺失。');
    const delta = b ? (b.x - a.x) / (a.v - b.v) : (p.wallX! - a.x) / a.v;
    if (!Number.isFinite(delta) || delta <= epsilon || time + delta >= 19)
      throw new ImpactInputError('按当前方向、位置和速度，所给顺序无法发生碰撞。');
    const nextPositions = particles.map((o) => o.x + o.v * delta);
    if (
      nextPositions.some(
        (x, j) =>
          (j > 0 && x < nextPositions[j - 1] - epsilon) ||
          (p.wallX !== null && x > p.wallX + epsilon),
      )
    )
      throw new ImpactInputError('物体将先穿过另一物体或挡板，请核对碰撞顺序。');
    particles.forEach((o, j) => {
      o.x = nextPositions[j];
    });

    const u = a.v,
      w = b?.v ?? 0;
    const left = particles.filter((o) => o.group === a.group),
      right = b ? particles.filter((o) => o.group === b.group) : [];
    const m = left.reduce((sum, o) => sum + o.mass, 0),
      n = right.reduce((sum, o) => sum + o.mass, 0);
    // A measured outgoing velocity or impulse determines restitution. Only an
    // underdetermined impact should use the exploratory slider.
    const observations: number[] = [];
    if (impact.afterA != null) observations.push(m * Math.abs(impact.afterA - u));
    if (impact.afterB != null) observations.push(n * Math.abs(impact.afterB - w));
    if (impact.impulseMagnitude != null) observations.push(impact.impulseMagnitude);
    const inferred = observations.length
      ? (observations[0] * (1 / m + (b ? 1 / n : 0))) / Math.abs(u - w) - 1
      : eOverride;
    const e = alternate ? 1 : (impact.e ?? Math.min(1, Math.max(0, inferred)));
    const momentum = m * u + n * w,
      relative = e * (u - w);
    const nextA = b ? (momentum - n * relative) / (m + n) : -e * u;
    const nextB = (momentum + m * relative) / (m + n);
    if (!alternate && observations.length) {
      const close = (a: number, b: number) =>
        Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(a), Math.abs(b));
      if (
        observations.some((j) => !close(j, m * Math.abs(nextA - u))) ||
        (impact.afterA != null && !close(impact.afterA, nextA)) ||
        (impact.afterB != null && (!b || !close(impact.afterB, nextB)))
      )
        throw new ImpactInputError('碰后速度或冲量与动量守恒及恢复系数不一致，请核对正负号。');
      notes.push(`由碰后观测量反推恢复系数 e = ${show(e)}。`);
    }
    for (const o of left) o.v = nextA;
    for (const o of right) {
      o.v = nextB;
      if (e === 0) o.group = a.group;
    }
    time += delta;
    phases.push({ t: time, objects: particles.map((o) => ({ ...o })) });
    events.push({
      t: time,
      beforeT: time - epsilon,
      afterT: time,
      label: b
        ? `${a.id} 与 ${b.id}${e === 0 ? '共速' : e === 1 ? '弹性碰撞' : '碰撞'}`
        : `${a.id} 撞右挡板`,
    });
    const loss = (m * (u * u - nextA * nextA) + n * (w * w - nextB * nextB)) / 2;
    notes.push(
      `第 ${i + 1} 次碰撞：${a.id} 所受冲量 ${show(a.mass * (a.v - u))} N·s，动能减少 ${show(loss)} J。`,
    );
  }
  // End the preview before any further, unspecified impact.
  let tail = 0.65;
  for (const [i, o] of particles.entries()) {
    const right = particles[i + 1],
      x = right?.x ?? p.wallX,
      v = right?.v ?? 0;
    if (x != null && x > o.x + epsilon && o.v > v) tail = Math.min(tail, (x - o.x) / (o.v - v));
  }
  const duration = time + tail;
  const sample = (t: number): Record<string, Motion> => {
    const phase = phases.findLast((s) => s.t <= t)!;
    return Object.fromEntries(
      phase.objects.map((o) => [o.id, [o.x + (t - phase.t) * o.v, 0.18, o.v, 0]]),
    );
  };
  const adjustable = p.impacts.some(
    (k) => k.e === null && k.afterA == null && k.afterB == null && k.impulseMagnitude == null,
  );
  if (optimize)
    notes.unshift(
      `两次均弹碰时，末块速度在中间块质量等于 √(首块质量 × 末块质量) = ${show(Math.sqrt(first.mass * last.mass))} kg 时最大。`,
    );
  if (p.representative) notes.unshift('按符号量的比例取代表值，图中数值仅适用于这组条件。');
  if (adjustable) notes.unshift('碰撞类型未指定，可调恢复系数 e 检验不同可能的碰后速度。');
  return {
    title:
      p.wallX !== null
        ? '滑块与挡板的连续碰撞'
        : particles.length === 2
          ? '一维正碰'
          : '多物体连续碰撞',
    duration,
    sample,
    events,
    notes: notes.slice(0, 6),
    keep: () => true,
    bodies: objects.map((o, i) => ({
      kind: p.shape,
      id: o.id,
      label: o.id,
      mass: o.mass,
      position: [o.x, 0.18, 0],
      velocity: [o.v, 0, 0],
      ...(p.shape === 'ball' ? { radius: 0.18 } : { size: [0.36, 0.36, 0.45] }),
      color: palette[i],
    })),
    walls: p.wallX === null ? [] : [{ id: 'wall', x: p.wallX, label: '右挡板' }],
    parameters: [
      ...(explore
        ? [
            {
              id: 'massRatio',
              label: '质量比 ' + mid.id + ' / ' + first.id,
              value: selectedMass / first.mass,
              min: 0.1,
              max: 10,
              step: 0.1,
              target: 'impact.massRatio',
            },
          ]
        : []),
      ...(optimize || pair
        ? [
            {
              id: 'middleMass',
              label: mid.id + ' 的质量' + (pair ? '（对比实验）' : ''),
              unit: 'kg',
              value: selectedMass,
              min: Math.max(0.01, Math.min(first.mass, mid.mass, last?.mass ?? mid.mass) / 2),
              max: Math.min(1000, Math.max(first.mass, mid.mass, last?.mass ?? mid.mass) * 2),
              step: 0.01,
              target: 'impact.middleMass',
            },
          ]
        : []),
      ...(adjustable
        ? [
            {
              id: 'e',
              label: '恢复系数 e',
              value: eOverride,
              min: 0,
              max: 1,
              step: 0.05,
              target: 'impact.e',
            },
          ]
        : []),
      ...(p.alternateElastic
        ? [
            {
              id: 'elastic',
              label: '全部弹性碰撞（0 关闭 · 1 开启）',
              value: alternate ? 1 : 0,
              min: 0,
              max: 1,
              step: 1,
              target: 'impact.elastic',
            },
          ]
        : []),
    ],
  };
}

export function impactTimeline(p: ImpactModel, params: PhysicsSceneSpec['parameters'] = []) {
  const value = (id: string, fallback: number) =>
    params.find((v) => v.id === id)?.value ?? fallback;
  return p.kind === 'vertical_impact'
    ? verticalImpact(p, value('buffered', 0) === 1)
    : lineImpacts(
        p,
        value('e', 0.5),
        value('elastic', 0) === 1,
        params.find((k) => k.id === 'middleMass')?.value,
        params.find((k) => k.id === 'massRatio')?.value,
      );
}
export function makeImpactScene(
  p: ImpactModel,
  params: PhysicsSceneSpec['parameters'] = [],
): PhysicsSceneSpec {
  const m = impactTimeline(p, params);
  return physicsSceneSchema.parse({
    mechanism: p,
    title: m.title,
    templateId: p.kind === 'vertical_impact' ? 'free_fall_rebound' : 'custom_scene',
    gravity: p.kind === 'vertical_impact' ? p.gravity : 10,
    duration: Math.max(1, m.duration),
    dt: 0.02,
    bodies: m.bodies,
    parameters: m.parameters,
    walls: m.walls,
    conservationNotes: m.notes,
  });
}
