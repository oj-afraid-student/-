import 'server-only';
import { mathText, resolveSymbols } from '@/features/physics/symbolic-plan';
import { mechanismSchema } from '@/features/physics/mechanism-schema';
import { problemStem } from './physics-transport';

export const SYMBOL_PROTOCOL =
  '先判断是否为全符号或部分符号的推导题。题号、小问编号、比例系数、角度和给出的 g 不代表其他物理量都有数值。转录保留所有原始字母和小问，不要把演示值写进题干。' +
  '对题目明确给出的独立符号，即使以下协议说字段必须是数值，也请优先在对应物理量字段使用字符串，如 mass:"m",boardMass:"2m",velocity:"-v0",radius:"R",length:"R/2",gravity:"g",friction:"μ"。程序将选择 SI 演示值，同一字母处处联动，符合 representative 的模型填 true。质量、长度、速度的比例用同一基符号及系数。已有数值必须照抄并换算为 SI。确需其他表达式时选一组能实现题设过程的正代表值并注明。待求量、取决于末态的量、看不清的图上读数不得任意赋值，保留 null 或交给求解器。不能仅因没有数值而返回 incomplete。不把几何标记当成物体。';
export const ARC_PLANK_PROTOCOL =
  'arc_plank_spring：光滑水平面上自由移动的木板，左侧光滑四分之一圆弧，P 从 A 上方沿切线自由落下，Q 初始静止在切点 B。BC 光滑，CD 粗糙，P 与 Q 完全非弹性碰撞后压缩 D 右侧的板载弹簧，第二次到 C 时相对木板静止。字段 boardMass,massP,massQ,radius,drop(释放点到A的高度),bc,cd,gravity,stop:"second_C",stiffness(未给为null),friction(未给为null，由程序根据末态反推)。';
export function isArcPlank(text: string) {
  const s = mathText(text);
  return (
    /木板|长板/.test(s) &&
    /圆弧|弧形/.test(s) &&
    /弹簧/.test(s) &&
    /粘|黏|完全非弹性/.test(s) &&
    /粗糙|摩擦/.test(s) &&
    /BC|CD|切点B|切于B|第二次.{0,8}C/.test(s) &&
    !/不(?:粘|黏)|弹性正碰|固定木板|木板固定不动/.test(s)
  );
}

export function hasSymbolicData(text: string) {
  const s = problemStem(mathText(text));
  return (
    /质量(?:均|分别)?(?:为|是|取|=)?(?:\d+(?:\.\d+)?)?[mM](?:[0-9ABPQ])?(?![a-zA-Z/])/.test(s) ||
    /(?:半径|长度?|高度|距离|位移)(?:均|分别)?(?:为|是|取|=)?(?:\d+(?:\.\d+)?)?[HRrLlhdsx]\d*(?![a-zA-Z/])/.test(
      s,
    ) ||
    /(?:以|初?速度|速率|弹性势能|摩擦因数|倾角)(?:为|是|=)?\d*[vVuUμEθα][0-9ABp]*(?![a-zA-Z/])|(?:BC|CD)=(?:CD=)?R/.test(
      s,
    )
  );
}
const get = (s: string, re: RegExp) => s.match(re)?.[1];
function readArc(s: string) {
  if (
    !/四分之一|1\/4|90°/.test(s) ||
    !/光滑.{0,6}圆弧|圆弧.{0,4}光滑/.test(s) ||
    !/光滑的?(?:水平面|地面)|(?:地面|水平面)光滑/.test(s) ||
    !/木板.{0,10}静止/.test(s) ||
    !/Q.{0,5}静止.{0,4}B|B点.{0,8}静止.{0,12}Q/.test(s) ||
    !/BC段?光滑/.test(s) ||
    !/CD段?(?:均匀)?粗糙/.test(s) ||
    !/(?:第二次|第2次|再次|返回).{0,8}C.{0,16}(?:相对.{0,5}静止|共速)/.test(s) ||
    !/右端.{0,6}弹簧/.test(s) ||
    !/自由端.{0,12}D/.test(s) ||
    !/静止下落|自由下落|由静止释放/.test(s) ||
    /不(?:粘|黏)|不再|D(?:点)?右.{0,5}粗糙|外力作用|固定木板/.test(s)
  )
    return null;
  const radius = get(s, /半径(?:为|是|=)?([Rr])/);
  const equal = get(s, /(?:BC=CD|CD=BC)=(\d*\.?\d*[Rr])(?![a-zA-Z0-9/])/);
  const bc = equal ?? get(s, /BC=(\d*\.?\d*[Rr])(?![a-zA-Z0-9/])/);
  const cd = equal ?? get(s, /CD=(\d*\.?\d*[Rr])(?![a-zA-Z0-9/])/);
  const drop = get(s, /A点?(?:正)?上方(\d*\.?\d*[RrhH])(?![a-zA-Z0-9/])/);
  const same = get(s, /质量均为(\d*[mM])/);
  const massOf = (name: string) =>
    get(
      s,
      new RegExp(
        '质量(?:均)?(?:为|是|=)?(\\d*\\.?\\d*[mM]\\d*)的?(?:小?物块|滑块|小?木块)?' + name,
      ),
    ) ??
    get(s, new RegExp(name + '的?质量(?:为|是|=)?(\\d*\\.?\\d*[mM]\\d*)')) ??
    same;
  const boardMass = massOf('(?:长)?木板'),
    massP = massOf('P'),
    massQ = massOf('Q');
  if (!radius || !bc || !cd || !drop || !boardMass || !massP || !massQ) return null;
  const friction = get(s, /(?:μ|摩擦因数)(?:为|=)(\d+(?:\.\d+)?)(?![\d/])/);
  const stiffness = get(s, /(?:k|劲度系数)(?:为|=)(\d+(?:\.\d+)?)N\/m/);
  if ((!stiffness && /劲度系数|k=/.test(s)) || (!friction && /μ=|摩擦因数(?:为|=)/.test(s)))
    return null;
  return {
    kind: 'arc_plank_spring',
    boardMass,
    massP,
    massQ,
    radius,
    drop,
    bc,
    cd,
    gravity: gravity(s),
    stop: 'second_C',
    friction: friction ? Number(friction) : null,
    stiffness: stiffness ? Number(stiffness) : null,
  };
}
function gravity(s: string) {
  const g = get(s, /(?:重力加速度(?:为|取)?g?|(?<![a-zA-Z])g)(?:取|为|=)?(\d+(?:\.\d+)?)(?![\d/])/);
  return g ? +g : /重力加速度(?:为|取)?g|(?<![a-zA-Z])g[.,。]/.test(s) ? 'g' : 10;
}

