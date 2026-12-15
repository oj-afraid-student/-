import type { StudyProblem } from '@/shared/study-contract';

/** Photo and typed problems have no catalog topic. Require a spatial cue before offering the lab. */
export function isSpatialStudyProblem(problem: StudyProblem) {
  const text = [problem.title, problem.text, ...problem.conditions, ...problem.questions].join(' ');
  return /立体几何|空间(?:直角坐标系|向量|四边形)|二面角|异面直线|线面(?:角|垂直|平行)|面面(?:角|垂直|平行)|正方体|长方体|四面体|几何体|圆柱|圆锥(?!曲线)|圆台|棱(?:柱|锥|台)|(?:平面|四边形).{0,24}沿.{0,16}(?:翻折|折起)|(?:底面|侧面).{0,18}(?:垂直|平行|夹角)/u.test(
    text,
  );
}
