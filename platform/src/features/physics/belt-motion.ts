import { ImpactInputError } from './impact-models';
import { physicsSceneSchema, type SimulationEventLog, type PhysicsSceneSpec } from './scene-spec';
import type { Belt } from './transport-schema';

type State = [x: number, y: number, vx: number, vy: number];
type Segment = { start: number; at: (dt: number) => State };
const show = (n: number) => Number(n.toFixed(4));
const eps = 1e-9;

export function beltGeometry(p: Belt) {
  const rad = (p.angleDeg * Math.PI) / 180;
  if (p.sinAngle != null && Math.abs(Math.abs(Math.sin(rad)) - p.sinAngle) > 0.005)
    throw new ImpactInputError('请核对传送带的倾角与正弦值。');
  const dy = p.sinAngle == null ? Math.sin(rad) : Math.sign(rad) * p.sinAngle;
  const sign = p.direction === 'right' ? 1 : -1;
  const dx = sign * Math.sqrt(1 - dy * dy);
  return { sign, dx, dy, rotation: sign * Math.asin(dy) };
}

// Each sliding interval has constant acceleration. Stop at the first boundary,
// not at the next animation frame. Use the non-cancelling quadratic root.
function crossing(s: number, v: number, a: number, target: number) {
  const d = target - s;
  if (Math.abs(a) < eps) return Math.abs(v) > eps && d / v > eps ? d / v : Infinity;
  const disc = v * v + 2 * a * d;
  if (disc < -eps) return Infinity;
  const q = -v - (v < 0 ? -1 : 1) * Math.sqrt(Math.max(0, disc));
  const roots = [q / a, q === 0 ? Infinity : (-2 * d) / q].filter(
    (t) => t > eps && Number.isFinite(t),
  );
  return Math.min(...roots);
}

