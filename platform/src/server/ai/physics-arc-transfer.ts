import 'server-only';
import { mathText, resolveSymbols } from '@/features/physics/symbolic-plan';
import { arcTransferSchema } from '@/features/physics/transport-schema';
import { problemStem } from './physics-transport';

const scalar = String.raw`(?:\d+(?:\.\d+)?(?:kg|g)|(?:\d+(?:\.\d+)?\*?)?[mM][ABC0123]?(?:/\d+)?)`;
const massValue = (token: string) => {
  const measured = token.match(/^(\d+(?:\.\d+)?)(kg|g)$/);
  // In a mass expression '2m' means twice m, never two metres.
  return measured ? +measured[1] / (measured[2] === 'g' ? 1000 : 1) : token;
};

// A mass can precede the name or follow it. In "质量为4m，半径为R的圆弧体"
// the radius belongs to the same object. Keep each observation local to its noun.
function masses(s: string) {
  const values: Record<string, number | string> = {};
  const set = (role: string, token: string) => {
    values[role] ??= massValue(token);
  };
  const group = s.match(
    new RegExp(
      '质量分别(?:为|是)?(' + scalar + ')[、,和与](' + scalar + ')(?:[、,和与](' + scalar + '))?',
    ),
  );
  group?.slice(1).forEach((v, i) => {
    if (v) set('ABC'[i], v);
  });
  const names = '(?:小球|滑块|物块|球|小物块)?';
  const arc = '(?:圆弧体|弧形轨道|圆弧轨道|圆弧槽|弧面体|曲面体|圆弧滑块|圆弧面)';
  const desig = '(?:[mM][ABC0123]?=)?';
  const measure = '质量(?:为|是|=)?' + desig + '(' + scalar + ')';
  const re = new RegExp(measure, 'g');
  const guide = new RegExp(arc + '的?$');
  const object = /(?:小球|物块|滑块)的?$/;
  const nextObject = new RegExp(arc + '|小球|物块|滑块');
  for (const match of s.matchAll(re)) {
    const before = s.slice(Math.max(0, match.index - 15), match.index);
    const after = s
      .slice(match.index + match[0].length)
      .split(/质量|。/)[0]
      .slice(0, 38);
    const role =
      before.match(/([ABC])的?$/)?.[1] ?? after.match(new RegExp('^的?' + names + '([ABC])'))?.[1];
    const next = after.match(nextObject);
    if (role) set(role, match[1]);
    else if (guide.test(before)) set('C', match[1]);
    else if (object.test(before)) set('B', match[1]);
    else if (next) {
      const label = after[next.index! + next[0].length];
      set(guide.test(next[0]) ? 'C' : label === 'A' ? 'A' : 'B', match[1]);
    }
  }
  for (const name of ['A', 'B', 'C']) {
    const key = name === 'C' ? '(?:mC|M|m3)' : name === 'A' ? 'm[A1]' : 'm[B2]';
    const assigned = s.match(new RegExp('(?<![A-Za-z0-9])' + key + '(?:=|为)(' + scalar + ')'));
    if (assigned) values[name] = massValue(assigned[1]);
    const simple = s.match(
      new RegExp(
        '(?:小球|滑块|物块|圆弧体)' + name + '[的(,]*(?:质量)?(?:为|是|=)?(' + scalar + ')',
      ),
    );
    if (simple) set(name, simple[1]);
  }
  return values;
}

