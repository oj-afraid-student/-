import 'server-only';
import type { PoolClient } from 'pg';
import type { KnowledgeDetail, KnowledgeSummary, Subject } from '@/shared/contracts';
import { withTransaction } from '@/server/db';
import { ApiError } from '@/server/http';
import { practiceCatalog, publicQuestion } from '@/server/practice/catalog';

type UnitRow = Pick<KnowledgeSummary, 'id' | 'title' | 'summary' | 'order'> & {
  content: Pick<KnowledgeDetail, 'extension' | 'knowledgeIds' | 'sections' | 'figures'>;
};

async function readUnits(subject: Subject, id?: string): Promise<KnowledgeDetail[]> {
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    return readKnowledgeDetails(client, subject, id);
  });
}

export async function readKnowledgeDetails(
  client: PoolClient,
  subject: Subject,
  id?: string,
): Promise<KnowledgeDetail[]> {
  const { rows } = await client.query<UnitRow>(
    'SELECT id, title, summary, sort_order AS "order", content FROM knowledge_point ' +
      `WHERE content ? 'sections' AND ($1::text IS NULL OR id = $1)
         AND coalesce(content->>'subject', 'MATH') = $2 ORDER BY sort_order, id`,
    [id ?? null, subject],
  );
  if (!rows.length) return [];

  const questionsByUnit = new Map<string, string[]>();
  for (const { question } of await practiceCatalog(client).listPublished()) {
    for (const unitId of new Set(question.unitIds)) {
      const ids = questionsByUnit.get(unitId) ?? [];
      ids.push(question.id);
      questionsByUnit.set(unitId, ids);
    }
  }

  return rows.map(({ content, ...unit }) => ({
    ...unit,
    extension: content.extension,
    knowledgeIds: content.knowledgeIds,
    questionIds: questionsByUnit.get(unit.id) ?? [],
    sections: content.sections,
    figures: content.figures,
  }));
}

export function listKnowledgeDetails(subject: Subject) {
  return readUnits(subject);
}

export async function listKnowledgeUnits(subject: Subject = 'MATH'): Promise<KnowledgeSummary[]> {
  return (await readUnits(subject)).map(
    ({ id, title, summary, order, extension, knowledgeIds, questionIds }) => ({
      id,
      title,
      summary,
      order,
      extension,
      knowledgeIds,
      questionIds,
    }),
  );
}

export async function getKnowledgeUnit(
  id: string,
  subject: Subject = 'MATH',
): Promise<KnowledgeDetail> {
  const [unit] = await readUnits(subject, id);
  if (!unit) throw new ApiError('NOT_FOUND', 404, '没有找到这个知识单元。');
  return unit;
}

export async function listPublishedQuestions(subject: Subject = 'MATH') {
  return withTransaction(async (client) =>
    (await practiceCatalog(client).listPublished())
      .filter(({ question }) => (question.subject ?? 'MATH') === subject)
      .map(({ question }) => publicQuestion(question)),
  );
}