export function beltTimeline(p: Belt) {
  const { mass: m, gravity: g, length: L, beltSpeed: u, entry } = p;
  const { sign, dx, dy, rotation } = beltGeometry(p);
  const slope = g * dy,
    normal = g * Math.abs(dx),
    drag = p.friction * normal;
  const staticLimit = (p.staticFriction ?? p.friction) * normal;
  if (staticLimit + eps < drag) throw new ImpactInputError('最大静摩擦因数不能小于动摩擦因数。');
  const events: SimulationEventLog[] = [],
    phases: Segment[] = [],
    notes: string[] = [];
  let t = 0,
    v = 0,
    s = 0,
    work = 0,
    heat = 0,
    traceMin = 0,
    traceMax = 0;
  let energy = 0,
    compression = 0,
    run = 0,
    releaseTime = 0;
  const event = (label: string) => events.push({ t, label });
  const add = (duration: number, at: Segment['at']) => {
    if (!Number.isFinite(duration) || duration <= 0 || t + duration > 20 + eps)
      throw new ImpactInputError('该组条件下运动超过 20 秒，请缩短演示距离或调整速度。');
    phases.push({ start: t, at });
    t += duration;
  };
  if (entry.kind === 'spring') {
    const { stiffness: k, compression: x } = entry;
    const given = k && x ? 0.5 * k * x * x : null;
    if (given && entry.energy && Math.abs(given - entry.energy) > 0.001 * given)
      throw new ImpactInputError('弹性势能应等于 kx²/2，请核对弹簧参数。');
    energy = entry.energy ?? given ?? 0;
    if (!energy) throw new ImpactInputError('请给出弹性势能，或给出劲度系数和压缩量。');
    v = Math.sqrt((2 * energy) / m);
    compression = x ?? (k ? v * Math.sqrt(m / k) : Math.min(0.6, v * 0.18));
    run = entry.run ?? Math.min(1.5, v * 0.4);
    const omega = v / compression,
      speed = v;
    releaseTime = Math.PI / (2 * omega);
    add(releaseTime, (h) => [
      -sign * (run + compression * Math.cos(omega * h)),
      0,
      sign * speed * Math.sin(omega * h),
      0,
    ]);
    event('弹簧恢复原长，滑块脱离');
    if (run > 0) add(run / speed, (h) => [sign * (speed * h - run), 0, sign * speed, 0]);
    notes.push(
      `弹簧释放 ${show(energy)} J，光滑导轨上速度 √(2E/m) = ${show(v)} m/s。` +
        (!k && !x ? `压缩量按 ${show(compression)} m 示意。` : '') +
        (entry.run == null
          ? `原长处至带端按 ${show(run)} m 示意，释放及过渡用时不计入带上时间。`
          : ''),
    );
  } else v = entry.speed;
  const start = t;
  event(`进入传送带，速率 ${show(v)} m/s`);
  const onBelt = (s: number, v: number): State => [dx * s, dy * s, dx * v, dy * v];
  let finished = false,
    stopped = false;
  for (let i = 0; i < 8; i++) {
    const matched = Math.abs(v - u) < eps;
    const lock = matched && Math.abs(slope) <= staticLimit + eps;
    const frictionAccel = lock ? slope : drag * (matched ? Math.sign(slope) : Math.sign(u - v));
    const a = frictionAccel - slope;
    if (Math.abs(v) < eps && (Math.abs(a) < eps || (s === 0 && a < 0))) {
      stopped = true;
      if (a < -eps)
        throw new ImpactInputError('初速度为零且带面不能将物体送入，请核对方向或上带速度。');
      event('物体保持静止，显示后续 0.5 s');
      // At rest with a moving belt (drag balances gravity), work and
      // dissipation continue. Only the displayed interval is accounted for.
      const wait = 0.5;
      work += m * frictionAccel * u * wait;
      heat += m * Math.abs(frictionAccel * u * wait);
      add(wait, () => onBelt(s, 0));
      const mark = s - u * (t - start);
      traceMin = Math.min(traceMin, mark);
      traceMax = Math.max(traceMax, mark);
      finished = true;
      break;
    }
    const sync = !matched && Math.abs(a) > eps ? (u - v) / a : Infinity;
    const turn = Math.abs(a) > eps ? -v / a : Infinity;
    const far = crossing(s, v, a, L),
      back = crossing(s, v, a, 0);
    const dt = Math.min(far, back, sync > eps ? sync : Infinity, turn > eps ? turn : Infinity);
    const s0 = s,
      v0 = v;
    add(dt, (h) => onBelt(s0 + v0 * h + (a * h * h) / 2, v0 + a * h));
    const ds = v * dt + (a * dt * dt) / 2;
    s += ds;
    v += a * dt;
    // W_motor = Δ(K+U) + Q. Static friction may still transfer power.
    work += m * frictionAccel * u * dt;
    heat += m * Math.abs(frictionAccel * (ds - u * dt));
    const mark = s - u * (t - start);
    traceMin = Math.min(traceMin, mark);
    traceMax = Math.max(traceMax, mark);
    if (Math.abs(dt - sync) < eps) {
      v = u;
      event(
        Math.abs(slope) <= staticLimit + eps
          ? '达到带速，转为相对静止'
          : '瞬时共速，摩擦换向后继续滑动',
      );
    }
    if (Math.abs(dt - far) < eps || Math.abs(dt - back) < eps) {
      s = Math.abs(dt - far) < eps ? L : 0;
      event(`${s === 0 ? '返回入口' : '到达远端'}，速率 ${show(Math.abs(v))} m/s`);
      finished = true;
      break;
    }
    if (dt === turn) {
      v = 0;
      event('沿带速度降至零');
    }
  }
  if (!finished) throw new ImpactInputError('未能确定离带条件，请核对带速和方向。');
  const exit = t;
  const exitSpeed = Math.abs(v);
  const atEnd = s === L;
  notes.push(
    `带上运动 ${show(exit - start)} s，${atEnd ? '到达远端' : stopped ? '停在带上' : '返回入口'}，速率 ${show(exitSpeed)} m/s。相对滑动痕迹长 ${show(traceMax - traceMin)} m（不计带面回绕）。`,
  );
  notes.push(
    `摩擦生热 ${show(heat)} J，电机${work < 0 ? '少做功' : '额外做功'} ${show(Math.abs(work))} J（理想传动）。`,
  );
  let minEnergy: number | undefined, maxEnergy: number | undefined;
  if (entry.kind === 'spring' && u > 0 && drag > Math.abs(slope) + eps) {
    minEnergy = (m * Math.max(0, u * u - 2 * (drag - slope) * L)) / 2;
    maxEnergy = (m * (u * u + 2 * (drag + slope) * L)) / 2;
    notes.push(
      `若要在带端达到带速${p.landingDrop !== null ? '并落在同一点' : ''}，初始弹性势能范围是 ${show(minEnergy)} 至 ${show(maxEnergy)} J。低于带速时加速度 ${show(drag - slope)} m/s²，高于带速时加速度 ${show(-drag - slope)} m/s²。`,
    );
  }
  let ground = Math.min(0, dy * L);
  if (atEnd && p.landingDrop !== null && v > eps) {
    const vx = dx * v,
      vy = dy * v;
    const drop = p.landingDrop === 'entry' ? dy * L : p.landingDrop;
    const preview = drop === 'preview';
    if (!preview && drop < 0) throw new ImpactInputError('下坡离带时请给出出口到地面的实际落差。');
    const flight = preview ? 0.4 : (vy + Math.sqrt(vy * vy + 2 * g * drop)) / g;
    if (flight <= 0) throw new ImpactInputError('抛出方向向下时，落差必须为正。');
    add(flight, (h) => [dx * L + vx * h, dy * L + vy * h - (g * h * h) / 2, vx, vy - g * h]);
    ground = preview
      ? Math.min(ground, dy * L + vy * flight - (g * flight * flight) / 2 - 0.4)
      : dy * L - drop;
    event(preview ? '飞行示意结束' : '落地前一瞬');
    notes.push(
      preview
        ? '未给出高度，仅显示离带后 0.4 s 的运动。'
        : `${p.landingDrop === 'entry' ? '按地面与入口等高演示。' : ''}离带后飞行 ${show(flight)} s，距带端水平距离 ${show(Math.abs(vx * flight))} m。`,
    );
  }
  if (p.representative)
    notes.push('题中有符号量或没有给出质量，演示采用代表值。质量会影响能量和冲量。');
  return {
    duration: t,
    events,
    notes,
    work,
    heat,
    exitSpeed,
    minEnergy,
    maxEnergy,
    ground,
    sign,
    dx,
    dy,
    rotation,
    start,
    exit,
    run,
    compression,
    releaseTime,
    energy,
    sample(time: number): Record<string, State> {
      const seg = phases.findLast((h) => h.start <= time) ?? phases[0];
      return { m: seg.at(time - seg.start) };
    },
    springEnergy: (time: number) =>
      time < releaseTime ? energy * Math.cos((Math.PI * time) / (2 * releaseTime)) ** 2 : 0,
  };
}

