import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readMathTopics } from './math-topic-content.mjs';

const root = new URL('../../', import.meta.url);

export function readContentRelease({ includePhysics = false, includeMathTopics = false } = {}) {
  const release = JSON.parse(readFileSync(new URL('db/content-release.json', root), 'utf8'));
  function readReviewedFile(path) {
    const data = readFileSync(new URL(path, root));
    const hash = createHash('sha256').update(data).digest('hex');
    if (hash !== release.files[path]) {
      throw new Error('内容与发布清单不符，请复核文件 ' + path);
    }
    return data;
  }

  const { units, bank: expansion } = JSON.parse(
    readReviewedFile('fixtures/server/geometry-release.json'),
  );
  const bank = [
    ...JSON.parse(readReviewedFile('fixtures/server/question-bank.json')),
    ...expansion.filter((record) => record.publicationStatus === 'PUBLISHED'),
  ];
  const heldQuestionVersions = expansion
    .filter((record) => record.publicationStatus !== 'PUBLISHED')
    .map(({ question: { id, version } }) => ({ id, version }));
  const available = new Set(bank.map((record) => record.question.id));
  for (const unit of units) unit.questionIds = unit.questionIds.filter((id) => available.has(id));
  const figures = new Set(
    [
      ...units.flatMap((unit) => unit.figures),
      ...bank.flatMap(({ question }) => question.figures),
    ].map(({ src }) => src),
  );
  for (const src of figures) {
    if (!/^\/geometry\/[a-z0-9][a-z0-9._-]*\.[a-z0-9]+$/i.test(src)) {
      throw new Error('配图地址无效：' + src);
    }
    readReviewedFile('public' + src);
  }
  if (includePhysics) {
    const physics = JSON.parse(readReviewedFile('fixtures/server/physics-release.json'));
    const topics = JSON.parse(readReviewedFile('fixtures/server/physics-topic-units.json'));
    const exams = JSON.parse(readReviewedFile('fixtures/server/physics-exam-release.json'));
    const examImages = new Set();
    for (const { question, publicationStatus } of exams) {
      if (publicationStatus !== 'PUBLISHED' || question.subject !== 'PHYSICS')
        throw new Error('物理真题发布状态或学科错误：' + question.id);
      for (const [, src] of JSON.stringify(question).matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
        if (!/^\/physics-content\/exams\/PHY-[A-Z]{3}-\d{3}-\d+\.webp$/.test(src))
          throw new Error('物理真题配图地址无效：' + src);
        examImages.add(src);
      }
    }
    for (const src of examImages) readReviewedFile('public' + src);
    for (const asset of Object.keys(release.files)) {
      if (/^public\/physics-content\/image\d+\.png$/.test(asset)) readReviewedFile(asset);
    }
    units.push(...physics.units, ...topics);
    bank.push(...physics.bank, ...exams);
  }
  if (includeMathTopics) {
    const math = readMathTopics(readReviewedFile);
    units.push(...math.units);
    bank.push(...math.bank);
  }
  return { units, bank, heldQuestionVersions };
}

const sameIds = (left, right) =>
  left.length === right.length &&
  new Set(left).size === left.length &&
  left.every((id) => right.includes(id));

function validateRelationships({ units, bank }) {
  const unitIds = units.map(({ id }) => id);
  const questionIds = bank.map(({ question }) => question.id);
  if (!unitIds.length || new Set(unitIds).size !== unitIds.length) {
    throw new Error('知识单元为空或编号重复。');
  }
  if (!questionIds.length || new Set(questionIds).size !== questionIds.length) {
    throw new Error('题库为空或题号重复。每份发布内容应为每道题指定一个版本。');
  }

  const sectionUnits = new Map();
  for (const unit of units) {
    if (
      !unit.sections.length ||
      !sameIds(
        unit.knowledgeIds,
        unit.sections.map(({ id }) => id),
      )
    ) {
      throw new Error('单元与细分知识点不一致：' + unit.id);
    }
    for (const id of unit.knowledgeIds) {
      if (sectionUnits.has(id)) throw new Error('细分知识点编号重复：' + id);
      sectionUnits.set(id, unit.id);
    }
  }

  for (const { question } of bank) {
    const relatedUnits = [...new Set(question.knowledgeIds.map((id) => sectionUnits.get(id)))];
    if (
      !relatedUnits.length ||
      relatedUnits.includes(undefined) ||
      !sameIds(question.unitIds, relatedUnits)
    ) {
      throw new Error('题目与所属单元、知识点不一致：' + question.id);
    }
  }
  for (const unit of units) {
    const related = bank
      .filter(({ question }) => question.unitIds.includes(unit.id))
      .map(({ question }) => question.id);
    if (!sameIds(unit.questionIds, related)) {
      throw new Error('单元目录与题库关联不一致：' + unit.id);
    }
  }
}

export async function importContent(client, release) {
  validateRelationships(release);
  const { units, bank } = release;
  await client.query('BEGIN');
  try {
    // Serialize releases, including repeat imports against the same versions.
    await client.query('LOCK TABLE knowledge_point, question_version IN SHARE ROW EXCLUSIVE MODE');
    if (release.heldQuestionVersions?.length) {
      await client.query(
        `UPDATE question_version AS q SET is_published = false
         FROM jsonb_to_recordset($1::jsonb) AS held(id text, version integer)
         WHERE q.question_key = held.id AND q.version = held.version AND q.is_published`,
        [JSON.stringify(release.heldQuestionVersions)],
      );
    }
    for (const unit of units) {
      const { id, title, summary, order, extension, knowledgeIds, sections, figures, subject } =
        unit;
      await client.query(
        'INSERT INTO knowledge_point (id, title, summary, sort_order, content) ' +
          'VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO UPDATE SET ' +
          'title = EXCLUDED.title, summary = EXCLUDED.summary, ' +
          'sort_order = EXCLUDED.sort_order, content = EXCLUDED.content',
        [id, title, summary, order, { extension, knowledgeIds, sections, figures, subject }],
      );
    }

    for (const { question, reference, grading, source } of bank) {
      const values = [question.id, question.version, question, reference, grading, source];
      const { rows } = await client.query(
        'INSERT INTO question_version ' +
          '(question_key, version, public_question, reference_answer, grading, source, is_published) ' +
          'VALUES ($1, $2, $3, $4, $5, $6, true) ' +
          'ON CONFLICT (question_key, version) DO UPDATE SET is_published = true ' +
          'WHERE question_version.public_question = EXCLUDED.public_question ' +
          'AND question_version.reference_answer = EXCLUDED.reference_answer ' +
          'AND question_version.grading = EXCLUDED.grading ' +
          'AND question_version.source IS NOT DISTINCT FROM EXCLUDED.source ' +
          'RETURNING id',
        values,
      );
      if (!rows.length) {
        throw new Error(
          '题目 ' + question.id + ' v' + question.version + ' 已有不同内容，请新增版本。',
        );
      }
    }
    await client.query('COMMIT');
    return { units: units.length, questions: bank.length };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