export function readArcTransfer(source: string, corrections = '') {
  const clean = (s: string) =>
    problemStem(mathText(s))
      .replace(/圆[孤狐]/g, '圆弧')
      .replace(/甲/g, 'A')
      .replace(/乙/g, 'B')
      .replace(/丙/g, 'C')
      .replace(/厘m/g, 'cm')
      .replace(/静正/g, '静止')
      .replace(/(?<=\d)克/g, 'g');
  const original = clean(source),
    edits = clean(corrections);
  const s = [edits, original].join('。');
  if (
    !/圆弧|弧形轨道|弧面体|曲面体/.test(s) ||
    !/圆弧体|弧面体|曲面体|圆弧槽|可动|可自由|能自由|自由滑动|相对静止|相对速度为零|圆弧滑块|静置在.{0,8}光滑水平面|静止在.{0,8}光滑水平面/.test(
      s,
    ) ||
    !/小球|滑块|物块/.test(s) ||
    /半圆|固定(?:的)?(?:光滑)?(?:四分之一)?圆弧|(?:圆弧(?:体|轨道|槽)|弧形轨道|曲面体)C?(?:是|被)?固定|传送带|绳|单摆|长木板|完全非弹性|粘连|黏连|动摩擦|粗糙/.test(
      s,
    )
  )
    return null;
  const hit = /碰撞|正碰|相碰|相撞|碰后/.test(s);
  const spring = /弹簧/.test(s);
  const top = s
    .split(/[。?？;]/)
    .some(
      (part) =>
        /最高[点处]|顶[点端]|弧顶|最上端/.test(part) &&
        /相对静止|相对速度为[零0]|速度相同|同速|共速|恰好|刚好|恰能/.test(part) &&
        !/能否|是否/.test(part),
    );
  const rightToLeft = /右端固定|弹簧左端放|向左(?:运动|冲上|滑上)|左侧.{0,8}圆弧体/.test(s);
  const assumptions: string[] = [];
  const mass = { ...masses(original), ...masses(edits) };
  const get = (value: number | string | undefined, name: string, example: number) => {
    if (value !== undefined) return value;
    assumptions.push(name + '取演示值');
    return example;
  };
  const readLength = (key: string) => {
    const v = s.match(new RegExp(key + '(?:为|是|=)?(?:[RrHh]=)?(\\d+(?:\\.\\d+)?)(cm|m)(?!/)'));
    return v ? Number(v[1]) / (v[2] === 'cm' ? 100 : 1) : undefined;
  };
  const radius = readLength('(?:半径|[Rr](?==))') ?? s.match(/半径(?:为|是)?([Rr])(?![=])/)?.[1];
  const gravity = s.match(/(?:重力加速度(?:大小)?(?:为)?g?|g)(?:为|取|=)(\d+(?:\.\d+)?)/)?.[1];
  const height =
    readLength('(?:上升高度|最大高度|上升的高度|升高|最大竖直高度)') ??
    s.match(/(?:最大高度|上升高度)(?:为|是)?([hH])/)?.[1];
  const speed =
    s.match(
      /(?:初速度|初速|(?<!加)速度|速率)(?:为|是|=)?(?:[vV][0A]?=)?(\d+(?:\.\d+)?)m\/s(?!\^?2)/,
    )?.[1] ?? s.match(/(?:初速度|初速|(?<!加)速度|速率)(?:为|是)?([vV]0?)(?![=])/)?.[1];
  const energy = s.match(/(?:弹性势能|储能)(?:为|是)?(?:E[pP]?=)?(\d+(?:\.\d+)?)J/)?.[1];
  if (!top && !height && !speed && !energy && !hit && !spring) return null;
  if (hit && !/弹性(?:正碰|碰撞|相碰|碰)|(?:碰撞|正碰).{0,6}弹性/.test(s))
    assumptions.push('碰撞按弹性正碰演示');
  const entry = top
    ? { kind: 'top' }
    : height !== undefined
      ? { kind: 'rise', height }
      : energy
        ? { kind: 'energy', energy: +energy }
        : { kind: 'speed', speed: get(speed && /^\d/.test(speed) ? +speed : speed, '初速', 4) };
  const input = resolveSymbols(
    {
      kind: 'arc_transfer',
      direction: rightToLeft ? 'left' : 'right',
      spring,
      entry,
      massA: hit ? get(mass.A, '入射物质量', 1) : null,
      massB: get(mass.B ?? (!hit ? mass.A : undefined), '上弧物质量', 1),
      arcMass: get(mass.C, '圆弧体质量', 2),
      radius: get(radius, '半径', 1),
      gravity: get(
        gravity ? +gravity : /重力加速度(?:为|是|大小)?g/.test(s) ? 'g' : undefined,
        '重力加速度',
        10,
      ),
      assumptions,
    },
    s,
  );
  const result = arcTransferSchema.safeParse(input.model);
  return result.success ? { model: result.data, symbols: input.symbols } : null;
}
