import 'server-only';
import { z } from 'zod';
import { modelJson } from '@/server/ai/model';
import { ApiError } from '@/server/http';
import { HINT_MODEL_TIMEOUT_MS } from '@/shared/api/timeouts';
import type { LearningDiagnosis, StudentProgress, Subject } from '@/shared/contracts';
import { rankedEvidence } from './recommendations';

const outputSchema = z.object({
  summary: z.string().trim().min(1).max(240),
  suggestions: z
    .array(
      z.object({
        knowledgeId: z.string().min(1),
        study: z.string().trim().min(1).max(240),
        practice: z.string().trim().min(1).max(240),
      }),
    )
    .min(1)
    .max(4),
});

const instructions = `你是高中数理学习助手。根据给出的已判作答统计，给学生一份简明的中文学习诊断。
优先关注正确率较低且样本足够的知识点。样本不足时只给补充练习建议，并明确当前证据有限。
准确率和题次数由页面展示，不重复数字，不编造薄弱原因、未提供的知识点、题号或链接，不评判学生能力。
给出可执行的复习与练习建议。仅返回 JSON 对象：
{"summary":"简短概述","suggestions":[{"knowledgeId":"输入中已有的知识点编号","study":"如何复习","practice":"怎样练习"}]}。
每个知识点最多出现一次，最多列出四个知识点。`;

export async function generateLearningDiagnosis(
  profile: StudentProgress,
  subject: Subject,
): Promise<LearningDiagnosis> {
  const focus = rankedEvidence(profile).slice(0, 8);
  if (!focus.length) {
    throw new ApiError('VALIDATION_ERROR', 400, '完成有判定结果的练习后，即可生成学习诊断。');
  }

  const output = await modelJson(
    instructions,
    JSON.stringify({
      subject: subject === 'PHYSICS' ? '高中物理' : '高中数学',
      minimumGradedCount: profile.minimumGradedCount,
      overall: profile.overall,
      knowledgePoints: focus,
    }),
    8000,
    {
      recoverLength: true,
      timeoutMs: HINT_MODEL_TIMEOUT_MS,
      lengthRetryInstruction: '重新生成完整的诊断 JSON。缩短概述和每条建议，最多保留两条建议。',
    },
  );
  const parsed = outputSchema.safeParse(output);
  const evidenceById = new Map(focus.map((point) => [point.id, point]));
  if (
    !parsed.success ||
    new Set(parsed.data.suggestions.map((entry) => entry.knowledgeId)).size !==
      parsed.data.suggestions.length ||
    parsed.data.suggestions.some((entry) => !evidenceById.has(entry.knowledgeId))
  ) {
    throw new ApiError('MODEL_OUTPUT', 502, '诊断结果不完整或引用了未知知识点，请重试。');
  }
  return {
    overall: profile.overall,
    minimumGradedCount: profile.minimumGradedCount,
    summary: parsed.data.summary,
    suggestions: parsed.data.suggestions.map(({ knowledgeId, study, practice }) => ({
      evidence: evidenceById.get(knowledgeId)!,
      study,
      practice,
    })),
  };
}
