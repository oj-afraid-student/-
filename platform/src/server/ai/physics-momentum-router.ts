import 'server-only';
import { makeMechanismScene } from '@/features/physics/mechanisms';
import { mechanismSchema, type Mechanism } from '@/features/physics/mechanism-schema';
import { bumperSchema } from '@/features/physics/spring-impact-schema';
import { inclineCollisionSchema, twoBlocksPlankSchema } from '@/features/physics/transport-schema';
import { mathText, resolveSymbols } from '@/features/physics/symbolic-plan';
import { withSymbols } from '@/features/physics/symbols';
import { problemStem } from './physics-transport';
import type { GeneratedScene } from './physics-author';

export const FLIGHT_ARC_PROTOCOL =
  'flight_arc_impact：光滑水平台面（高台）上两小球 A、B 发生弹性正碰；碰后 A 从一侧边缘水平飞出落到比台面低 h 的地面（水平射程 x），B 从另一侧边缘水平飞出后刚好沿切线进入半径为 R 的固定竖直光滑圆弧/圆形轨道（入口半径与竖直方向夹角 θ），且恰好通过轨道最高点。字段：direction("right"或"left"，按 B 飞出方向),height(高差 h，米),distance(A 落点水平距离 x，米),radius(圆弧半径 R，米),angleDeg(入口夹角 θ，度),gravity(默认10),massB(B 质量 kg),assumptions(字符串数组，无则[])。A 的质量和碰前初速由程序反解，无需填写。';

export const PENDULUM_PROTOCOL =
  'string_pendulum：不可伸长轻绳/细线一端固定于 O 点，另一端系摆球，由静止释放摆至最低点（可与静止物块或木板/小车碰撞；物块可静置于小车/木板一端，车面可有粗糙水平段 s 与光滑 1/4 圆弧 R）。字段：direction("right"或"left"，按摆球到达最低点时的运动方向),gravity(默认10),angleDeg(释放时绳与竖直方向夹角，水平拉直为90),length(绳长 L，米),bobMass(摆球质量 kg),stopAtBottom(是否仅演示到最低点，布尔),hit(无碰撞填 null；有碰撞填 {"target":"block"表示球撞物块或"cart"表示球直接撞木板/小车,"blockMass":物块质量,"restitution":弹性碰撞填1,"removeBob":碰后是否撤去小球,"cart":无小车填null，有小车填{"cartMass":小车/木板质量,"distance":水平段长 s,"radius":圆弧半径 R 无圆弧填0,"friction":物块与木板/小车间摩擦因数 μ,"groundFriction":木板与地面摩擦因数，光滑填0}}),assumptions(字符串数组，无则[])。务必看清题干和二维图：球撞的是“物块”还是“木板/小车”。';

export const TWO_BLOCKS_PLANK_PROTOCOL =
  'two_blocks_plank：光滑水平面上放置一块长木板 C（可选左/右端带固定挡板 baffle="left"|"right"|"both"），木板上有两个滑块 A、B 同时滑行并分阶段与木板共速。字段：massA,massB,boardMass,velocityA,velocityB(向右为正),boardVelocity(默认0),frictionA,frictionB,gravity(默认10),baffle(右端有挡板填"right"，左端填"left"，无挡板省略),representative(纯符号取代表值填true，严格保留 m/2m/3m 与 v0/2v0 比例)。';

export const INCLINE_COLLISION_PROTOCOL =
  'incline_collision：固定足够长斜面上的两物体碰撞或“斜面上的木板（含下端挡板）+ 上表面滑块”多次弹性/非弹性碰撞。字段：angleDeg(斜面倾角，度),facing("right"表示左上右下倾斜，或"left"),gravity(默认10),massA(上方滑块A质量),massB(下方滑块或木板B质量),gap(A与B或挡板的沿斜面初始距离L，米),velocityA(沿斜面向下初速，静止填0),velocityB(沿斜面向下初速，静止填0),frictionA(A与B间或A与斜面间动摩擦因数，光滑填0),frictionB(B与斜面间动摩擦因数，光滑填0),onBoard(A是否放在木板B上表面，布尔),restitution(弹性碰撞1，完全非弹性0),maxImpacts(碰撞次数1~6，多次碰撞取3),representative(纯符号取代表值时true)。';

