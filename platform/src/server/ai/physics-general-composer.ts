import 'server-only';
import { physicsSceneSchema, type PhysicsSceneSpec } from '@/features/physics/scene-spec';
import { MODEL_TIMEOUT_MS } from '@/shared/api/timeouts';
import { modelJson, type ModelContent } from './model';
import { normalizePrimitiveScene } from './physics-momentum-router';
import { logAi } from './trace';
import type { GeneratedScene } from './physics-author';

const GENERAL_COMPOSER_PROMPT = `你是通用高中物理三维仿真拼装引擎的建模助手。请结合题干与二维装置图，先在 physicsCheck 中精确推演各阶段运动与关键临界量，再用基础三维积木拼装出完整、物理精确、无穿模的三维仿真场景 JSON。

建模与物理规则：
1. 必须先在 "physicsCheck" 中用 2~4 句话完成物理核对：
   - 核对各物体质量、初速、摩擦因数、装置左右衔接坐标。
   - 若题干含临界条件（如「最终恰好没有离开小车」「恰好到最高点」），必须由动量守恒与能量守恒算出精确几何量（例如 PQ 粗糙段长度 x），填入对应装置尺寸，使仿真忠实复现题目描述的临界现象！
   - 凡是纯符号量或「足够长」「未给劲度系数 k」等未定数值，直接选取一组物理自洽、保持题给比例的演示数值，绝不放弃生成。
2. 各积木精确字段名（禁止自造未列出的字段）：
   - 固定水平平台/导轨（如传送带左侧光滑水平面）：用 plank 且设 "fixed":true,"wheeled":false
     {"kind":"plank","id":"left_rail","label":"左侧光滑水平面","mass":100,"length":2.0,"thickness":0.3,"depth":1.0,"position":[-5.5,-0.15,0],"velocity":[0,0,0],"groundFriction":0,"topFriction":0,"restitution":1,"wheeled":false,"fixed":true,"color":"#64748b"}
   - conveyor（水平传送带，总高 0.28 m，上表面位于 position[1] + 0.14）：
     {"kind":"conveyor","id":"belt","label":"传送带","length":4.5,"speed":6,"position":[-2.25,-0.14,0],"friction":0.5,"color":"#226874"}
   - plank（可动小车/长木板，可带左/右挡板、分段摩擦区 topFrictionZones、端部单向轻弹簧 springBumper）：
     {"kind":"plank","id":"cart","label":"小车","mass":1,"length":2.4,"thickness":0.3,"depth":1.0,"position":[1.2,-0.15,0],"velocity":[0,0,0],"groundFriction":0,"topFriction":0.5,"topFrictionZones":[{"minLocalX":0,"maxLocalX":1.04,"mu":0.5},{"minLocalX":1.04,"maxLocalX":2.4,"mu":0}],"restitution":1,"wheeled":true,"fixed":false,"baffle":"right","baffleHeight":0.62,"baffleThickness":0.16,"springBumper":{"side":"right","restLength":1.2,"stiffness":40},"color":"#475569"}
     * 重要：若弹簧一端固定在小车/木板挡板上、另一端自由（物块滑到自由端 Q 才挤压弹簧），必须使用 plank.springBumper，严禁在 connectors 中把弹簧连在物块和小车之间（否则物块还在远处就会被拉扯）！
     * 重要：topFrictionZones 的 minLocalX / maxLocalX 是相对该木板左端点（0）的距离（范围 0 ~ length）；若小车右端有 springBumper，弹簧自由端 Q 距离左端 P 为 length - baffleThickness - restLength，建议留出 block.size[0]/2 的滑块半宽（即 freeX = 粗糙段长 x + block.size[0]/2），确保滑块在粗糙段滑满精确距离 x 后才接触弹簧。
     * 无挡板时不要写 baffle 字段。
   - block（滑块，建议边长 0.28~0.4 m）：
     {"kind":"block","id":"A","label":"物块 A","mass":1,"size":[0.28,0.28,0.28],"position":[-5.2,0.14,0],"velocity":[1,0,0],"friction":0.5,"restitution":1,"color":"#eb9860","fixed":false}
   - ball（小球）：
     {"kind":"ball","id":"A","label":"小球 A","mass":1,"radius":0.3,"position":[-2,0.3,0],"velocity":[4,0,0],"friction":0,"restitution":1,"color":"#e85d3f","fixed":false}
   - incline（斜面）：
     {"kind":"incline","id":"ramp","label":"斜面","angleDeg":37,"length":5,"position":[0,0,0],"facing":"right","friction":0.2,"color":"#64748b"}
   - arc_track（1/4圆弧槽）：
     {"kind":"arc_track","id":"arc","label":"圆弧槽","mass":3,"radius":2,"position":[2,0,0],"velocity":[0,0,0],"facing":"left","movable":true,"friction":0,"color":"#0ea5a4"}
3. 保证无缝衔接与无穿模：
   - 若传送带、左侧水平面与小车上表面齐平于 y = 0：设 ground.y = -0.30，固定平台 plank.position[1] = -0.15（thickness=0.30），conveyor.position[1] = -0.14，小车 plank.position[1] = -0.15（thickness=0.30），滑块 block.position[1] = size[1]/2。相邻装置的左/右端点 X 坐标必须严丝合缝相接（例如左平台 [-6.5, -4.5]，传送带 [-4.5, 0]，小车 [0, 2.4]）。
   - 若装置直接放在地面 y = 0：设 ground.y = 0，plank.position[1] = thickness/2，block.position[1] = size[1]/2。
   - dt 固定取 0.01，duration 取 4~8 s（足够完成全部阶段且不冗长）。
4. 只输出合法 JSON 对象：
{
  "physicsCheck": "简明推演：各阶段速度、临界距离与装置坐标校验",
  "version": 1,
  "templateId": "custom_scene",
  "title": "简洁标题",
  "summary": "一句话说明装置结构、运动阶段与演示取值",
  "gravity": 10,
  "duration": 5,
  "dt": 0.01,
  "ground": { "y": -0.3, "length": 30, "defaultFriction": 0, "restitution": 0.8, "frictionZones": [] },
  "walls": [],
  "bodies": [...],
  "connectors": [],
  "events": [],
  "parameters": [],
  "conservationNotes": ["核心物理规律与动量/能量观察要点"]
}`;

