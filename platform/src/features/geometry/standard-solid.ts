import type { StudyProblem } from '@/shared/study-contract';
import { matchingInput } from './problem-matching';
import type { UniversalPlan } from './universal';
import type { GeometrySkill } from './skill-library';

const names = {
  cylinder: /(?:直)?圆柱(?:体)?/g,
  cone: /(?:直)?圆锥(?:体)?/g,
  hemisphere: /半球(?:体)?/g,
  sphere: /球(?:体)?/g,
  cube: /正方体|立方体/g,
  box: /长方体|矩形六面体/g,
  triangularPrism: /正三棱柱/g,
  squarePrism: /正四棱柱/g,
  triangularPyramid: /正三棱锥/g,
  squarePyramid: /正四棱锥/g,
};
type Shape = keyof typeof names;
const dimensions =
  /(?:底面|底)?(半径|直径|边长|棱长|长|宽|高)(?:度)?(?:为|是|等于|=)?(√?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)(厘米|毫米|分米|米|cm|mm|dm|m)?/g;
function magnitude(raw: string) {
  const [num, denominator] = raw.split('/');
  return (
    (num.startsWith('√') ? Math.sqrt(Number(num.slice(1))) : Number(num)) /
    (denominator === undefined ? 1 : Number(denominator))
  );
}
const units: Record<string, string> = { 厘米: 'cm', 毫米: 'mm', 分米: 'dm', 米: 'm' };

function readRows(rows: string[], shape: Shape) {
  const values = new Map<string, number>();
  const usedUnits = new Set<string>();
  for (const row of rows) {
    // Reject any unconsumed relation or named point: a composite or oblique
    // exercise needs the full planner, even when all primary dimensions are present.
    const rest = row
      .replace(names[shape], '')
      .replace(
        /长、?宽(?:、|和|与)?高分别(?:为|是)(\d+(?:\.\d+)?)、(\d+(?:\.\d+)?)、(\d+(?:\.\d+)?)/g,
        '长$1宽$2高$3',
      )
      .replace(
        /(半径|直径)(?:与|和|、)高分别(?:为|是)(\d+(?:\.\d+)?)、(\d+(?:\.\d+)?)/g,
        '$1$2高$3',
      )
      .replace(/半径[rR]=/g, '半径=')
      .replace(/直径[dD]=/g, '直径=')
      .replace(/高[hH]=/g, '高=')
      .replace(dimensions, (_, key: string, raw: string, unit?: string) => {
        if (unit) usedUnits.add(units[unit] ?? unit);
        const n = magnitude(raw);
        values.set(key, values.has(key) && values.get(key) !== n ? NaN : n);
        return '';
      })
      .replace(/^(?:如图所示|如图|已知|有|一个|一|在|设|某)+/, '')
      .replace(/(?:的|且|和|及|与|其|底面|分别|为|中|:|、|\.)/g, '');
    if (rest) return null;
  }
  return { values, usedUnits };
}