export const ARC_TRANSFER_PROTOCOL =
  'arc_transfer：光滑水平面上初静止且可自由滑动的光滑四分之一圆弧体/圆弧槽 C。小球 B 直接滑上它，或小球 A（可由左端固定弹簧弹出）先与静止 B 弹性正碰后 B 滑上 C。字段：massA(不碰撞填null),massB,arcMass(C 的质量),radius,gravity,direction("right"或"left"),spring(布尔),entry({"kind":"top"} 恰好到弧顶与 C 相对静止，或 {"kind":"rise","height":高度}，或 {"kind":"speed","speed":入射球碰前速率}，或 {"kind":"energy","energy":弹簧储能})。保留质量倍数与符号。';

export type MomentumFamily =
  | 'incline_collision'
  | 'flight_arc'
  | 'pendulum'
  | 'arc_transfer'
  | 'line_impact'
  | 'plank_spring'
  | 'recoil'
  | 'vertical_impact';

/**
 * Detect which momentum/collision sub-families match the problem text so retry prompts
 * stay compact and focused (1-3 protocols instead of 18 competing schemas).
 */
export function detectMomentumFamilies(text: string): MomentumFamily[] {
  const s = problemStem(mathText(text));
  const out: MomentumFamily[] = [];
  if (/斜面|斜坡|倾角/.test(s) && /碰撞|正碰|相碰|相撞|挡板/.test(s) && !/弹簧/.test(s)) {
    out.push('incline_collision');
  }
  if (
    /平台|高台|桌面|台面/.test(s) &&
    /碰撞|正碰|碰后|相碰/.test(s) &&
    /飞出|平抛|抛出/.test(s) &&
    /圆弧|圆轨道|圆形轨道/.test(s)
  ) {
    out.push('flight_arc');
  }
  if (/单摆|摆球|摆锤|(?:轻绳|细绳|细线|轻线).{0,18}(?:悬挂|悬于|悬点|等高|最低点|摆)/.test(s)) {
    out.push('pendulum');
  }
  if (/圆弧|弧形轨道|圆弧槽|弧面体|曲面体/.test(s) && !/固定圆弧|传送带/.test(s)) {
    out.push('arc_transfer');
  }
  if (/爆炸|炮弹|礼花|反冲|分裂|炸开/.test(s)) {
    out.push('recoil');
  }
  if (/木板|平板车|小车|长木板|弹簧/.test(s)) {
    out.push('plank_spring');
  }
  if (/碰撞|正碰|相碰|相撞|追碰|粘连|粘在一起|弹碰|动量守恒/.test(s)) {
    out.push('line_impact');
  }
  if (/竖直.{0,6}(?:下落|落下|碰地|反弹)|自由落体|碰地|缓冲|冲量/.test(s)) {
    out.push('vertical_impact');
  }
  return out;
}

/**
 * Build a focused retry prompt containing ONLY the 1-3 momentum/collision protocols
 * relevant to the detected apparatus. Dramatically improves LLM JSON accuracy.
 */
export function buildFocusedMomentumPrompt(
  families: MomentumFamily[],
  protocols: {
    symbol: string;
    lineImpact: string;
    springImpact: string;
    transport: string;
  },
): string | null {
  if (!families.length) return null;
  const parts: string[] = [
    '本题属于高中物理动量守恒与碰撞问题。请严格对照原图和题干，从下面精简后的候选协议中选出最匹配的一个，只输出合法 JSON {"text":"完整题干与图上读数","model":{...}}。禁止把选项当已知；对于纯符号量或「足够长 / 一定初速度 / 适当间距」等未定数值，请直接由你选取一组物理自洽、严格保持比例的合理演示数值，不要返回 incomplete；所有嵌套对象必须使用 "kind" 字段（不要用 "type"）。',
    protocols.symbol,
  ];
  const primary = families.slice(0, 3);
  if (primary.includes('incline_collision')) parts.push(INCLINE_COLLISION_PROTOCOL);
  if (primary.includes('flight_arc')) parts.push(FLIGHT_ARC_PROTOCOL);
  if (primary.includes('pendulum')) parts.push(PENDULUM_PROTOCOL);
  if (primary.includes('arc_transfer')) parts.push(ARC_TRANSFER_PROTOCOL);
  if (primary.includes('line_impact')) parts.push(protocols.lineImpact);
  if (primary.includes('plank_spring')) {
    parts.push(TWO_BLOCKS_PLANK_PROTOCOL);
    parts.push(protocols.springImpact);
    parts.push(protocols.transport);
  }
  if (primary.includes('recoil') && !primary.includes('plank_spring')) {
    parts.push(protocols.transport);
  }
  if (primary.includes('vertical_impact')) {
    parts.push(
      'vertical_impact：单个物体竖直撞地、反弹或缓冲停止。字段 mass(kg),gravity(10),incoming({"kind":"height"|"speed","value":非负数}),outgoing({"kind":"height"|"speed","value":非负数}),contactTime(秒或null),bufferFraction(分数或null)。',
    );
  }
  return parts.join('\n');
}