const num = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const str = (v: unknown, fallback: string) =>
  typeof v === 'string' && v.trim() ? v.trim() : fallback;
const vec3 = (v: unknown, fallback: [number, number, number]): [number, number, number] => {
  if (
    Array.isArray(v) &&
    v.length >= 2 &&
    v.every((x) => typeof x === 'number' && Number.isFinite(x))
  ) {
    return [v[0], v[1], typeof v[2] === 'number' ? v[2] : fallback[2]];
  }
  return fallback;
};

/**
 * Cleanly normalize common LLM key aliases, strip unrecognized cosmetic keys,
 * and repair common far-field spring / flush-height mistakes so valid general
 * 3D composite scenes simulate cleanly and never fail `.strict()` validation.
 */
export function sanitizeGeneralScene(raw: unknown): unknown {
  const pre = normalizePrimitiveScene(raw);
  if (!pre || typeof pre !== 'object') return pre;
  const obj = pre as Record<string, unknown>;

  const rawGround = (obj.ground && typeof obj.ground === 'object' ? obj.ground : {}) as Record<
    string,
    unknown
  >;
  const frictionZones = Array.isArray(rawGround.frictionZones)
    ? rawGround.frictionZones
        .filter((z): z is Record<string, unknown> => !!z && typeof z === 'object')
        .map((z) => ({
          minX: num(z.minX ?? z.xMin ?? z.startX, -5),
          maxX: num(z.maxX ?? z.xMax ?? z.endX, 5),
          mu: Math.min(2, Math.max(0, num(z.mu ?? z.friction, 0))),
          ...(typeof z.label === 'string' && z.label.trim()
            ? { label: z.label.trim().slice(0, 40) }
            : {}),
        }))
        .slice(0, 6)
    : [];

  const ground = {
    y: num(rawGround.y, 0),
    length: Math.min(80, Math.max(4, num(rawGround.length, 28))),
    defaultFriction: Math.min(
      2,
      Math.max(0, num(rawGround.defaultFriction ?? rawGround.friction, 0)),
    ),
    restitution: Math.min(1, Math.max(0, num(rawGround.restitution, 0.8))),
    frictionZones,
  };

  const walls = Array.isArray(obj.walls)
    ? obj.walls
        .filter((w): w is Record<string, unknown> => !!w && typeof w === 'object')
        .map((w, idx) => ({
          id: str(w.id, `W${idx + 1}`).slice(0, 40),
          label: str(w.label, '挡板').slice(0, 40),
          x: num(w.x, 5),
          height: Math.min(10, Math.max(0.4, num(w.height, 2.2))),
          thickness: Math.min(2, Math.max(0.1, num(w.thickness, 0.3))),
          restitution: Math.min(1, Math.max(0, num(w.restitution, 1))),
        }))
        .slice(0, 6)
    : [];

  const seenIds = new Set<string>();
  const uniqueId = (rawId: unknown, fallback: string) => {
    let base = str(rawId, fallback).slice(0, 36);
    if (!seenIds.has(base)) {
      seenIds.add(base);
      return base;
    }
    let k = 2;
    while (seenIds.has(`${base}_${k}`)) k++;
    base = `${base}_${k}`;
    seenIds.add(base);
    return base;
  };

  const bodies: Array<Record<string, unknown>> = Array.isArray(obj.bodies)
    ? obj.bodies
        .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object')
        .map((b, idx): Record<string, unknown> => {
          const kind = str(b.kind ?? b.type, 'block');
          const id = uniqueId(b.id, `B${idx + 1}`);
          const label = str(b.label ?? b.name, id).slice(0, 40);
          if (kind === 'conveyor') {
            const pos = vec3(b.position, [0, ground.y + 0.14, 0]);
            // If scene uses y=0 as top-surface plane (ground.y <= -0.2) and LLM wrote y=0 for conveyor,
            // shift center down by 0.14 so conveyor top sits flush at y=0.
            if (ground.y <= -0.2 && Math.abs(pos[1]) < 0.02) {
              pos[1] = -0.14;
            }
            return {
              kind: 'conveyor' as const,
              id,
              label,
              length: Math.min(80, Math.max(0.5, num(b.length ?? b.width, 4.5))),
              speed: Math.min(60, Math.max(-60, num(b.speed ?? b.beltSpeed, 4))),
              position: pos,
              friction: Math.min(2, Math.max(0, num(b.friction ?? b.mu, 0.3))),
              color: str(b.color, '#226874').slice(0, 24),
            };
          }
          if (kind === 'plank') {
            const sizeArr = Array.isArray(b.size) ? b.size : null;
            const length = Math.min(80, Math.max(0.5, num(b.length ?? sizeArr?.[0], 4)));
            const thickness = Math.min(1, Math.max(0.15, num(b.thickness ?? sizeArr?.[1], 0.3)));
            const depth = Math.min(3, Math.max(0.5, num(b.depth ?? sizeArr?.[2], 1.0)));
            const fixed = Boolean(b.fixed ?? b.static ?? false);
            const position = vec3(b.position, [0, ground.y + thickness / 2, 0]);
            const baffle =
              b.baffle === 'left' || b.baffle === 'right' || b.baffle === 'both'
                ? b.baffle
                : undefined;

            const rawZones = b.topFrictionZones ?? b.frictionZones;
            let topFrictionZones:
              Array<{ minLocalX: number; maxLocalX: number; mu: number }> | undefined;
            if (Array.isArray(rawZones)) {
              const plankLeft = position[0] - length / 2;
              const zones = rawZones
                .filter((z): z is Record<string, unknown> => !!z && typeof z === 'object')
                .map((z) => {
                  const hasLocal = z.minLocalX !== undefined || z.maxLocalX !== undefined;
                  let lo = num(z.minLocalX ?? z.minX ?? z.xMin ?? z.startX, 0);
                  let hi = num(z.maxLocalX ?? z.maxX ?? z.xMax ?? z.endX, length);
                  if (
                    !hasLocal &&
                    Math.abs(plankLeft) > 0.05 &&
                    lo >= plankLeft - 0.15 &&
                    hi <= plankLeft + length + 0.15
                  ) {
                    lo -= plankLeft;
                    hi -= plankLeft;
                  }
                  lo = Math.max(0, Math.min(length, lo));
                  hi = Math.max(lo, Math.min(length, hi));
                  return {
                    minLocalX: lo,
                    maxLocalX: hi,
                    mu: Math.min(2, Math.max(0, num(z.mu ?? z.friction, 0))),
                  };
                })
                .filter((z) => z.maxLocalX - z.minLocalX > 0.01)
                .slice(0, 6);
              if (zones.length > 0) topFrictionZones = zones;
            }

            const rawBumper = b.springBumper ?? b.bumperSpring ?? b.spring;
            let springBumper:
              { side: 'left' | 'right'; restLength: number; stiffness: number } | undefined;
            if (rawBumper && typeof rawBumper === 'object') {
              const rb = rawBumper as Record<string, unknown>;
              const side =
                rb.side === 'left'
                  ? ('left' as const)
                  : rb.side === 'right'
                    ? ('right' as const)
                    : baffle === 'left'
                      ? ('left' as const)
                      : ('right' as const);
              const restLength = Math.min(
                Math.max(0.2, length * 0.85),
                Math.max(0.15, num(rb.restLength ?? rb.length, Math.min(1.2, length * 0.45))),
              );
              springBumper = {
                side,
                restLength,
                stiffness: Math.min(5000, Math.max(0.5, num(rb.stiffness ?? rb.k, 40))),
              };
            }

            return {
              kind: 'plank' as const,
              id,
              label,
              mass: Math.min(1000, Math.max(0.05, num(b.mass, fixed ? 100 : 2))),
              length,
              thickness,
              depth,
              position,
              velocity: fixed
                ? ([0, 0, 0] as [number, number, number])
                : vec3(b.velocity, [0, 0, 0]),
              groundFriction: Math.min(2, Math.max(0, num(b.groundFriction, 0))),
              topFriction: Math.min(
                2,
                Math.max(0, num(b.topFriction ?? b.friction, fixed ? 0 : 0.25)),
              ),
              ...(topFrictionZones ? { topFrictionZones } : {}),
              restitution: Math.min(1, Math.max(0, num(b.restitution, 0.8))),
              wheeled: fixed ? false : Boolean(b.wheeled ?? true),
              ...(fixed ? { fixed: true } : {}),
              ...(baffle ? { baffle } : {}),
              ...(typeof b.baffleHeight === 'number'
                ? { baffleHeight: Math.min(3, Math.max(0.1, b.baffleHeight)) }
                : {}),
              ...(typeof b.baffleThickness === 'number'
                ? { baffleThickness: Math.min(1, Math.max(0.05, b.baffleThickness)) }
                : {}),
              ...(springBumper ? { springBumper } : {}),
              color: str(b.color, fixed ? '#64748b' : '#475569').slice(0, 24),
            };
          }
          if (kind === 'ball') {
            const radius = Math.min(2, Math.max(0.08, num(b.radius, 0.3)));
            return {
              kind: 'ball' as const,
              id,
              label,
              mass: Math.min(1000, Math.max(0.01, num(b.mass, 1))),
              radius,
              position: vec3(b.position, [0, ground.y + radius, 0]),
              velocity: vec3(b.velocity, [0, 0, 0]),
              friction: Math.min(2, Math.max(0, num(b.friction, 0))),
              restitution: Math.min(1, Math.max(0, num(b.restitution, 1))),
              color: str(b.color, '#e85d3f').slice(0, 24),
              fixed: Boolean(b.fixed ?? b.static ?? false),
            };
          }
          if (kind === 'incline') {
            return {
              kind: 'incline' as const,
              id,
              label,
              angleDeg: Math.min(75, Math.max(5, num(b.angleDeg ?? b.angle, 30))),
              length: Math.min(80, Math.max(0.5, num(b.length, 4))),
              position: vec3(b.position, [0, ground.y, 0]),
              facing: b.facing === 'left' ? ('left' as const) : ('right' as const),
              friction: Math.min(2, Math.max(0, num(b.friction, 0.15))),
              color: str(b.color, '#64748b').slice(0, 24),
            };
          }
          if (kind === 'arc_track') {
            return {
              kind: 'arc_track' as const,
              id,
              label,
              mass: Math.min(1000, Math.max(0.05, num(b.mass, 3))),
              radius: Math.min(20, Math.max(0.3, num(b.radius, 2))),
              ...(typeof b.sweepDeg === 'number'
                ? { sweepDeg: Math.min(180, Math.max(10, b.sweepDeg)) }
                : {}),
              position: vec3(b.position, [0, ground.y, 0]),
              velocity: vec3(b.velocity, [0, 0, 0]),
              facing: b.facing === 'right' ? ('right' as const) : ('left' as const),
              movable: Boolean(b.movable ?? true),
              friction: Math.min(2, Math.max(0, num(b.friction, 0))),
              color: str(b.color, '#0ea5a4').slice(0, 24),
            };
          }
          // Default: block
          const size = vec3(b.size, [0.36, 0.36, 0.36]);
          return {
            kind: 'block' as const,
            id,
            label,
            mass: Math.min(1000, Math.max(0.01, num(b.mass, 1))),
            size,
            position: vec3(b.position, [0, ground.y + size[1] / 2, 0]),
            velocity: vec3(b.velocity, [0, 0, 0]),
            friction: Math.min(2, Math.max(0, num(b.friction, 0))),
            restitution: Math.min(1, Math.max(0, num(b.restitution, 1))),
            color: str(b.color, '#eb9860').slice(0, 24),
            fixed: Boolean(b.fixed ?? b.static ?? false),
            ...(typeof b.onPlankId === 'string' && b.onPlankId ? { onPlankId: b.onPlankId } : {}),
          };
        })
        .slice(0, 12)
    : [];

  const bodyById = new Map(bodies.map((b) => [String(b.id), b]));
  const bodyIds = new Set(bodyById.keys());

  const connectors: Array<Record<string, unknown>> = [];
  if (Array.isArray(obj.connectors)) {
    for (let idx = 0; idx < obj.connectors.length && connectors.length < 6; idx++) {
      const c = obj.connectors[idx];
      if (!c || typeof c !== 'object') continue;
      const rec = c as Record<string, unknown>;
      const aId = typeof rec.bodyA === 'string' ? rec.bodyA : '';
      const bId = typeof rec.bodyB === 'string' ? rec.bodyB : '';
      if (!aId || !bId || aId === bId || !bodyIds.has(aId) || !bodyIds.has(bId)) continue;
      const kind = str(rec.kind ?? rec.type, 'spring');
      if (kind === 'rod') {
        connectors.push({
          kind: 'rod' as const,
          id: str(rec.id, `R${idx + 1}`).slice(0, 40),
          label: str(rec.label, '轻杆').slice(0, 40),
          bodyA: aId,
          bodyB: bId,
          length: Math.min(15, Math.max(0.2, num(rec.length, 2))),
          rigid: Boolean(rec.rigid ?? true),
        });
        continue;
      }
      // Guard: if a spring connector connects a distant block/ball to a baffled plank,
      // convert it to a one-sided plank.springBumper so it never yanks the block from afar!
      const bodyA = bodyById.get(aId)!;
      const bodyB = bodyById.get(bId)!;
      const plank = bodyA.kind === 'plank' ? bodyA : bodyB.kind === 'plank' ? bodyB : null;
      const mover = bodyA.kind === 'plank' ? bodyB : bodyB.kind === 'plank' ? bodyA : null;
      if (plank && mover && (mover.kind === 'block' || mover.kind === 'ball')) {
        const pPos = plank.position as [number, number, number];
        const mPos = mover.position as [number, number, number];
        const pLen = Number(plank.length ?? 4);
        if (Math.abs(mPos[0] - pPos[0]) > pLen * 0.5) {
          if (!plank.springBumper) {
            const side = plank.baffle === 'left' ? 'left' : 'right';
            plank.springBumper = {
              side,
              restLength: Math.min(
                pLen * 0.6,
                Math.max(0.3, num(rec.restLength ?? rec.length, 1.2)),
              ),
              stiffness: Math.min(5000, Math.max(0.5, num(rec.stiffness ?? rec.k, 40))),
            };
          }
          continue;
        }
      }
      connectors.push({
        kind: 'spring' as const,
        id: str(rec.id, `S${idx + 1}`).slice(0, 40),
        label: str(rec.label, '轻弹簧').slice(0, 40),
        bodyA: aId,
        bodyB: bId,
        stiffness: Math.min(5000, Math.max(0.5, num(rec.stiffness ?? rec.k, 40))),
        restLength: Math.min(15, Math.max(0.3, num(rec.restLength ?? rec.length, 2))),
        initialCompression: Math.min(5, Math.max(-5, num(rec.initialCompression, 0))),
        releaseTime: Math.min(20, Math.max(0, num(rec.releaseTime, 0))),
      });
    }
  }

  const events = Array.isArray(obj.events)
    ? obj.events
        .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
        .flatMap((e): PhysicsSceneSpec['events'] => {
          const kind = str(e.kind ?? e.type, '');
          if (
            kind === 'explosion' &&
            typeof e.bodyA === 'string' &&
            typeof e.bodyB === 'string' &&
            e.bodyA !== e.bodyB &&
            bodyIds.has(e.bodyA) &&
            bodyIds.has(e.bodyB)
          ) {
            return [
              {
                kind: 'explosion' as const,
                time: Math.min(20, Math.max(0, num(e.time, 0.2))),
                bodyA: e.bodyA,
                bodyB: e.bodyB,
                impulse: Math.min(500, Math.max(0.05, num(e.impulse, 5))),
                direction: vec3(e.direction, [1, 0, 0]),
                label: str(e.label, '瞬时爆炸分离').slice(0, 60),
              },
            ];
          }
          if (kind === 'impulse' && typeof e.bodyId === 'string' && bodyIds.has(e.bodyId)) {
            return [
              {
                kind: 'impulse' as const,
                time: Math.min(20, Math.max(0, num(e.time, 0.2))),
                bodyId: e.bodyId,
                impulse: vec3(e.impulse, [4, 0, 0]),
                label: str(e.label, '瞬时冲量').slice(0, 60),
              },
            ];
          }
          return [];
        })
        .slice(0, 6)
    : [];

  const duration = Math.min(12, Math.max(1, num(obj.duration, 6)));
  // Keep frame count snappy (substeps=8 handles fine accuracy internally)
  const dt = Math.min(0.03, Math.max(0.01, num(obj.dt, 0.01)));

  return {
    version: 1,
    templateId: 'custom_scene',
    title: str(obj.title, '物理复合仿真').slice(0, 120),
    summary: str(obj.summary, '').slice(0, 400),
    gravity: Math.min(30, Math.max(0, num(obj.gravity, 10))),
    duration,
    dt,
    ground,
    walls,
    bodies,
    connectors,
    events,
    parameters: [],
    conservationNotes: Array.isArray(obj.conservationNotes)
      ? obj.conservationNotes
          .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
          .map((n) => n.trim().slice(0, 200))
          .slice(0, 6)
      : [],
  };
}

