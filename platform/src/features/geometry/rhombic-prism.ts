import type { StudyProblem } from '@/shared/study-contract';
import type { UniversalPlan } from './universal';

import { hasFact, matchingInput, mathText } from './problem-matching';

export function rhombicPrismMotion(problem: StudyProblem): UniversalPlan | null {
  const input = matchingInput(problem);
  const base = /直四棱柱|直棱柱/;
  const shape = /菱形ABCD|ABCD(?:是|为)(?:一个)?菱形/;
  const angle = /∠(?:DAB|BAD)(?:=|为)60(?:°|度)/;
  const path =
    /(?:点?P(?:是|为|在|位于)(?:棱|线段|边)?(?:BC1|C1B)上(?:的)?(?:一个)?动点|(?:BC1|C1B)上的动点P)/;
  if (
    !hasFact(input, base, /直(?:四)?棱柱ABCD-A1B1C1D1/) ||
    !hasFact(input, /菱形|ABCD(?:是|为)/, shape) ||
    !hasFact(input, /∠(?:DAB|BAD)/, angle) ||
    !hasFact(input, /P.*(?:动点|位于|在)|动点P/, path) ||
    !/DP∥平面AB1D1/.test(input.goals) ||
    !/使(?:得)?BC(?:⊥|垂直于?)DP/.test(input.goals)
  )
    return null;
  const supported = [base, shape, angle, path, /(?:BC1|C1B)上标注有点P/, /辅助线AB1、AD1、AC、BD1/];
  // This construction chooses arbitrary dimensions. An extra size or incidence
  // in either source must reach the planner, even if OCR omitted its condition row.
  if (
    [...input.conditions, ...input.stem].some(
      (c) =>
        /(?:[A-Z]1?[A-Z]1?|高|长|体积|面积)(?:为|是|=)\d/.test(c.replace(angle, '')) ||
        !supported.some((r) => r.test(c)),
    )
  )
    return null;
  return {
    title: problem.title,
    reason: '构造菱形底面的直棱柱，将 P 放在 BC₁ 上。移动 P，观察 BC 和 DP 的夹角何时为 90°。',
    limitations: ['原题未指定边长和高度，显示取底边长 2、高 3。'],
    parameters: [{ id: 't', label: 'BP / BC₁', unit: 'ratio', min: 0, max: 1, initial: 0.5 }],
    nodes: [],
    faces: [],
    skills: [
      {
        skill: 'right_rhombic_prism',
        id: 'prism',
        points: ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'],
        side: 2,
        height: 3,
        angleDegrees: 60,
      },
      {
        skill: 'edge_point',
        id: 'P',
        label: 'P',
        ends: ['B', 'C1'],
        t: { parameter: 't', scale: 1, offset: 0 },
      },
    ],
    segments: [
      ['B', 'C1'],
      ['D', 'P'],
      ['A', 'B1'],
      ['A', 'D1'],
      ['A', 'C'],
      ['B', 'D1'],
    ].map(([a, b], i) => ({ id: 'aux' + i, points: [a, b] })),
    metrics: [
      {
        id: 'targetAngle',
        label: 'BC 与 DP 的夹角（目标 90°）',
        type: 'line_angle',
        lines: [
          ['B', 'C'],
          ['D', 'P'],
        ],
      },
    ],
    checks: [{ type: 'line_plane_parallel', line: ['D', 'P'], plane: ['A', 'B1', 'D1'] }],
    coverage: problem.conditions.map((quote, index) => ({
      quote,
      index,
      status: 'represented',
      explanation: path.test(mathText(quote))
        ? 'P 在线段 BC₁ 上移动'
        : '由菱形底面及直棱柱构造表达',
    })),
  };
}