const NESTED_UNION_KEYS = new Set([
  'entry',
  'incoming',
  'outgoing',
  'release',
  'stopReading',
  'until',
]);

/**
 * Recursively normalize purely syntactic LLM formatting quirks without altering
 * physical meaning:
 * - Maps nested `type` -> `kind` on discriminated unions
 * - Parses clean numeric strings like "2 kg", "0.4m", "60°" when unambiguous
 * - Ensures `assumptions` is an array when omitted on models that accept it
 */
export function normalizeModelPayload(value: unknown, parentKey?: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeModelPayload(item, parentKey));
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const shouldMapType =
    !('kind' in src) &&
    typeof src.type === 'string' &&
    (!parentKey ||
      NESTED_UNION_KEYS.has(parentKey) ||
      parentKey === 'stages' ||
      parentKey === 'bodies' ||
      parentKey === 'connectors' ||
      parentKey === 'events');

  for (const [key, rawVal] of Object.entries(src)) {
    if (shouldMapType && key === 'type') {
      out.kind = rawVal;
      continue;
    }
    if (
      typeof rawVal === 'string' &&
      key !== 'text' &&
      key !== 'title' &&
      key !== 'summary' &&
      key !== 'id' &&
      key !== 'label' &&
      key !== 'missing'
    ) {
      const trimmed = rawVal.trim();
      const siNum = trimmed.match(
        /^([+-]?\d+(?:\.\d+)?)\s*(?:kg|m|s|m\/s|m\/s\^?2|N\/m|J|°|度)?$/i,
      );
      if (
        siNum &&
        !['kind', 'direction', 'shape', 'uphill', 'contact', 'source', 'axis', 'a', 'b'].includes(
          key,
        )
      ) {
        out[key] = Number(siNum[1]);
        continue;
      }
    }
    out[key] = normalizeModelPayload(rawVal, key);
  }
  if (
    (out.kind === 'flight_arc_impact' || out.kind === 'string_pendulum') &&
    out.assumptions === undefined
  ) {
    out.assumptions = [];
  }
  return out;
}

/**
 * Normalize common LLM formatting quirks in raw `physicsSceneSchema` ("other") output:
 * - 2D vectors [x, y] -> [x, y, 0]
 * - 2D size [w, h] -> [w, h, 0.8]
 * - Map `type` -> `kind` on bodies/connectors/events
 * - Snap resting ground bodies that slightly penetrate ground.y
 */
