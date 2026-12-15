import 'server-only';
import { mathText, resolveSymbols } from '@/features/physics/symbolic-plan';
import { pendulumSchema } from '@/features/physics/transport-schema';
import { problemStem } from './physics-transport';

const decimal = String.raw`(?:\d+(?:\.\d+)?/\d+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)`;
const parseNum = (raw: string) => {
  const frac = raw.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  return frac ? Number(frac[1]) / Number(frac[2]) : Number(raw);
};
const bob = '(?:小球|摆球|金属球|钢球|摆锤)';
const block = '(?:小?[物木滑]块|方块)';
const cart = '(?:小车|平板小?车|木板|滑板车)';

// Object-local measurements survive OCR losing a subscript. Only use a
// conventional letter as a fallback, and never collapse M, m₀ and m.
export function readPendulum(source: string, corrections = '') {
  const edits = mathText(corrections);
  const text = problemStem([edits, mathText(source)].join('。'))
    .replace(/m[oO](?==)/g, 'm0')
    .replace(/(?:千[克尅]|[kK][gG])/g, 'kg');
  if (
    !/单摆|摆球|摆锤|(?:绳|细线|轻线|丝线)/.test(text) ||
    !/单摆|摆球|摆锤|悬挂|悬于|最低点|摆至|摆到|摆动|悬点|等高/.test(text) ||
    !new RegExp(bob + '|单摆').test(text) ||
    /水平(?:光滑)?杆|可动悬点|滑轮|双摆|两个单摆|两根.{0,5}(?:绳|线)|(?:绳|线).{0,8}(?:剪断|烧断)|挡板.{0,10}木板|木板.{0,10}挡板/.test(
      text,
    )
  )
    return null;
  const assumptions: string[] = [];
  function read(pattern: string, from = text) {
    const m = new RegExp(pattern).exec(from);
    if (!m) return;
    return parseNum(m[1]) / (m[2] === 'cm' ? 100 : m[2] === 'mm' || m[2] === 'g' ? 1000 : 1);
  }
  const assign = (key: string, units: string, from = text) =>
    read(
      '(?<![a-zA-Z0-9])(?:' +
        key +
        ')(?:=|为|取|是|约为)(' +
        decimal +
        ')' +
        (units ? '(' + units + ')?' : ''),
      from,
    );
  function value(
    n: number | undefined,
    symbol: string | undefined,
    name: string,
    fallback: number,
    min = 0.01,
    max = 1000,
  ) {
    if (n !== undefined && n >= min && n <= max) return n;
    if (n === undefined && symbol) return symbol;
    assumptions.push(name + '取演示值');
    return fallback;
  }
  function mass(who: string, key: string, name: string, fallback: number) {
    const named =
      who + '[A-Z]?(?:的)?质量(?:为|是|=)?(?:[mM][0-9A-Za-z]?=)?(' + decimal + ')(kg|g)';
    const relative = text.match(
      new RegExp(
        '(?<![a-zA-Z0-9])(?:' +
          key +
          ')(?:=|为|取|是)((?:\\d+(?:\\.\\d+)?)?[mM]\\d*)(?![a-zA-Z0-9/])',
      ),
    )?.[1];
    if (relative && !assign(key, 'kg|g', edits)) return relative;
    const measured =
      read(named, edits) ??
      read('质量(?:为|是|=)?(?:[mM][0-9A-Za-z]?=)?(' + decimal + ')(kg|g)的?' + who, edits) ??
      read('(' + decimal + ')(kg|g)的?' + who, edits) ??
      read(named) ??
      read('质量(?:为|是|=)?(?:[mM][0-9A-Za-z]?=)?(' + decimal + ')(kg|g)的?' + who) ??
      read('(' + decimal + ')(kg|g)的?' + who) ??
      assign(key, 'kg|g', edits) ??
      assign(key, 'kg|g');
    const symbol =
      text.match(
        new RegExp('质量(?:为|是)?((?:\\d+(?:\\.\\d+)?)?[mM][0-9A-Za-z]?)的?' + who),
      )?.[1] ??
      text.match(new RegExp(who + '[A-Z]?的?质量(?:为|是)?((?:\\d+)?[mM][0-9A-Za-z]?)(?!=)'))?.[1];
    return value(measured, symbol, name + '质量', fallback);
  }
  function length(key: string, description: string, name: string, fallback: number, max: number) {
    const measured =
      assign(key, 'cm|mm|m') ??
      read(
        '(?:' + description + ')(?:度)?(?:为|是|取|=)?(?:[sSlLR]=)?(' + decimal + ')(cm|mm|m)',
      ) ??
      (name === '绳长'
        ? read(
            '长(?:度)?(?:为|是)?(?:[Ll]=)?(' +
              decimal +
              ')(cm|mm|m)的?(?:不可伸长的?)?(?:轻质?|细)?(?:绳|线)',
          )
        : undefined);
    const symbol = text.match(
      new RegExp('(?:' + description + ')(?:度)?(?:为|是)?((?:\\d+)?(?:' + key + '))(?!=)'),
    )?.[1];
    const beforeNoun =
      name === '绳长'
        ? text.match(
            /长(?:度)?(?:为|是)?((?:\d+)?[Llℓ])的?(?:不可伸长的?)?(?:轻质?|细)?(?:绳|线)/,
          )?.[1]
        : undefined;
    return value(measured, symbol ?? beforeNoun, name, fallback, 0.01, max);
  }
  const collision = /碰撞|碰后|正碰|相碰|相撞|撞击|撞上|嵌入/.test(text);
  const hitsCart =
    collision &&
    new RegExp(
      '(?:与|撞击|撞上|撞到)(?:质量(?:为|是)?[^，,。]{0,14}的?)?' +
        cart +
        '[^，,。]{0,12}(?:发生)?(?:弹性)?(?:碰撞|正碰|相碰|相撞)?',
    ).test(text) &&
    !/与(?:质量(?:为|是)?[^，,。]{0,10}的?)?(?:小?[物木滑]块|方块)[^，,。]{0,10}(?:发生)?(?:弹性)?(?:碰撞|正碰|相碰|相撞)/.test(
      text,
    );
  const hasHit = collision && (new RegExp(block).test(text) || hitsCart);
  const hasCart = hasHit && new RegExp(cart).test(text);
  const hasArc = /圆弧|弧形|弧轨|四分之一圆|1\/4圆/.test(text);
  const angle =
    /等高|同一高度|绳(?:子)?(?:处于|呈|与地面)?水平|拉至水平|拉到水平|水平拉直|水平位置/.test(text)
      ? 90
      : (read(
          '(?:夹角|摆角|偏角|竖直方向|竖直线|θ)(?:为|成|=|呈)?(?:θ=)?(' +
            decimal +
            ')(?:°|度|\\^?circ)',
        ) ?? read('(' + decimal + ')(?:°|度|\\^?circ)'));
  const gravity = assign('g', 'm/s') ?? read('重力加速度(?:取|为|是)?(' + decimal + ')');
  const smooth = /光滑(?:的)?水平(?:段|轨道)|水平(?:段|轨道)(?:是|为)?光滑/.test(text);
  const groundFriction = read(
    '(?:木板|小车|平板车)与地面(?:间)?的?(?:动)?摩擦[系因]数(?:是|为|取|=)?(' + decimal + ')',
  );
  const blockCartFriction = read(
    '(?:(?:木板|小车)与物块|物块与(?:木板|小车))(?:水?平?轨?道?)?(?:间)?的?(?:动)?摩擦[系因]数(?:是|为|取|=)?(' +
      decimal +
      ')',
  );
  const friction =
    blockCartFriction ??
    assign('μ|u|µ', '') ??
    read('(?:动)?摩擦[系因]数(?:是|为|取|=)?(' + decimal + ')');
  const elastic =
    /弹性(?:正碰|碰撞)|弹性相碰|弹性正面碰撞/.test(text) && !/非弹性|不完全弹性/.test(text);
  const restitution = assign('e', '') ?? (elastic ? 1 : undefined);
  // A joined pair cannot continue as a free block plus a separate pendulum.
  // Show the first swing only when the stated constraint changes at impact.
  const joined = /完全非弹性|[粘黏](?:连|在一起)|嵌入/.test(text);
  const removeBob =
    /(?:撤[去走下掉除]|移[去走除]|拿[走掉开]|取[走下]|去掉|移开)(?:了)?(?:该)?(?:小球|球|摆球)|(?:小球|摆球)(?:被)?(?:撤去|拿走|移走)/.test(
      text,
    );
  const stopAtBottom = (!hasHit || joined) && collision;
  if (stopAtBottom) assumptions.push('仅演示碰撞前的摆动');
  if (hasHit && !joined && !removeBob) assumptions.push('仅计算首次碰撞，随后独立运动');
  if (hasHit && !hasCart && /弹簧|粗糙|斜面|圆弧|摩擦/.test(text))
    assumptions.push('碰后仅示意物块初速度');
  const left =
    /最右端|圆弧(?:轨道)?\(?位于左|左侧(?:是|为|有|的)(?:光滑)?(?:四分之一)?圆弧|从右向左|向左摆/.test(
      text,
    );
  const input = resolveSymbols(
    {
      kind: 'string_pendulum',
      stopAtBottom,
      direction: left ? 'left' : 'right',
      gravity: value(
        gravity,
        /重力加速度(?:取|为|是)?g(?![=取])/.test(text) ? 'g' : undefined,
        '重力加速度',
        10,
        1,
        30,
      ),
      angleDeg: value(
        angle,
        /(?:夹角|摆角|偏角)(?:为|是)?θ/.test(text) ? 'θ' : undefined,
        '释放角',
        90,
        0.01,
        90,
      ),
      length: length('L|l|ℓ', '(?:绳|线|摆)(?:的)?长', '绳长', 1, 15),
      bobMass: mass(bob, 'm', '小球', 0.5),
      hit:
        hasHit && !joined
          ? {
              ...(hitsCart ? { target: 'cart' as const } : {}),
              blockMass: mass(block, 'm0|m1|mB' + (hasCart ? '' : '|M'), '物块', 1),
              restitution: value(restitution, undefined, '恢复系数', 1, 0, 1),
              removeBob,
              cart: hasCart
                ? {
                    cartMass: mass(cart, 'M', '小车', 3),
                    distance: length(
                      's|S|d',
                      '(?:水平段|水平轨道|车面)(?:的)?长|有长度|长(?=' +
                        decimal +
                        '(?:cm|m)的?(?:粗糙|光滑)?水平)',
                      '水平段长度',
                      2,
                      60,
                    ),
                    radius: hasArc ? length('R|r', '半径', '圆弧半径', 0.25, 20) : 0,
                    friction: value(
                      friction ?? (smooth ? 0 : undefined),
                      /摩擦[因系]数(?:为|是)?μ/.test(text) ? 'μ' : undefined,
                      '摩擦因数',
                      0.1,
                      0,
                      2,
                    ),
                    ...(groundFriction !== undefined ? { groundFriction } : {}),
                  }
                : null,
            }
          : null,
      assumptions,
    },
    text,
  );
  const parsed = pendulumSchema.safeParse(input.model);
  if (!parsed.success) return null;
  return { model: parsed.data, symbols: input.symbols };
}