// Unambiguous single-process cases work offline. More complicated motion
// is left to the full planner and the same binder.
function simple(s: string) {
  if (
    !hasSymbolicData(s) ||
    /弹簧|圆弧|传送带|斜面|外力|挡板|小车|反弹|第三|多次|相向|冲量|变速|[0-9](?:kg|cm|m\/s(?![2^]))/.test(
      s,
    )
  )
    return null;
  const shape = /球/.test(s) ? 'ball' : 'block';
  const masses = [...s.matchAll(/质量(?:为|是|=)?(\d*\.?\d*[mM]\d*)(?![a-zA-Z/])/g)].map(
    (m) => m[1],
  );
  const v = get(s, /(?:以(?:初?速度|速率)?|初速度|速度大小)(?:为|是|=)?(\d*\.?\d*[vVuU]\d*)/);
  if (!v || !masses.length) return null;
  if (/平抛|水平(?:向[左右])?抛出/.test(s) && !/碰撞|木板|正碰|阻力不|受到阻力|抛出后再/.test(s)) {
    const h = get(s, /(?:高度?|离地|距地面)(?:为|是|=)?(\d*\.?\d*[hH]\d*)/);
    if (h && masses.length === 1 && /落地|到达地面|水平射程/.test(s))
      return {
        kind: 'straight_flight',
        mass: masses[0],
        gravity: gravity(s),
        speed: v,
        angleDeg: 0,
        direction: /向左/.test(s) ? 'left' : 'right',
        segments: [],
        shape,
        landingDrop: h,
      };
  }
  if (!/光滑的?水平|地面光滑|水平面光滑/.test(s) || !/静止/.test(s)) return null;
  if (/木板/.test(s) && !/碰撞|正碰|相碰|撞击/.test(s)) {
    if (
      !/足够长|很长/.test(s) ||
      !/滑上|滑入/.test(s) ||
      !/静止的.{0,16}木板|木板.{0,5}静止/.test(s)
    )
      return null;
    const block = get(s, /质量(?:为)?(\d*\.?\d*[mM]\d*)的?小?(?:滑块|木块|物块)/);
    const board = get(s, /质量(?:为)?(\d*\.?\d*[mM]\d*)的?(?:足够长的?)?长?木板/);
    if (
      !block ||
      !board ||
      !/摩擦(?:因数|系数)(?:为|是|=)?μ/.test(s) ||
      /恰好|共速时间为|不计摩擦/.test(s)
    )
      return null;
    return {
      kind: 'free_plank',
      mass: block,
      boardMass: board,
      gravity: gravity(s),
      shape,
      velocity: /向左|右端/.test(s) ? '-' + v : v,
      boardVelocity: 0,
      friction: 'μ',
    };
  }
  if (/木板|向左|摩擦|碰后.{0,12}(?:为|静止)|碰撞后.{0,12}(?:为|静止)|恢复系数/.test(s))
    return null;
  const elastic = /(?<!非)弹性(?:正碰|碰撞)/.test(s);
  const stick = /完全非弹性|碰后(?:粘|黏)/.test(s);
  if (elastic === stick || !/A.{0,32}静止.{0,16}B/.test(s)) return null;
  const pair = s.match(/质量分别为(\d*[mM]\d*)[、和,与](\d*[mM]\d*)/);
  const [a, b] = pair ? pair.slice(1) : masses;
  if (!a || !b || masses.length > 2) return null;
  return {
    kind: 'line_impacts',
    shape,
    objects: [
      { id: 'A', mass: a, x: 0, v },
      { id: 'B', mass: b, x: 2, v: 0 },
    ],
    impacts: [{ a: 'A', b: 'B', e: elastic ? 1 : 0 }],
  };
}

export function readSymbolic(text: string) {
  const s = problemStem(mathText(text)).replace(/静正/g, '静止');
  const raw = isArcPlank(s) ? readArc(s) : simple(s);
  if (!raw) return null;
  const { model, symbols } = resolveSymbols(raw, s);
  const parsed = mechanismSchema.safeParse(model);
  return parsed.success ? { model: parsed.data, symbols } : null;
}