export function normalizePrimitiveScene(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = structuredClone(raw) as Record<string, unknown>;
  const padVec3 = (v: unknown, defZ = 0) => {
    if (
      Array.isArray(v) &&
      v.length === 2 &&
      v.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      return [v[0], v[1], defZ];
    }
    return v;
  };
  const groundY =
    obj.ground &&
    typeof obj.ground === 'object' &&
    typeof (obj.ground as Record<string, unknown>).y === 'number'
      ? ((obj.ground as Record<string, unknown>).y as number)
      : 0;

  if (Array.isArray(obj.bodies)) {
    obj.bodies = obj.bodies.map((b) => {
      if (!b || typeof b !== 'object') return b;
      const body = { ...(b as Record<string, unknown>) };
      if (!body.kind && typeof body.type === 'string') {
        body.kind = body.type;
        delete body.type;
      }
      if (body.position) body.position = padVec3(body.position, 0);
      if (body.velocity) body.velocity = padVec3(body.velocity, 0);
      if (body.size) body.size = padVec3(body.size, 0.8);
      if (
        Array.isArray(body.position) &&
        typeof body.position[1] === 'number' &&
        body.kind === 'ball' &&
        typeof body.radius === 'number' &&
        body.position[1] < groundY + body.radius - 1e-3
      ) {
        body.position = [body.position[0], groundY + body.radius, body.position[2] ?? 0];
      }
      if (
        Array.isArray(body.position) &&
        typeof body.position[1] === 'number' &&
        body.kind === 'block' &&
        Array.isArray(body.size) &&
        typeof body.size[1] === 'number' &&
        !body.onPlankId &&
        body.position[1] < groundY + body.size[1] / 2 - 1e-3
      ) {
        body.position = [body.position[0], groundY + body.size[1] / 2, body.position[2] ?? 0];
      }
      return body;
    });
  }
  if (Array.isArray(obj.connectors)) {
    obj.connectors = obj.connectors.map((c) => {
      if (!c || typeof c !== 'object') return c;
      const conn = { ...(c as Record<string, unknown>) };
      if (!conn.kind && typeof conn.type === 'string') {
        conn.kind = conn.type;
        delete conn.type;
      }
      return conn;
    });
  }
  if (Array.isArray(obj.events)) {
    obj.events = obj.events.map((e) => {
      if (!e || typeof e !== 'object') return e;
      const ev = { ...(e as Record<string, unknown>) };
      if (!ev.kind && typeof ev.type === 'string') {
        ev.kind = ev.type;
        delete ev.type;
      }
      if (ev.direction) ev.direction = padVec3(ev.direction, 0);
      if (ev.impulse && Array.isArray(ev.impulse)) ev.impulse = padVec3(ev.impulse, 0);
      return ev;
    });
  }
  return obj;
}

const num = String.raw`(\d+(?:\.\d+)?)`;

/**
 * Deterministic parser for horizontal smooth track + two blocks A, B coupled by
 * a light spring + a wheeled cart/plank on one side of the track (e.g. Example 3:
 * B with spring attached moves toward A -> A separates from spring -> A slides onto cart M).
 */
export function readSpringBumperCart(source: string, corrections = '') {
  const s = problemStem(mathText([corrections, source].join('。')))
    .replace(/千克|公斤|[kK][gG]/g, 'kg')
    .replace(/(?<=\d)克/g, 'g')
    .replace(/厘米|厘m/g, 'cm')
    .replace(/m_([ABab12])/g, 'm$1');

  if (
    !/弹簧/.test(s) ||
    !/小车|平板小?车|木板/.test(s) ||
    !/滑上小车|上小车|滑上木板/.test(s) ||
    /圆弧|半圆|斜面|传送带|单摆|轻绳|挡板|竖直/.test(s)
  ) {
    return null;
  }

  const readVal = (re: RegExp) => {
    const m = s.match(re);
    return m ? Number(m[1]) : undefined;
  };

  const mA =
    readVal(/(?:m[A1]|物块A.{0,6}质量)(?:为|是|=)?(\d+(?:\.\d+)?)kg/) ??
    readVal(/质量分别(?:为|是)?(?:mA=)?(\d+(?:\.\d+)?)kg/);
  const mB =
    readVal(/(?:m[B2]|物块B.{0,6}质量)(?:为|是|=)?(\d+(?:\.\d+)?)kg/) ??
    readVal(/质量分别(?:为|是)?[^，,。]{0,16}[、,和与](?:mB=)?(\d+(?:\.\d+)?)kg/);
  const cartMass =
    readVal(/(?:质量(?:为|是)?M|M)(?:为|是|=)(\d+(?:\.\d+)?)kg/) ??
    readVal(/小车[^。]{0,16}质量(?:为|是|=)?(\d+(?:\.\d+)?)kg/);
  const length =
    readVal(/(?:长(?:度)?(?:为|是)?L?|L)(?:=|为|是)(\d+(?:\.\d+)?)(cm|m)(?!\/)/) !== undefined
      ? (() => {
          const m = s.match(/(?:长(?:度)?(?:为|是)?L?|L)(?:=|为|是)(\d+(?:\.\d+)?)(cm|m)(?!\/)/);
          return m ? Number(m[1]) / (m[2] === 'cm' ? 100 : 1) : undefined;
        })()
      : undefined;
  const mu = readVal(/(?:动)?摩擦[因系]数(?:为|是|=)?(?:μ=|u=)?(\d+(?:\.\d+)?)/);
  const g = readVal(/g(?:取|为|=)(\d+(?:\.\d+)?)/) ?? 10;
  const speed =
    readVal(/(?:初速度|速度)(?:为|是|=)?(?:v0=)?(\d+(?:\.\d+)?)m\/s/) ??
    readVal(/v0=(\d+(?:\.\d+)?)m\/s/);

  if (!mA || !mB || !cartMass || !length || mu === undefined || !speed) return null;

  // Determine direction & which block carries the initial velocity
  const leftMotion =
    /向左(?:运动|的初速度)|轨道左侧[^。]{0,16}小车|左侧[^。]{0,12}停着[^。]{0,12}小车/.test(s);
  const bMovesLeft = leftMotion && /给\s*B|B\s*(?:物体|物块)?以/.test(s);
  const velocityA = bMovesLeft ? 0 : leftMotion ? -speed : speed;
  const velocityB = bMovesLeft ? -speed : 0;
  const cartSide: 'left' | 'right' = leftMotion ? 'left' : 'right';

  const parsed = bumperSchema.safeParse({
    kind: 'spring_bumper',
    massA: mA,
    massB: mB,
    velocityA,
    velocityB,
    stiffness: null,
    cart: {
      side: cartSide,
      mass: cartMass,
      length,
      friction: mu,
      gravity: g,
    },
  });
  if (!parsed.success) return null;
  return { model: parsed.data, symbols: [] };
}

