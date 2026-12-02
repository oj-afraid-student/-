import './helpers/server-loader.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { generateUniversal } = await import('../src/server/ai/universal-generator.ts');
const { standardSolid } = await import('../src/features/geometry/standard-solid.ts');
const { matchingInput, plannerMatchingHints } =
  await import('../src/features/geometry/problem-matching.ts');
const { evaluateUniversal } = await import('../src/features/geometry/universal.ts');
const { rhombicPrismMotion } = await import('../src/features/geometry/rhombic-prism.ts');
const { rhombusSphere } = await import('../src/features/geometry/rhombus-sphere.ts');
const { foldProblems, matchVerifiedFold } =
  await import('../src/features/geometry/verified-folds.ts');
const problem = (text, conditions = [], questions = ['求表面积']) => ({
  text,
  conditions,
  questions,
  title: '立体几何',
  uncertainties: [],
});
for (const [statement, kind, dimensions] of [
  ['直圆柱，直径为6，高为4', 'cylinder', { radius: 3, height: 4 }],
  [String.raw`已知直圆锥的底面半径 $r=\frac{3}{2}$，高为4`, 'cone', { radius: 1.5, height: 4 }],
  ['半径为２的球', 'sphere', { radius: 2 }],
  ['半球的直径是8厘米', 'hemisphere', { radius: 4 }],
  ['正方体棱长为3', 'box', { width: 3, height: 3, depth: 3 }],
  ['长方体长为3，宽为4，高为5', 'box', { width: 3, depth: 4, height: 5 }],
  ['正三棱柱底边长为3，高为5', 'prism', {}],
  ['正四棱柱底边长为4，高为5', 'prism', {}],
  ['正三棱锥底边长为3，高为5', 'pyramid', {}],
  ['正四棱锥底边长为4，高为5', 'pyramid', {}],
]) {
  test(
    'generates and validates ' + statement + ' without a model coordinate proposal',
    async () => {
      const { plan } = await generateUniversal(problem(statement), undefined, {
        motionMode: 'static',
        foldRequired: false,
        model: () => assert.fail('unexpected planner fallback'),
      });
      const skill = plan.skills[0];
      assert.equal(skill.skill, kind);
      for (const [key, value] of Object.entries(dimensions)) assert.equal(skill[key], value);
      const evaluation = evaluateUniversal(plan, {});
      assert.ok(evaluation.scene.solids?.length || evaluation.scene.faces.length);
      assert.ok(evaluation.residual < 1e-9);
    },
  );
}
test('a single body never absorbs a compound, unknown size, mixed units, oblique shape or a new named construction', () => {
  for (const text of [
    '半径为2的圆柱内有球，高为4',
    '圆柱半径为2，求高为4时的体积',
    '斜圆锥半径为3，高为4',
    '球半径为3，直径为8',
    '圆柱半径为2cm，高为4米',
    '圆柱半径为2，高为4，截面与轴成60°',
    '正四棱锥侧棱长为4，高为3',
    '圆柱半径为3，半径为4，高为5',
    '长方体长为3，宽为4',
    '圆锥台底面半径为2，高为4',
  ])
    assert.equal(standardSolid(problem(text)), null, text);
  assert.equal(standardSolid(problem('球半径为3', [], ['求内接正方体的边长'])), null);
  assert.equal(standardSolid(problem('球半径为3', ['半径为5'])).skills[0].radius, 5);
  assert.deepEqual(plannerMatchingHints(problem('圆柱内放置两个球，求球体积')).candidateSkills, [
    'cylinder',
    'sphere',
  ]);
});
test('folds preserve direction, point membership and edited sizes', () => {
  for (const [kind, p] of Object.entries(foldProblems)) {
    assert.equal(
      matchVerifiedFold({
        ...p,
        text: p.text.replaceAll('=', '＝').replaceAll('′', '^{\\prime}'),
        conditions: [],
      }),
      kind,
    );
    assert.equal(matchVerifiedFold({ ...p, conditions: [...p.conditions, '沿AC翻折'] }), null);
    assert.equal(matchVerifiedFold({ ...p, conditions: [...p.conditions, 'AB=12'] }), null);
  }
  const p = foldProblems.trajectory;
  assert.equal(matchVerifiedFold({ ...p, conditions: ['E在BC上', ...p.conditions] }), null);
  assert.equal(matchVerifiedFold({ ...p, text: '求证：' + p.text, conditions: [] }), null);
});
test('prism matches with split goals and respects edits to angle, size and moving edge', () => {
  const p = problem(
    String.raw`在直四棱柱 $ABCD-A_1B_1C_1D_1$ 中，四边形 ABCD 是菱形，$\angle DAB=60^\circ$，点 P 为 $BC_1$ 上的动点。`,
    [],
    [String.raw`证明 $DP\parallel$ 平面 $AB_1D_1$`, String.raw`确定 P 的位置，使 $BC\perp DP$`],
  );
  assert.ok(rhombicPrismMotion(p), JSON.stringify(matchingInput(p)));
  for (const extra of ['P为AC₁上的动点', '∠DAB=120°', '底边长为4'])
    assert.equal(rhombicPrismMotion({ ...p, conditions: [extra] }), null);
});
test('folded rhombus sphere reads equivalent notation but rejects a different final angle', () => {
  const p = problem(
    String.raw`菱形ABCD的边长为6，$\angle DAB=60^{\circ}$，将 $\triangle BCD$ 绕对角线 DB 折叠，使点 C 到点 P，二面角 A－DB－P 为120度。`,
    [],
    ['求外接球的表面积'],
  );
  assert.ok(rhombusSphere(p));
  assert.equal(rhombusSphere({ ...p, conditions: ['二面角A-BD-P为90°'] }), null);
});

test('AI skill aliases preserve the original geometry and reject ambiguous types or missing dimensions', async () => {
  const { readModelPlan } = await import('../src/server/ai/scene-protocol.ts');
  const { validateUniversal } = await import('../src/features/geometry/universal.ts');
  const p = problem('长方体长为3，宽为4，高为5');
  const plan = standardSolid(p);
  const [box] = plan.skills;
  for (const alias of ['rectangularPrism', 'Cuboid', '长方体']) {
    const parsed = readModelPlan({ ...plan, skills: [{ ...box, skill: alias }] });
    assert.deepEqual(parsed.skills[0], box);
    assert.ok(validateUniversal(parsed, p).samples);
  }
  for (const wrong of [
    { ...box, skill: 'frustum' },
    { ...box, skill: '正方体' },
    { ...box, skill: 'Cuboid', height: undefined },
  ]) {
    assert.throws(() => validateUniversal(readModelPlan({ ...plan, skills: [wrong] }), p));
  }
});