// Only consume a complete, standalone, dimensioned solid. Assembly relations,
// named points and arbitrary bases continue to the compositional planner.
export function standardSolid(problem: StudyProblem): UniversalPlan | null {
  const { stem, conditions, goals } = matchingInput(problem);
  const all = [...conditions, ...stem].join(';');
  const shapes = (Object.keys(names) as Shape[]).filter(
    (shape) =>
      all.match(names[shape]) &&
      !(shape === 'sphere' && !all.replace(names.hemisphere, '').match(names.sphere)),
  );
  if (shapes.length !== 1) return null;
  const shape = shapes[0];
  // Additional constructions or named objects in the question must be drawn too.
  const goalText = goals.replace(names[shape], '');
  if (
    /[A-Z]|截|切|折|轨迹|动点|证明|球|锥|柱|棱台|投影|夹角|内接|外接|正方体|长方体|立方体|矩形|三角形|正方形|平面|[棱椎]|(?:为|是|=)\d/.test(
      goalText,
    )
  )
    return null;
  const base = readRows(stem, shape),
    edited = readRows(conditions, shape);
  if (!base || !edited || new Set([...base.usedUnits, ...edited.usedUnits]).size > 1) return null;
  const values = new Map([...base.values, ...edited.values]);
  if ([...values.values()].some((n) => !Number.isFinite(n) || n < 0.001 || n > 10000)) return null;
  const only = (...keys: string[]) => [...values.keys()].every((k) => keys.includes(k));
  const skills: GeometrySkill[] = [];
  const nodes: UniversalPlan['nodes'] = [];
  const checks: UniversalPlan['checks'] = [];
  const segments: UniversalPlan['segments'] = [];
  const metrics: UniversalPlan['metrics'] = [];
  const top = values.get('高');
  const length = (id: string, label: string, a: string, b: string, value: number) => {
    const points: [string, string] = [a, b];
    checks.push({ type: 'distance', points, value });
    metrics.push({ id, label, type: 'distance', points });
  };
  if (shape === 'sphere' || shape === 'hemisphere' || shape === 'cone' || shape === 'cylinder') {
    const diameter = values.get('直径'),
      radius = values.get('半径') ?? (diameter !== undefined ? diameter / 2 : 0);
    const axial = shape === 'cone' || shape === 'cylinder';
    if (
      !only('半径', '直径', ...(axial ? ['高'] : [])) ||
      radius < 0.001 ||
      (diameter !== undefined && diameter !== 2 * radius)
    )
      return null;
    const params = { id: 'body', points: ['O', 'R', 'T'] as [string, string, string], radius };
    if (axial) {
      if (top === undefined) return null;
      skills.push({ skill: shape, ...params, height: top });
      length('axial', '高', 'O', 'T', top);
      if (shape === 'cone') {
        segments.push({ id: 'generatrix', points: ['R', 'T'] });
        if (Math.hypot(top, radius) > 10000) return null;
        length('slant', '母线', 'R', 'T', Math.hypot(top, radius));
      }
    } else skills.push({ skill: shape, ...params });
    length('radial', '半径', 'O', 'R', radius);
  } else if (shape === 'cube' || shape === 'box') {
    const cube = shape === 'cube';
    if (!(cube ? only('棱长', '边长') : only('长', '宽', '高'))) return null;
    const side = values.get('棱长') ?? values.get('边长');
    if (values.has('棱长') && values.has('边长') && values.get('边长') !== side) return null;
    const width = cube ? side : values.get('长'),
      depth = cube ? side : values.get('宽'),
      height = cube ? side : top;
    if (!width || !depth || !height) return null;
    skills.push({
      skill: 'box',
      id: 'body',
      points: ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'],
      width,
      depth,
      height,
    });
    length('width', '长', 'A', 'B', width);
    length('depth', '宽', 'A', 'D', depth);
    length('height', '高', 'A', 'A1', height);
  } else {
    const side = values.get('边长');
    if (!only('边长', '高') || !side || !top) return null;
    const count = shape.startsWith('triangular') ? 3 : 4;
    const baseIds = ['A', 'B', 'C', 'D'].slice(0, count);
    const radius = side / (2 * Math.sin(Math.PI / count));
    for (const [i, id] of baseIds.entries()) {
      const angle = (2 * Math.PI * i) / count;
      nodes.push({
        type: 'fixed',
        id,
        label: id,
        position: [radius * Math.cos(angle), radius * Math.sin(angle), 0],
      });
    }
    if (shape.endsWith('Prism'))
      skills.push({
        skill: 'prism',
        id: 'body',
        base: baseIds,
        top: baseIds.map((id) => id + '1'),
        vector: [0, 0, top],
      });
    else {
      nodes.push({ type: 'fixed', id: 'S', label: 'S', position: [0, 0, top] });
      skills.push({ skill: 'pyramid', id: 'body', base: baseIds, apex: 'S' });
    }
    length('side', '底边长', 'A', 'B', side);
  }
  return {
    title: problem.title,
    reason: '按题设尺寸构造标准几何体。',
    parameters: [],
    limitations: [],
    skills,
    nodes,
    segments,
    metrics,
    checks,
    faces: [],
    coverage: problem.conditions.map((quote, index) => ({
      quote,
      index,
      status: 'represented',
      explanation: '按题设的形状与尺寸构造',
    })),
  };
}