/**
 * Deterministic parser for inclined-plane collisions & board-with-baffle-on-incline
 * multi-impact problems (supports both numeric and purely symbolic inputs).
 */
export function readInclineCollision(source: string, corrections = '') {
  const s = problemStem(mathText([corrections, source].join('。')))
    .replace(/千克|公斤|[kK][gG]/g, 'kg')
    .replace(/(?<=\d)克/g, 'g')
    .replace(/厘米|厘m/g, 'cm')
    .replace(/\\?circ/g, '°');

  if (
    !/斜面|斜坡/.test(s) ||
    !/碰撞|正碰|相碰|相撞/.test(s) ||
    /弹簧|圆弧|传送带|单摆|轻绳|平抛/.test(s)
  ) {
    return null;
  }

  const readNum = (re: RegExp) => {
    const m = s.match(re);
    return m ? Number(m[1]) : undefined;
  };
  const angleDeg =
    readNum(/(?:倾角|夹角)(?:为|是|=)?(?:θ=)?(\d+(?:\.\d+)?)(?:°|度)/) ??
    readNum(/(\d+(?:\.\d+)?)(?:°|度)/) ??
    37;
  const gravity = readNum(/g\s*(?:=|取|为)\s*(\d+(?:\.\d+)?)/) ?? 10;
  const onBoard = /木板|长板/.test(s) && /上表面|挡板/.test(s);

  const mA =
    readNum(/(?:滑块|物块)?A[^。，,]{0,12}质量(?:为|是|=)?(\d+(?:\.\d+)?)kg/) ??
    readNum(/m[A1](?:=|为)(\d+(?:\.\d+)?)kg/) ??
    readNum(/质量(?:为|是)?(\d+(?:\.\d+)?)kg的?(?:小)?(?:滑块|物块)A/);
  const mB =
    readNum(
      /(?:木板|滑块|物块)?B(?:[(（][^）)]*[）)])?[^。，,]{0,14}质量(?:为|是|=)?(\d+(?:\.\d+)?)kg/,
    ) ??
    readNum(/m[B2](?:=|为)(\d+(?:\.\d+)?)kg/) ??
    readNum(/质量(?:为|是)?(\d+(?:\.\d+)?)kg的?(?:木板|滑块|物块)B/);

  const gapMatch = s.match(/(?:距离|间距|相距)(?:为|是|=)?(?:[Ll]=)?(\d+(?:\.\d+)?)(cm|m)(?!\/)/);
  const gap = gapMatch
    ? Number(gapMatch[1]) / (gapMatch[2] === 'cm' ? 100 : 1)
    : /(?:距离|间距|相距)(?:为|是)?[Ll]/.test(s)
      ? 3
      : undefined;

  const smoothTop = /上表面光滑|A[、,与和]B间光滑/.test(s);
  const muA = smoothTop
    ? 0
    : (readNum(
        /(?:A与(?:B|木板|斜面)|A[、,]B间)[^。，,]{0,10}摩擦[因系]数(?:为|是|=)?(\d+(?:\.\d+)?)/,
      ) ?? 0);
  const muB =
    readNum(/(?:B|木板)与斜面间?的?(?:动)?摩擦[因系]数(?:为|是|=)?(\d+(?:\.\d+)?)/) ??
    readNum(/(?:动)?摩擦[因系]数(?:为|是|=)?(?:μ=)?(\d+(?:\.\d+)?)/) ??
    0.5;

  const inelastic = /完全非弹性|粘连|黏连|粘在一起/.test(s);
  const restitution = inelastic ? 0 : 1;
  const countMap: Record<string, number> = {
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    '2': 2,
    '3': 3,
    '4': 4,
    '5': 5,
  };
  const mentionedCounts = [...s.matchAll(/第([二三四五2345])次碰撞/g)].map(
    (m) => countMap[m[1]] ?? 2,
  );
  const maxImpacts = mentionedCounts.length
    ? Math.max(...mentionedCounts)
    : /多次|反复/.test(s)
      ? 3
      : 2;
  const facing: 'left' | 'right' = /左下|向左下|右高左低/.test(s) ? 'left' : 'right';

  const representative = mA == null || mB == null || gap == null;
  const parsed = inclineCollisionSchema.safeParse({
    kind: 'incline_collision',
    angleDeg,
    facing,
    gravity,
    massA: mA ?? 1,
    massB: mB ?? 2,
    gap: gap ?? 3,
    velocityA: 0,
    velocityB: 0,
    frictionA: muA,
    frictionB: muB,
    onBoard,
    restitution,
    maxImpacts,
    representative,
  });
  if (!parsed.success) return null;
  return { model: parsed.data, symbols: [] };
}

