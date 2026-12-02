import type { StudyProblem } from '@/shared/study-contract';
import type { UniversalPlan } from './universal';
import { factRows, hasFact, matchingInput, type MatchingInput } from './problem-matching';

export const foldProblems: Record<string, StudyProblem> = {
  adm: {
    title: 'ADM 绕 DM 翻转',
    text: '矩形 ABCD 中，AB=2BC=6，M、N 分别为线段 AB、CD 的中点，将 △ADM 沿 DM 翻转，直到与 △NDM 首次重合，求线段 AC 的中点的运动轨迹长度。',
    conditions: ['AB=6，BC=3', 'M、N 分别为 AB、CD 的中点', 'ADM 沿 DM 翻转，与 NDM 首次重合'],
    questions: ['求 AC 的中点的运动轨迹长度'],
    uncertainties: [],
  },
  trajectory: {
    title: '矩形翻折与中点轨迹',
    text: '矩形ABCD，AB=4，BC=2，E、F分别是AB、CD的中点。沿DE把三角形ADE翻折为PDE，P从A运动到F，G为CP中点，求G的轨迹长度。',
    conditions: [
      '矩形ABCD，AB=4，BC=2',
      'E为AB中点，F为CD中点',
      '三角形ADE沿DE翻折，A对应P',
      'P从A运动到F',
      'G为CP中点',
    ],
    questions: ['观察G的轨迹并求轨迹长度'],
    uncertainties: [],
  },
  ratio: {
    title: '矩形动点折叠与距离',
    text: '矩形ABCD，AB=2，AD=3。E在AB上，F在DC上，BE=2DF。四边形AEFD沿EF折叠，A、D对应A′、D′，求C到直线A′D′的距离最大值。',
    conditions: [
      '矩形ABCD，AB=2，AD=3',
      'E在AB上，F在DC上',
      'BE=2DF',
      '四边形AEFD沿EF翻折',
      'A、D对应A′、D′',
    ],
    questions: ['探索C到直线A′D′的距离'],
    uncertainties: [],
  },
};
const edges = (pairs: string[][]) =>
  pairs.map((points, i) => ({ id: 'e' + i, points: points as [string, string] }));
