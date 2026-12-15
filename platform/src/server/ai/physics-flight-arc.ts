import 'server-only';
import { mathText, resolveSymbols } from '@/features/physics/symbolic-plan';
import { flightArcImpactSchema } from '@/features/physics/transport-schema';
import { problemStem } from './physics-transport';

// Identify the two diverging paths before asking for a serial list of stages.
// The mass and initial speed of A are usually questions, not missing inputs.
export function readFlightArcImpact(source: string, corrections = '') {
  const text = problemStem(mathText([corrections, source].join('。')))
    .replace(/\\?circ/g, '°')
    .replace(/厘米|厘m/g, 'cm')
    .replace(/毫米|毫m/g, 'mm')
    .replace(/(夹角|入射角|入弧角)(?:为)?[0O8](?==)/g, '$1θ')
    .replace(/千克|公斤|[kK][gG]/g, 'kg')
    .replace(/(?<=\d)克/g, 'g')
    .replace(/(?<=\d)[。](?=\d)/g, '.');
  if (
    !/平台|高台|水平台|桌面|台面/.test(text) ||
    !/碰撞|正碰|碰后|相碰|相撞/.test(text) ||
    !/地面|落地|水平位移|水平距离|射程/.test(text) ||
    !/飞出|平抛|抛出|离开(?:平台|高台|台面|桌面)/.test(text) ||
    !/圆弧|圆形轨道|圆轨道|竖直光滑圆/.test(text) ||
    !/切线|相切|切向/.test(text) ||
    !/最高点|顶点|过顶/.test(text) ||
    !/(?:恰好|刚好|恰能|恰可|刚能|正好|临界)[^，,。切]{0,22}(?:最高点|顶点|过顶)|(?:最高点|顶点)[^，,。]{0,12}(?:临界|压力为零|支持力为零)/.test(
      text,
    ) ||
    /非弹性|粘连|黏连|弹簧|皮带|传送带|粗糙圆弧|圆管|细绳|轻绳/.test(text)
  )
    return null;
  const assumptions: string[] = [];
  const number = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
  function read(prefix: string, unit: string) {
    const match = text.match(new RegExp('(?:' + prefix + ')(?:=|取|为|是|约为)?' + number + unit));
    if (!match) return;
    return (
      Number(match[1]) /
      (match[2] === 'cm' ? 100 : match[2] === 'mm' || match[2] === 'g' ? 1000 : 1)
    );
  }
  function value(
    n: number | undefined,
    symbol: string | undefined,
    name: string,
    fallback: number,
    low: number,
    high: number,
  ) {
    if (n !== undefined && n >= low && n <= high) return n;
    if (n === undefined && symbol) return symbol;
    assumptions.push(name + '取演示值');
    return fallback;
  }
  function length(key: string, desc: string, name: string, fallback: number, max = 80) {
    const n =
      read('(?<![a-zA-Z])' + key + '(?=[=为取是])', '(cm|mm|m)?') ??
      read('(?:' + desc + ')(?:为|是)?(?:' + key + '=?)?', '(cm|mm|m)');
    const symbol = text.match(
      new RegExp('(?:' + desc + ')(?:为|是)?((?:\\d+)?' + key + ')(?!=)'),
    )?.[1];
    return value(n, symbol, name, fallback, 0.01, max);
  }
  const angle =
    read('θ(?=[=为取是])|夹角(?:为|是)?(?:θ=?)?', '(?:\\^?°|度)?') ??
    read('(?<![\\d.])', '(?:\\^?°|度)(?![\\d])');
  const massB =
    read('m[2B乙]|[B乙](?:的)?质量(?:为|是)?(?:m[2B乙]?=?)?', '(kg|g)') ??
    read('m[2B乙](?==)', '') ??
    read('质量(?:为)?', '(kg|g)的?(?:小球|球)?[B乙]');
  const dir = /[B乙]从(?:平台|台面|桌面)?左|[A甲]从(?:平台|台面|桌面)?右|向左运动/.test(text)
    ? 'left'
    : 'right';
  if (!/弹性/.test(text)) assumptions.push('按弹性正碰');
  const input = resolveSymbols(
    {
      kind: 'flight_arc_impact',
      direction: dir,
      height: length('[hH]', '低|高度|高差|落差|平台高', '高度', 1),
      distance: length('[xXs]', '水平位移|水平距离|水平射程|平抛距离', '落点距离', 0.5),
      radius: length('[Rr]', '半径', '圆弧半径', 0.5, 20),
      angleDeg: value(
        angle,
        /夹角(?:为|是)?θ/.test(text) ? 'θ' : undefined,
        '入弧角',
        45,
        0.1,
        89.9,
      ),
      gravity: value(
        read('g|重力加速度(?:大小)?', ''),
        /重力加速度(?:为|大小)?g/.test(text) ? 'g' : undefined,
        '重力加速度',
        10,
        1,
        30,
      ),
      massB: value(
        massB,
        text.match(/[B乙]的?质量(?:为|是)?([mM][2B]?)(?!=)/)?.[1],
        'B 的质量',
        1,
        0.01,
        1000,
      ),
      assumptions,
    },
    text,
  );
  const parsed = flightArcImpactSchema.safeParse(input.model);
  return parsed.success ? { model: parsed.data, symbols: input.symbols } : null;
}
