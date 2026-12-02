import './helpers/server-loader.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { generateUniversal } = await import('../src/server/ai/universal-generator.ts');
const { inscribedFrustum } = await import('../src/features/geometry/inscribed-frustum.ts');
const { validateUniversal } = await import('../src/features/geometry/universal.ts');
const { readModelPlan } = await import('../src/server/ai/scene-protocol.ts');

const givens = [
  '在四棱台 ABCD－A₁B₁C₁D₁ 中',
  '底面 ABCD 是菱形',
  String.raw`$\angle ABC = 60^{\circ}$`,
  'AA_{1}=BB_{1}=CC_{1}=1',
  String.raw`侧棱 BB_1 与平面 ABC 所成的角的正弦值为 $\dfrac{\sqrt{6}}{3}$`,
  '若球 O 与三棱台 ABC-A₁B₁C₁ 内切',
];
const problem = {
  title: '四棱台与内切球',
  text: givens.join('，') + '。(1) 求证 AC 垂直于平面 B₁D₁DB。',
  conditions: givens.slice(0, 3),
  questions: ['证明线面垂直'],
  uncertainties: [],
};
test('static frustum uses verified geometry for OCR math even with a partial conditions list', async () => {
  const result = await generateUniversal(problem, undefined, {
    motionMode: 'static',
    foldRequired: false,
    model: () => assert.fail('unexpected model fallback'),
  });
  assert.equal(result.plan.solids[0].type, 'sphere');
  assert.ok(Math.abs(result.plan.solids[0].radius - Math.sqrt(6) / 6) < 1e-12);
  assert.ok(result.plan.checks.some((c) => c.type === 'line_plane_perpendicular'));
  assert.ok(result.plan.coverage.every((row) => row.status === 'represented'));
});

test('a changed length or an angle mentioned only as a question cannot activate the recipe', () => {
  assert.equal(
    inscribedFrustum({ ...problem, conditions: [...givens.slice(0, 3), 'AA1=BB1=CC1=2'] }),
    null,
  );
  assert.equal(
    inscribedFrustum({
      ...problem,
      text: givens.slice(0, 4).join('，') + '。(1) ' + givens.slice(4).join('，'),
    }),
    null,
  );
});

test('wire aliases still require a valid normal and true line-plane perpendicularity', () => {
  const plan = inscribedFrustum(problem);
  const candidate = (line) =>
    readModelPlan({
      ...plan,
      trace: null,
      checks: [{ type: 'perp_face', line, plane: ['B1', 'D1', 'D'] }],
    });
  assert.doesNotThrow(() => validateUniversal(candidate(['A', 'C']), problem));
  assert.throws(() => validateUniversal(candidate(['B', 'C']), problem), /约束不满足/);
  assert.throws(() => validateUniversal(candidate(['B', 'B']), problem), /退化/);
});

test('a maximum-length study title survives generation and scene rendering', async () => {
  const { problemSchema, MAX_PROBLEM_TITLE_LENGTH } =
    await import('../src/shared/study-contract.ts');
  const { evaluateUniversal } = await import('../src/features/geometry/universal.ts');
  const title = '题'.repeat(MAX_PROBLEM_TITLE_LENGTH);
  const input = problemSchema.parse({ ...problem, title });
  const { plan } = await generateUniversal(input, undefined, {
    motionMode: 'static',
    foldRequired: false,
    model: () => assert.fail('expected the verified frustum construction'),
  });
  assert.equal(plan.title, title);
  const { scene } = evaluateUniversal(plan, {});
  assert.equal(scene.title, title);
  assert.equal(scene.solids[0].type, 'sphere');
  assert.throws(() => validateUniversal({ ...plan, title: title + '题' }, input));
});