export function verifiedFold(
  kind: 'trajectory' | 'ratio' | 'adm',
  problem: StudyProblem = foldProblems[kind],
): UniversalPlan {
  const common = {
    title: problem.title,
    reason:
      '已核对的折叠技能组合；几何关系由确定性构造保持，不由模型猜测坐标。绿色面保持不动，橙色面随折叠运动；原矩形轮廓仅作折前位置参考。',
    limitations: [] as string[],
    nodes: [],
    coverage: problem.conditions.map((quote, index) => ({
      index,
      quote,
      status: 'represented' as const,
      explanation: '与本题已核对的矩形、动点和刚体翻折构造对应',
    })),
  };
  if (kind !== 'ratio') {
    const adm = kind === 'adm';
    const hinge = adm ? 'M' : 'E';
    const end = adm ? 'N' : 'F';
    const moving = adm ? 'Ap' : 'P';
    const center = adm ? 'E' : 'G';
    const side = adm ? 3 : 2;
    return {
      ...common,
      trace: { point: center, parameter: 'theta' },
      parameters: [
        {
          id: 'theta',
          label: adm ? 'ADM 绕 DM 的翻折角' : 'P 从 A 到 F 的翻折角',
          min: 0,
          max: Math.PI,
          initial: adm ? 0 : Math.PI / 3,
          unit: 'rad',
        },
      ],
      skills: [
        {
          skill: 'rectangle',
          id: 'rect',
          points: ['A', 'B', 'C', 'D'],
          width: 2 * side,
          height: side,
          wireframe: true,
        },
        { skill: 'midpoint', id: hinge, label: hinge, ends: ['A', 'B'] },
        { skill: 'midpoint', id: end, label: end, ends: ['D', 'C'] },
        {
          skill: 'rotate_group',
          id: 'fold',
          axis: ['D', hinge],
          angle: { parameter: 'theta', scale: -1, offset: 0 },
          outputs: [{ source: 'A', id: moving, label: adm ? 'A′' : moving }],
        },
        { skill: 'midpoint', id: center, label: center, ends: ['C', moving] },
      ],
      segments: edges([
        ['D', hinge],
        [moving, 'D'],
        [moving, hinge],
        ['C', moving],
      ]),
      faces: [
        { id: 'base', vertices: [hinge, 'B', 'C', 'D'], color: '#72a69a' },
        { id: 'panel', vertices: [moving, hinge, 'D'], color: '#d99b4e' },
      ],
      metrics: [
        {
          id: 'pd',
          label: adm ? 'A′D' : 'PD（保持不变）',
          type: 'distance',
          points: [moving, 'D'],
        },
        {
          id: 'pe',
          label: adm ? 'A′M' : 'PE（保持不变）',
          type: 'distance',
          points: [moving, hinge],
        },
      ],
      checks: [
        { type: 'distance', points: [moving, 'D'], value: side },
        { type: 'distance', points: [moving, hinge], value: side },
        { type: 'length_multiple', first: ['C', center], second: [center, moving], value: 1 },
      ],
    };
  }
  return {
    ...common,
    boundaryCollapse: true,
    parameters: [
      { id: 'be', label: 'BE 长度（DF 自动取一半）', min: 0, max: 2, initial: 1, unit: 'length' },
      {
        id: 'theta',
        label: '绕 EF 的翻折角',
        min: 0,
        max: Math.PI,
        initial: Math.PI / 3,
        unit: 'rad',
      },
    ],
    skills: [
      {
        skill: 'rectangle',
        id: 'rect',
        points: ['A', 'B', 'C', 'D'],
        width: 2,
        height: 3,
        wireframe: true,
      },
      {
        skill: 'edge_point',
        id: 'E',
        label: 'E',
        ends: ['B', 'A'],
        t: { parameter: 'be', scale: 0.5, offset: 0 },
      },
      {
        skill: 'ratio_point',
        id: 'F',
        label: 'F',
        ends: ['D', 'C'],
        reference: ['B', 'E'],
        ratio: 0.5,
      },
      {
        skill: 'rotate_group',
        id: 'fold',
        axis: ['E', 'F'],
        angle: { parameter: 'theta', scale: 1, offset: 0 },
        outputs: [
          { source: 'A', id: 'Ap', label: 'A′' },
          { source: 'D', id: 'Dp', label: 'D′' },
        ],
      },
    ],
    segments: edges([
      ['E', 'F'],
      ['Ap', 'E'],
      ['F', 'Dp'],
      ['Dp', 'Ap'],
      ['B', 'E'],
      ['D', 'F'],
    ]),
    faces: [
      { id: 'base', vertices: ['E', 'B', 'C', 'F'], color: '#72a69a' },
      { id: 'panel', vertices: ['Ap', 'E', 'F', 'Dp'], color: '#d99b4e' },
    ],
    metrics: [
      {
        id: 'target',
        label: 'C 到直线 A′D′ 的距离',
        type: 'point_line',
        point: 'C',
        line: ['Ap', 'Dp'],
      },
      { id: 'beLength', label: 'BE', type: 'distance', points: ['B', 'E'] },
      { id: 'dfLength', label: 'DF', type: 'distance', points: ['D', 'F'] },
    ],
    checks: [
      { type: 'length_multiple', first: ['B', 'E'], second: ['D', 'F'], value: 2 },
      { type: 'distance', points: ['Ap', 'Dp'], value: 3 },
    ],
  };
}
function sideEquals(input: MatchingInput, edge: string, value: number) {
  const name = '(?:' + edge + '|' + [...edge].reverse().join('') + ')';
  const subject = new RegExp('(?<![A-Z0-9])' + name + '(?:=|长为|为)');
  return hasFact(input, subject, new RegExp(subject.source + value + '(?![0-9./A-Z])'));
}

