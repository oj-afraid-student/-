import './helpers/server-loader.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { generateLearningDiagnosis } = await import('../src/server/progress/diagnosis.ts');

test('学习诊断仅发送已判统计，报告的样本依据来自画像且排除模型虚构的知识点', async (t) => {
  const config = {
    ZHIXU_AI_BASE_URL: 'https://diagnosis.test/v1',
    ZHIXU_AI_API_KEY: 'test-only',
    ZHIXU_AI_MODEL: 'test-model',
  };
  for (const [key, value] of Object.entries(config)) {
    const before = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (before === undefined) delete process.env[key];
      else process.env[key] = before;
    });
  }
  const profile = {
    submissionCount: 1,
    minimumGradedCount: 3,
    overall: { accuracy: 0.5, gradedCount: 2, correctCount: 1, attemptCount: 3 },
    points: [
      {
        id: 'G1-01',
        title: '空间位置关系',
        accuracy: 0.5,
        gradedCount: 2,
        correctCount: 1,
        latestSubmissionId: 'private-submission-id',
      },
      { id: 'G1-02', title: '线面关系', accuracy: null, gradedCount: 0, correctCount: 0 },
    ],
  };
  let suggestedId = 'G1-01';
  const model = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://diagnosis.test/v1/chat/completions');
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, 'test-model');
    const input = JSON.parse(payload.messages[1].content);
    assert.equal(input.knowledgePoints.length, 1);
    assert.equal(input.knowledgePoints[0].accuracy, 0.5);
    assert.equal(input.knowledgePoints[0].insufficientEvidence, true);
    assert.doesNotMatch(payload.messages[1].content, /private-submission-id/);
    return Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              summary: '建议用基础题补充练习样本。',
              suggestions: [
                { knowledgeId: suggestedId, study: '回顾概念。', practice: '练习辨认位置关系。' },
              ],
            }),
          },
        },
      ],
    });
  });
  await assert.rejects(generateLearningDiagnosis({ ...profile, points: [] }, 'MATH'), {
    status: 400,
  });
  assert.equal(model.mock.callCount(), 0);
  const report = await generateLearningDiagnosis(profile, 'MATH');
  assert.deepEqual(report.overall, profile.overall);
  assert.equal(report.suggestions[0].evidence.gradedCount, 2);
  assert.equal(report.suggestions[0].evidence.insufficientEvidence, true);
  suggestedId = 'UNKNOWN';
  await assert.rejects(generateLearningDiagnosis(profile, 'MATH'), { code: 'MODEL_OUTPUT' });
});