const generalSceneValidator = physicsSceneSchema
  .omit({ mechanism: true, symbols: true })
  .superRefine((spec, ctx) => {
    const ids = new Set(spec.bodies.map((b) => b.id));
    if (ids.size !== spec.bodies.length) {
      ctx.addIssue({ code: 'custom', message: '物体 id 重复' });
    }
    for (const link of [...spec.connectors, ...spec.events]) {
      const refs = 'bodyA' in link ? [link.bodyA, link.bodyB] : [link.bodyId];
      if (refs.some((id) => !ids.has(id)) || new Set(refs).size !== refs.length) {
        ctx.addIssue({ code: 'custom', message: '连接件或事件引用了不存在的物体 id' });
      }
    }
  });

/**
 * General-purpose VLM -> 3D Physics Engine scene composer.
 * Handles arbitrary composite multi-apparatus problems (e.g. conveyor + wheeled baffled cart +
 * spring, incline + conveyor + collision, etc.) without requiring per-problem parsers.
 */
export async function composeGeneralPhysicsScene(
  content: ModelContent,
  recognizedText: string,
): Promise<GeneratedScene | null> {
  let feedback = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    let raw: unknown;
    try {
      raw = await modelJson(GENERAL_COMPOSER_PROMPT + feedback, content, 3800, {
        timeoutMs: MODEL_TIMEOUT_MS,
        disableThinking: true,
      });
    } catch (error) {
      logAi('physics-scene.general_composer_error', {
        attempt: attempt + 1,
        reason: error instanceof Error ? error.message : 'unknown',
      });
      return null;
    }

    const sanitized = sanitizeGeneralScene(raw);
    const parsed = generalSceneValidator.safeParse(sanitized);
    if (parsed.success) {
      const spec: PhysicsSceneSpec = parsed.data;
      logAi('physics-scene.general_composer_ok', {
        attempt: attempt + 1,
        bodies: spec.bodies
          .map(
            (b) =>
              `${b.id}:${b.kind}${b.kind === 'plank' && b.fixed ? '(fixed)' : ''}${b.kind === 'plank' && b.springBumper ? '(spring)' : ''}@${b.position[0].toFixed(2)},${b.position[1].toFixed(2)}`,
          )
          .join('|'),
        connectors: spec.connectors.length,
        duration: spec.duration,
        dt: spec.dt,
      });
      return {
        spec,
        source: 'ai',
        verification: '已由通用三维物理引擎按题图自动拼装复合装置并实时积分。',
        recognizedText,
      };
    }

    const issues = parsed.error.issues
      .slice(0, 4)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('；');
    logAi('physics-scene.general_composer_retry', { attempt: attempt + 1, issues });
    feedback = `\n上次 JSON 校验未通过（${issues}），请修正字段并返回完整合法 JSON。`;
  }
  return null;
}