function atEdges(input: MatchingInput, first: string, second: string, midpoint: boolean) {
  const separator = '[、,和与及]';
  const both = first + separator + '?' + second + '分别';
  const relation = midpoint ? '的?中点' : '(?:上(?:的动点)?|的动点)';
  const edge = '(?:线段|边)?';
  const pairRule = new RegExp(
    both + '(?:为|是|在|位于)' + edge + '(?:AB|BA)' + separator + edge + '(?:CD|DC)' + relation,
  );
  const pairSubject = new RegExp(both + '.*(?:中点|动点|上)');
  for (const [point, ends] of [
    [first, '(?:AB|BA)'],
    [second, '(?:CD|DC)'],
  ]) {
    const prefix = point + '(?:点)?(?:为|是|在|位于)' + edge;
    const subject = new RegExp(prefix + '[A-D]{2}');
    const value = new RegExp(prefix + ends + relation);
    // A "分别" list can spell the second point immediately before the verb.
    const singles = (rows: string[]) => rows.filter((c) => !pairSubject.test(c) && subject.test(c));
    const edits = [
      ...singles(input.conditions),
      ...input.conditions.filter((c) => pairSubject.test(c)),
    ];
    const rows = edits.length
      ? edits
      : [...singles(input.stem), ...input.stem.filter((c) => pairSubject.test(c))];
    if (!rows.length || rows.some((c) => !(pairSubject.test(c) ? pairRule : value).test(c)))
      return false;
  }
  return true;
}

export function matchVerifiedFold(problem: StudyProblem): 'trajectory' | 'ratio' | 'adm' | null {
  const input = matchingInput(problem);
  if (!hasFact(input, /矩形|长方形/, /(?:矩形|长方形)ABCD|ABCD(?:是|为)(?:矩形|长方形)/))
    return null;
  const folds = /(?:沿|绕)(?:直线|线段|折痕)?[A-Z]{2}.*(?:折叠|翻折|翻转)/;
  const axis = (edge: string) =>
    hasFact(
      input,
      folds,
      new RegExp(
        '(?:沿|绕)(?:直线|线段|折痕)?(?:' +
          edge +
          '|' +
          [...edge].reverse().join('') +
          ').*(?:折叠|翻折|翻转)',
      ),
    );
  const given = [...input.conditions, ...input.stem].join(';');
  const chained = /AB=2BC=6(?![\d./A-Z])/;
  const abRows = factRows(input, /(?<![A-Z0-9])AB=/);
  const sixByThree =
    (sideEquals(input, 'AB', 6) || (abRows.length && abRows.every((c) => chained.test(c)))) &&
    (factRows(input, /(?<![A-Z0-9])BC=/).length ? sideEquals(input, 'BC', 3) : chained.test(given));
  if (
    sixByThree &&
    atEdges(input, 'M', 'N', true) &&
    axis('DM') &&
    /ADM/.test(given) &&
    /NDM(?:首次|第一次)?重合/.test(given) &&
    /AC的?中点/.test(input.goals)
  )
    return 'adm';
  if (
    sideEquals(input, 'AB', 4) &&
    sideEquals(input, 'BC', 2) &&
    atEdges(input, 'E', 'F', true) &&
    axis('DE') &&
    /ADE/.test(given) &&
    hasFact(input, /P(?:从|由)A/, /P(?:从|由)A(?:运动|移动)?(?:到|至)F/) &&
    hasFact(
      input,
      /G(?:为|是)|中点(?:为|是)?G/,
      /G(?:为|是)(?:线段)?(?:CP|PC)的?中点|(?:CP|PC)的?中点(?:为|是)?G/,
    ) &&
    /轨迹/.test(input.goals)
  )
    return 'trajectory';
  if (
    sideEquals(input, 'AB', 2) &&
    sideEquals(input, 'AD', 3) &&
    atEdges(input, 'E', 'F', false) &&
    hasFact(input, /BE=/, /BE=2DF(?![A-Z0-9])/) &&
    axis('EF') &&
    /AEFD/.test(given) &&
    /C到(?:直线)?A'D'的?距离/.test(input.goals)
  )
    return 'ratio';
  return null;
}