export function makeBeltScene(p: Belt): PhysicsSceneSpec {
  const b = beltTimeline(p);
  const { dx, dy, sign, run, compression } = b;
  const { length: L } = p;
  const initial = b.sample(0).m;
  const spring = p.entry.kind === 'spring';
  const size = Math.min(0.46, Math.max(0.14, L / 16));
  const extent = run + compression + size * 2;
  const speed = p.entry.kind === 'spring' ? b.energy : p.entry.speed;
  return physicsSceneSchema.parse({
    mechanism: p,
    templateId: 'conveyor_belt',
    gravity: p.gravity,
    dt: 0.01,
    duration: Math.min(20, Math.max(1, b.duration)),
    title: [
      spring ? '弹簧释放' : '',
      p.angleDeg ? '倾斜传送带' : '水平传送带',
      b.duration > b.exit ? '离带抛出' : '',
    ]
      .filter(Boolean)
      .join(' → '),
    summary: '沿带正方向从入口指向远端。按相对速度确定摩擦方向，共速时检验静摩擦。',
    ground: { y: b.ground },
    conservationNotes: b.notes,
    bodies: [
      {
        ...(p.shape === 'ball'
          ? { kind: 'ball', radius: size / 2 }
          : { kind: 'block', size: [size, size, size] }),
        id: 'm',
        label: p.shape === 'ball' ? '小球' : '滑块',
        mass: p.mass,
        position: [initial[0], initial[1], 0],
        velocity: [initial[2], initial[3], 0],
        color: '#ff934d',
      },
      {
        kind: 'conveyor',
        id: 'belt',
        label: `传送带 ${Math.abs(p.angleDeg)}°`,
        speed: p.beltSpeed,
        friction: p.friction,
        length: L,
        position: [(dx * L) / 2, (dy * L) / 2, 0],
      },
      ...(spring
        ? [
            {
              kind: 'block',
              id: 'rail',
              fixed: true,
              mass: 1,
              size: [extent, 0.12, 0.88],
              position: [(-sign * extent) / 2, -0.06, 0],
              label: '光滑导轨',
              color: '#527f8f',
            },
            {
              kind: 'block',
              id: 'anchor',
              fixed: true,
              mass: 1,
              size: [0.1, 1.6 * size, 0.8],
              position: [-sign * extent, size * 0.8, 0],
              label: '固定端',
              color: '#47647a',
            },
          ]
        : []),
    ],
    parameters: [
      {
        id: spring ? 'energy' : 'entrySpeed',
        label: spring ? '弹性势能' : '上带速率',
        unit: spring ? 'J' : 'm/s',
        value: speed,
        min: spring ? Math.min(0.1, speed) : 0,
        max: spring
          ? Math.min(
              100000,
              Math.max(20, speed * 2, Math.min(1000, (b.maxEnergy ?? b.minEnergy ?? 0) * 1.2)),
            )
          : Math.min(60, Math.max(10, 2 * speed)),
        step: 0.1,
        target: spring ? 'belt.energy' : 'belt.entrySpeed',
      },
      {
        id: 'beltSpeed',
        label: '带速（沿入口到远端为正）',
        unit: 'm/s',
        value: p.beltSpeed,
        min: -60,
        max: 60,
        step: 0.1,
        target: 'belt.beltSpeed',
      },
      {
        id: 'friction',
        label: '动摩擦因数',
        value: p.friction,
        min: 0,
        max: p.staticFriction ?? 2,
        step: 0.001,
        target: 'belt.friction',
      },
      {
        id: 'angleDeg',
        label: '坡角（上坡为正）',
        unit: '°',
        value: p.angleDeg,
        min: p.landingDrop === 'entry' ? 1 : -75,
        max: 75,
        step: 1,
        target: 'belt.angleDeg',
      },
    ],
  });
}
