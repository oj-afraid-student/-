import type { StudyProblem } from '@/shared/study-contract';
import type { UniversalPlan } from './universal';
import { distance, projectToPlane } from './geometry';
import type { Vec3 } from './scene';

import { hasFact, matchingInput, mathText } from './problem-matching';

const facts = [
  { name: 'frustum', subject: /四棱台/, match: /四棱台ABCD-A1B1C1D1/ },
  { name: 'base', subject: /ABCD(?:是|为)|菱形ABCD/, match: /ABCD(?:是|为)(?:一个)?菱形|菱形ABCD/ },
  { name: 'base_angle', subject: /∠ABC/, match: /∠ABC(?:=|为)60(?:°|度)/ },
  { name: 'lateral_edges', subject: /AA1=BB1=CC1=/, match: /AA1=BB1=CC1=1(?=$|[,。;、)])/ },
  {
    name: 'inclination',
    subject: /BB1(?:和|与).*正弦/,
    match:
      /BB1(?:和|与)(?:下?底面|平面)ABC(?:D)?(?:所成|所夹|形成|的)(?:的)?(?:夹)?角(?:的)?正弦(?:值)?(?:为|是|等于|=)√6\/3(?=$|[,。;、)])/,
  },
  {
    name: 'insphere',
    subject: /球O|内切球/,
    match: /球O(?:与|和)三棱台ABC-A1B1C1内切|三棱台ABC-A1B1C1的内切球(?:为|是)?(?:球)?O/,
  },
];

export function inscribedFrustum(
  problem: StudyProblem,
  onMissing?: (facts: string[]) => void,
): UniversalPlan | null {
  const conditions = problem.conditions.map(mathText);
  const input = matchingInput(problem);
  const missing = facts.filter(({ subject, match }) => !hasFact(input, subject, match));
  if (missing.length) {
    if ([...input.stem, ...conditions].some((row) => row.includes('四棱台')))
      onMissing?.(missing.map((fact) => fact.name));
    return null;
  }
  // h=√(2/3). The horizontal side-edge offset gives a-b=1.
  // Incircle of the axial section gives a+b=3 (a,b are triangular base sides).
  const h = Math.sqrt(2 / 3),
    q = 1 / Math.sqrt(3),
    radius = h / 2;
  const bottom: Record<string, Vec3> = {
    A: [-1, -q, 0],
    B: [0, 2 * q, 0],
    C: [1, -q, 0],
    D: [0, -4 * q, 0],
  };
  const p: Record<string, Vec3> = { ...bottom, O: [0, 0, radius] };
  for (const [id, [x, y]] of Object.entries(bottom)) p[id + '1'] = [x / 2, y / 2, h];
  const planes = [
    ['A', 'B', 'C'],
    ['A1', 'B1', 'C1'],
    ['A', 'B', 'B1'],
    ['B', 'C', 'C1'],
    ['A', 'C', 'C1'],
  ];
  for (const [a, b, c] of planes)
    if (Math.abs(distance(p.O, projectToPlane(p.O, p[a], p[b], p[c])) - radius) > 1e-9)
      throw new Error('球面与三棱台的切面不一致');
  const ring = ['A', 'B', 'C', 'D'];
  const edges = ring.flatMap((a, i) => {
    const b = ring[(i + 1) % 4];
    return [
      [a, b],
      [a + '1', b + '1'],
      [a, a + '1'],
    ];
  });
  return {
    title: problem.title,
    reason: '按上底较小绘制，ABC 与 A₁B₁C₁ 为相似正三角形，球与这两个底面及三个侧面相切。',
    limitations: [],
    parameters: [],
    nodes: Object.entries(p).map(([id, position]) => ({
      id,
      label: id.replace('1', '₁'),
      type: 'fixed',
      position,
    })),
    segments: [...edges, ['A', 'C'], ['A1', 'C1'], ['B', 'D'], ['B1', 'D1']].map(([a, b], i) => ({
      id: 'e' + i,
      points: [a, b],
    })),
    faces: [
      ring,
      ring.map((id) => id + '1'),
      ...ring.map((a, i) => {
        const b = ring[(i + 1) % 4];
        return [a, b, b + '1', a + '1'];
      }),
      ['A', 'C', 'C1', 'A1'],
    ].map((vertices, i) => ({ id: 'f' + i, vertices, color: '#87bed9' })),
    solids: [{ type: 'sphere', id: 'ball', center: 'O', radius, color: '#d9b87e' }],
    metrics: [
      { id: 'radius', type: 'height', label: '内切球半径', point: 'O', plane: ['A', 'B', 'C'] },
    ],
    checks: [
      { type: 'angle', points: ['A', 'B', 'C'], degrees: 60 },
      ...['A', 'B', 'C'].map((a) => ({
        type: 'distance' as const,
        points: [a, a + '1'] as [string, string],
        value: 1,
      })),
      { type: 'line_plane_perpendicular', line: ['A', 'C'], plane: ['B1', 'D1', 'D'] },
    ],
    coverage: problem.conditions.map((quote, index) => ({
      index,
      quote,
      status: facts.some(({ match }) => match.test(conditions[index]))
        ? 'represented'
        : 'unresolved',
      explanation: '依据棱台坐标及五个相切面核对。',
    })),
  };
}