/**
 * Deterministic parser for two blocks A & B sliding simultaneously on a free plank/board C
 * (optionally with an L-shaped end baffle) on a smooth horizontal surface.
 * Supports both concrete values and purely symbolic ratios (m, 2m, 3m, v0, 2v0, mu, g).
 */
export function readTwoBlocksPlank(source: string, corrections = '') {
  const s = problemStem(mathText([corrections, source].join('。')))
    .replace(/千克|公斤|[kK][gG]/g, 'kg')
    .replace(/(?<=\d)克/g, 'g');

  if (
    !/木板|平板车|长板/.test(s) ||
    !/两(?:块|个)(?:可视为质点的?)?(?:小)?(?:滑块|物块|木块)|滑块\s*A\s*(?:和|与|、)\s*B|物块\s*A\s*(?:和|与|、)\s*B/.test(
      s,
    ) ||
    /弹簧|圆弧|斜面|传送带|单摆|轻绳/.test(s)
  ) {
    return null;
  }

  const readNum = (re: RegExp) => {
    const m = s.match(re);
    return m ? Number(m[1]) : undefined;
  };
  const readCoeff = (re: RegExp) => {
    const m = s.match(re);
    if (!m) return undefined;
    return m[1] ? Number(m[1]) : 1;
  };

  const mA =
    readNum(/A(?:的)?质量(?:为|是|=)?(\d+(?:\.\d+)?)kg/) ??
    readCoeff(/A(?:的)?质量(?:为|是|=)?(\d+(?:\.\d+)?)?[mM](?![a-zA-Z0-9])/);
  const mB =
    readNum(/B(?:的)?质量(?:为|是|=)?(\d+(?:\.\d+)?)kg/) ??
    readCoeff(/B(?:的)?质量(?:为|是|=)?(\d+(?:\.\d+)?)?[mM](?![a-zA-Z0-9])/);
  const mC =
    readNum(/(?:C|木板)(?:的)?质量(?:为|是|=)?(\d+(?:\.\d+)?)kg/) ??
    readCoeff(/(?:C|木板)(?:的)?质量(?:为|是|=)?(\d+(?:\.\d+)?)?[mM](?![a-zA-Z0-9])/);

  const vBase = 3; // Clean representative base velocity for symbolic v0
  const vANum = readNum(/A[^。，,]{0,10}(?:初速度|初速|速度)(?:为|是|=)?(\d+(?:\.\d+)?)m\/s/);
  const vBNum = readNum(/B[^。，,]{0,10}(?:初速度|初速|速度)(?:为|是|=)?(\d+(?:\.\d+)?)m\/s/);
  const vACoeff = readCoeff(/A[^。，,]{0,10}(?:初速度|初速|速度)(?:为|是|=)?(\d+(?:\.\d+)?)?v0?/);
  const vBCoeff = readCoeff(/B[^。，,]{0,10}(?:初速度|初速|速度)(?:为|是|=)?(\d+(?:\.\d+)?)?v0?/);

  const dirSign = /水平向左|向左(?:方向)?滑上/.test(s) ? -1 : 1;
  const velocityA = dirSign * (vANum ?? (vACoeff != null ? vACoeff * vBase : vBase));
  const velocityB = dirSign * (vBNum ?? (vBCoeff != null ? vBCoeff * vBase : 2 * vBase));

  const mu = readNum(/(?:动)?摩擦[因系]数(?:均为|为|是|=)?(?:μ=)?(\d+(?:\.\d+)?)/) ?? 0.25;
  const gravity = readNum(/g\s*(?:=|取|为)\s*(\d+(?:\.\d+)?)/) ?? 10;
  const baffle = /右端.{0,6}挡板|右挡板/.test(s)
    ? ('right' as const)
    : /左端.{0,6}挡板|左挡板/.test(s)
      ? ('left' as const)
      : undefined;

  const representative = vANum == null || vBNum == null;
  const parsed = twoBlocksPlankSchema.safeParse({
    kind: 'two_blocks_plank',
    massA: mA ?? 1,
    massB: mB ?? 2,
    boardMass: mC ?? 3,
    velocityA,
    velocityB,
    boardVelocity: 0,
    frictionA: mu,
    frictionB: mu,
    gravity,
    ...(baffle ? { baffle } : {}),
    representative,
  });
  if (!parsed.success) return null;
  return { model: parsed.data, symbols: [] };
}

