import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import './helpers/server-loader.mjs';
import { importContent, readContentRelease } from '../scripts/lib/content.mjs';
const { publicQuestion } = await import('../src/server/practice/catalog.ts');
const { evaluate, selection } = await import('../src/server/practice/rules.ts');
const { buildCatalogDirectory } =
  await import('../src/features/knowledge-map/physics-directory.ts');
const { questionsForNode, validateStructure, withPublishedQuestions } =
  await import('../src/features/knowledge-map/graph-model.ts');
const { mathTopicForUnits, mathTopics, SOLID_GEOMETRY } =
  await import('../src/shared/math-topics.ts');
const { mathTopicsForTags, uploadedTopicHref } =
  await import('../src/shared/api/knowledge-tags.ts');
const { graphChatInputSchema } = await import('../src/shared/graph-chat-contract.ts');

const release = readContentRelease({ includeMathTopics: true, includePhysics: true });
const mathQuestions = release.bank.filter(
  ({ question }) => (question.subject ?? 'MATH') === 'MATH',
);

test('图谱问答接受专题，上传题可按所选标签定位到不同数学专题', () => {
  const inquiry = {
    target: { kind: 'node', id: 'point:L1-01' },
    question: '如何判断等差数列？',
    history: [],
  };
  assert.deepEqual(graphChatInputSchema.parse(inquiry), inquiry);
  assert.equal(
    graphChatInputSchema.parse({ ...inquiry, mathTopic: 'sequences' }).mathTopic,
    'sequences',
  );
  const tags = [
    { id: 'L1-01', unitId: 'SL-01', title: '等差判定与基本量', reason: '相邻项之差固定' },
    { id: 'C203', unitId: 'CC-02', title: '双曲线渐近线', reason: '用双曲线描述点列' },
  ];
  assert.deepEqual(
    mathTopicsForTags(tags, ['L1-01']).map(({ id }) => id),
    ['sequences'],
  );
  assert.deepEqual(
    mathTopicsForTags(tags, ['L1-01', 'C203']).map(({ id }) => id),
    ['sequences', 'conic-sections'],
  );
  const link = new URL(
    uploadedTopicHref(['L1-01', 'C203'], 'draft-key', 'MATH', 'conic-sections'),
    'http://localhost',
  );
  assert.equal(link.pathname, '/knowledge-map');
  assert.equal(link.searchParams.get('mathTopic'), 'conic-sections');
  assert.deepEqual(link.searchParams.getAll('topic'), ['L1-01', 'C203']);
  assert.equal(link.searchParams.get('studyReturn'), 'draft-key');
});

test('六个数学专题的图谱、知识单元和正式题库使用同一组题目与知识编号', () => {
  assert.equal(mathQuestions.length, 485);
  assert.equal(mathTopicForUnits(['SG-01', 'SL-01']), undefined);
  for (const topic of mathTopics) {
    const units = release.units.filter((unit) => topic.unitIds.includes(unit.id));
    assert.equal(units.length, topic.unitIds.length);
    const records = mathQuestions.filter(({ question }) =>
      question.unitIds.some((id) => topic.unitIds.includes(id)),
    );
    assert.equal(records.length, topic.id === SOLID_GEOMETRY ? 85 : 80);
    for (const { question } of records) {
      assert.equal(mathTopicForUnits(question.unitIds)?.id, topic.id);
      assert.ok(question.unitIds.every((id) => topic.unitIds.includes(id)));
    }
    const graph = validateStructure(
      withPublishedQuestions(
        buildCatalogDirectory(units, topic.title, '/learn/'),
        records.map(({ question }) => publicQuestion(question)),
      ),
    );
    assert.equal(graph.nodes[0].label, topic.title);
    assert.equal(questionsForNode(graph, 'overview').length, records.length);
    assert.ok(
      graph.nodes
        .filter(({ kind }) => kind === 'unit')
        .every(({ detailHref }) => detailHref?.startsWith('/learn/')),
    );
    for (const question of graph.questions) {
      assert.ok(!('reference' in question) && !('grading' in question));
    }
  }
});

test('五个专题能正式导入并重复运行，自主练习保留自动评分和待复核语义', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  for (const name of ['001_initial.sql', '002_practice_v2.sql']) {
    await db.exec(await readFile(new URL('../db/migrations/' + name, import.meta.url), 'utf8'));
  }
  for (let run = 0; run < 2; run++) {
    assert.deepEqual(await importContent(db, release), { units: 98, questions: 995 });
  }
  const { rows } = await db.query(
    'SELECT count(*)::int AS total FROM question_version WHERE is_published',
  );
  assert.equal(rows[0].total, 995);

  const filtered = selection({ mode: 'FILTERED', knowledgePointId: 'SL-01' }, release.bank);
  assert.ok(filtered.versions.length > 0);
  assert.ok(filtered.versions.every(({ question }) => question.unitIds.includes('SL-01')));
  const explicit = selection(
    { mode: 'EXPLICIT', questionIds: ['CCQ-001', 'JTQ-001'] },
    release.bank,
  ).versions;
  assert.deepEqual(
    explicit.map(({ question }) => question.id),
    ['CCQ-001', 'JTQ-001'],
  );
  assert.equal(
    evaluate(explicit[0], {
      type: 'SINGLE_CHOICE',
      selectedOptionId: explicit[0].grading.correctOptionIds[0],
    }).status,
    'CORRECT',
  );
  assert.equal(
    evaluate(explicit[1], { type: 'COMPREHENSIVE', parts: [] }).status,
    'PENDING_REVIEW',
  );
});
