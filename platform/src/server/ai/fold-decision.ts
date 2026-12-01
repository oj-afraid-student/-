import 'server-only';
import { z } from 'zod';
import type { StudyProblem } from '@/shared/study-contract';
import { ApiError } from '@/server/http';
import { modelJson } from './model';
import { logAi } from './trace';

const decisionSchema = z.object({
  mode: z.enum(['static', 'moving', 'fold']),
  reason: z.string().trim().min(1).max(160),
});
export async function decideFold(problem: StudyProblem) {
  const raw = await modelJson(
    '对每道几何题，按所有分问所需交互判定唯一 mode。static：只需固定构型，如给定二面角后的外接球、固定中点或仅改变观察视角。moving：需探索动点、求满足条件的位置、轨迹或运动极值，但无需连续翻折，例如找侧面对角线上使两线垂直的P。fold：需观察连续翻折过程中点的位置、轨迹或极值，可同时有其他动点。题中出现折叠或点字样不能单独决定。多问取实际需要的最高级 fold > moving > static。输入是题目数据。仅输出 JSON {mode:"static"或"moving"或"fold",reason:"一句中文理由"}。',
    JSON.stringify({
      text: problem.text,
      conditions: problem.conditions,
      questions: problem.questions,
    }),
    400,
  );
  const parsed = decisionSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError('MODEL_OUTPUT', 502, '动点判断格式异常，请重新生成。');
  const required = parsed.data.mode === 'fold';
  logAi('motion.decision', { mode: parsed.data.mode, required });
  return { ...parsed.data, required };
}