/**
 * Last-resort momentum/collision fallback synthesizer.
 * Only invoked right before throwing 422 on genuine momentum/collision problems
 * when both the primary planner and the free-form author could not converge.
 * Never fabricates non-momentum problems or ignores explicit contradictions.
 */
export function recoverMomentumScene(
  sourceText: string,
  recognizedText: string,
): GeneratedScene | null {
  const s = problemStem(mathText(sourceText))
    .replace(/千克|公斤|[kK][gG]/g, 'kg')
    .replace(/(?<=\d)克/g, 'g')
    .replace(/厘米|厘m/g, 'cm');

  // Guard: only recover genuine momentum / collision / recoil / plank-sliding problems
  // with enough text to identify the physical process.
  if (s.trim().length < 18) return null;
  if (/电场|磁场|洛伦兹|安培力|感应电动势|电荷|电容器|热力学|理想气体|光学|折射/.test(s)) {
    return null;
  }
  const hasMomentumSignal =
    /碰撞|正碰|相碰|相撞|追碰|粘连|粘在一起|弹性|反冲|爆炸|动量守恒|动量定理|圆弧|单摆|平板车|长木板|滑块.{0,12}木板/.test(
      s,
    );
  if (!hasMomentumSignal) return null;

  const masses = [...s.matchAll(new RegExp(num + '\\s*(kg|g)(?![·⋅m])', 'g'))]
    .map((m) => Number(m[1]) / (m[2] === 'g' ? 1000 : 1))
    .filter((v) => v >= 0.01 && v <= 1000);
  const speeds = [...s.matchAll(new RegExp(num + '\\s*m/s(?!\\^?2)', 'g'))]
    .map((m) => Number(m[1]))
    .filter((v) => v > 0 && v <= 50);
  const gMatch = s.match(/g\s*(?:=|取|为)\s*(\d+(?:\.\d+)?)/);
  const gravity = gMatch ? Number(gMatch[1]) : 10;

  let candidate: Mechanism | null = null;
  let note = '按动量与碰撞模型以代表参数生成可交互仿真，可在左侧滑块微调质量、初速与恢复系数。';

  // 1. Two-body recoil / explosion / separation
  if (/爆炸|反冲|炮弹|礼花|炸药|炸开/.test(s)) {
    const mA = masses[0] ?? 1;
    const mB = masses[1] ?? 2;
    const parsed = mechanismSchema.safeParse({
      kind: 'separation',
      massA: mA,
      massB: mB,
      initialSpeed: speeds[0] ?? 0,
      release: { kind: 'impulse', value: Math.max(2, Math.min(12, mA * 3)) },
      spring: /弹簧/.test(s),
      representative: masses.length < 2,
    });
    if (parsed.success) {
      candidate = parsed.data;
      note = '已按反冲/爆炸分离模型生成仿真，可在左侧调节参数核对水平动量守恒。';
    }
  }

  // 2. Block sliding on free plank / cart
  if (!candidate && /木板|平板车|小车/.test(s) && /摩擦|粗糙/.test(s)) {
    const muMatch = s.match(/(?:动)?摩擦[因系]数(?:为|是|=)?(?:μ=)?(\d+(?:\.\d+)?)/);
    const mu = muMatch ? Number(muMatch[1]) : 0.2;
    const lenMatch = s.match(/(?:长|长度)(?:为|是|=)?(?:[Ll]=)?(\d+(?:\.\d+)?)(cm|m)(?!\/)/);
    const length = lenMatch ? Number(lenMatch[1]) / (lenMatch[2] === 'cm' ? 100 : 1) : 4;
    const parsed = mechanismSchema.safeParse({
      kind: 'free_plank',
      mass: masses[0] ?? 1,
      boardMass: masses[1] ?? 2,
      gravity,
      shape: 'block',
      velocity: speeds[0] ?? 4,
      boardVelocity: 0,
      friction: Math.min(1.5, Math.max(0.02, mu)),
      length: Math.min(40, Math.max(1.5, length)),
      representative: masses.length < 2 || !speeds.length,
    });
    if (parsed.success) {
      candidate = parsed.data;
      note = '已按光滑地面板块相对滑动模型生成仿真，可微调质量、初速与摩擦因数。';
    }
  }

  // 3. General 1D head-on collision (elastic / inelastic / wall rebound)
  if (!candidate && /碰撞|正碰|相碰|相撞|追碰|粘连|粘在一起|弹碰|动量守恒/.test(s)) {
    const mA = masses[0] ?? 2;
    const mB = masses[1] ?? 3;
    const vA = speeds[0] ?? 4;
    const opposite = /相向|迎面|相反方向/.test(s);
    const vB = speeds[1] != null ? (opposite ? -speeds[1] : Math.min(speeds[1], vA * 0.5)) : 0;
    const inelastic = /完全非弹性|粘连|黏连|粘在一起|共速|嵌/.test(s);
    const elastic = /弹性(?:碰撞|正碰|相碰)/.test(s) && !inelastic;
    const e = inelastic ? 0 : elastic ? 1 : null;
    const hasWall = /挡板|竖直墙|墙壁/.test(s);
    const parsed = mechanismSchema.safeParse({
      kind: 'line_impacts',
      shape: /滑块|木块|物块|小车/.test(s) ? 'block' : 'ball',
      objects: [
        { id: 'A', mass: mA, x: -2.2, v: vA },
        { id: 'B', mass: mB, x: 0.4, v: vB },
      ],
      impacts: hasWall
        ? [
            { a: 'A', b: 'B', e },
            { a: 'B', b: 'wall', e: 1 },
          ]
        : [{ a: 'A', b: 'B', e }],
      wallX: hasWall ? 4.2 : null,
      alternateElastic: false,
    });
    if (parsed.success) {
      candidate = parsed.data;
      note = '已按一维动量守恒碰撞模型生成仿真，可在左侧调节质量、初速与恢复系数。';
    }
  }

  if (!candidate) return null;
  const resolved = resolveSymbols(candidate, s);
  const checked = mechanismSchema.safeParse(resolved.model);
  if (!checked.success) return null;
  const spec = withSymbols(makeMechanismScene(checked.data), resolved.symbols);
  spec.preview = note;
  return {
    spec,
    source: 'template',
    verification: note,
    recognizedText: recognizedText || sourceText,
  };
}
