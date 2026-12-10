import 'server-only';
import type { PoolClient } from 'pg';
import type { Subject } from '@/shared/contracts';
import { withTransaction } from '@/server/db';
import { practiceCatalog } from '@/server/practice/catalog';
import { buildStudentProgress, type ProgressAttempt, type ProgressUnit } from './model';
import { rankedEvidence, recommendPractice } from './recommendations';

export async function getStudentProgress(userId: string, subject?: Subject) {
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    return readStudentProgress(client, userId, subject);
  });
}

export async function getPracticeRecommendations(userId: string, subject: Subject) {
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const evidence = rankedEvidence(await readStudentProgress(client, userId, subject));
    if (!evidence.length) return [];
    const bank = await practiceCatalog(client).listPublished();
    return recommendPractice(evidence, bank, subject);
  });
}

export async function readStudentProgress(client: PoolClient, userId: string, subject?: Subject) {
  const { rows: units } = await client.query<ProgressUnit>(
    `SELECT id, title, content->'knowledgeIds' AS "knowledgeIds"
        FROM knowledge_point WHERE ($1::text IS NULL OR coalesce(content->>'subject', 'MATH') = $1)
        ORDER BY sort_order, id`,
    [subject ?? null],
  );
  const { rows: attempts } = await client.query<ProgressAttempt>(
    `SELECT s.id AS "submissionId", q.question_key AS "questionId",
        q.public_question->'knowledgeIds' AS "knowledgeIds", a.is_correct AS "isCorrect"
        FROM practice p
        JOIN submission s ON s.practice_id = p.id
        JOIN submission_answer a ON a.submission_id = s.id
        JOIN practice_item i ON i.id = a.practice_item_id
        JOIN question_version q ON q.id = i.question_version_id
        WHERE p.user_id = $1 AND ($2::text IS NULL OR coalesce(q.public_question->>'subject', 'MATH') = $2)
        ORDER BY s.submitted_at DESC, s.id DESC, i.position`,
    [userId, subject ?? null],
  );
  return buildStudentProgress(units, attempts);
}
