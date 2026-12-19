import 'server-only';
import { z } from 'zod';
import { withTransaction } from '@/server/db';
import { ApiError } from '@/server/http';
import { publicQuestion } from '@/server/practice/catalog';
import type { CurrentUser, PublicQuestion, Subject } from '@/shared/contracts';
import type { BankPage, BankUnit } from '@/shared/contracts/paper';
function teacher(u: CurrentUser) {
  if (u.role !== 'TEACHER') throw new ApiError('FORBIDDEN', 403, '仅教师可访问选题题库。');
}
const schema = z
  .object({
    subject: z.enum(['', 'MATH', 'PHYSICS']),
    unitId: z.string().max(80),
    knowledgeId: z.string().max(80),
    keyword: z.string().trim().max(120),
    type: z.enum([
      '',
      'SINGLE_CHOICE',
      'MULTIPLE_CHOICE',
      'FILL_BLANK',
      'JUDGMENT_REASON',
      'PROOF',
      'PROOF_CALCULATION',
      'EXPLORATION_PROOF',
      'COMPREHENSIVE',
    ]),
    difficulty: z.enum(['', 'BASIC', 'INTERMEDIATE', 'COMPREHENSIVE']),
    page: z.number().int().min(1).max(100000),
    pageSize: z.number().int().min(1).max(30),
  })
  .strict();
const latest = `WITH latest AS (
  SELECT DISTINCT ON (question_key) id, question_key, version, public_question, reference_answer
  FROM question_version WHERE is_published ORDER BY question_key, version DESC
), classified AS (
  SELECT latest.*, coalesce(public_question->>'subject', CASE WHEN EXISTS (
    SELECT 1 FROM knowledge_point k WHERE (public_question->'unitIds') ? k.id
      AND (k.content->>'subject' = 'PHYSICS' OR k.id LIKE 'PHY%' OR k.id LIKE 'MP%'
        OR k.title ~ '动量|碰撞|物理')
  ) THEN 'PHYSICS' ELSE 'MATH' END) AS subject FROM latest
)`;
export async function searchQuestions(user: CurrentUser, input: unknown): Promise<BankPage> {
  teacher(user);
  const p = schema.safeParse(input);
  if (!p.success) throw new ApiError('VALIDATION_ERROR', 400, '筛选条件或页码不正确。');
  const f = p.data;
  return withTransaction(async (c) => {
    await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const where = `WHERE ($1='' OR subject=$1) AND ($2='' OR (public_question->'unitIds') ? $2) AND ($3='' OR (public_question->'knowledgeIds') ? $3) AND ($4='' OR strpos(lower(concat(question_key,' ',public_question->>'title',' ',public_question->>'stem')),lower($4))>0) AND ($5='' OR public_question->>'type'=$5) AND ($6='' OR public_question->>'difficulty'=$6)`;
    const values = [f.subject, f.unitId, f.knowledgeId, f.keyword, f.type, f.difficulty];
    const {
      rows: [count],
    } = await c.query<{ total: number }>(
      `${latest} SELECT count(*)::int AS total FROM classified ${where}`,
      values,
    );
    const { rows } = await c.query<{
      versionId: string;
      question: PublicQuestion;
      reference: { answerText: string; explanation: string };
      subject: string;
    }>(
      `${latest} SELECT id AS "versionId",public_question AS question,reference_answer AS reference,subject FROM classified ${where} ORDER BY question_key LIMIT $7 OFFSET $8`,
      [...values, f.pageSize, (f.page - 1) * f.pageSize],
    );
    return {
      items: rows.map((r) => ({ ...r, question: publicQuestion(r.question) })),
      total: count.total,
      page: f.page,
      pageSize: f.pageSize,
    };
  });
}
export async function questionCategories(
  user: CurrentUser,
  subject?: Subject,
): Promise<BankUnit[]> {
  teacher(user);
  return withTransaction(async (c) => {
    // Match the same published versions as search, including questions tagged with several units.
    const scoped = `${latest}
      SELECT k.id, k.title, k.content, available.points
      FROM knowledge_point k
      JOIN (
        SELECT u.unit_id, array_agg(DISTINCT p.point_id) AS points
        FROM classified
        CROSS JOIN LATERAL jsonb_array_elements_text(public_question->'unitIds') u(unit_id)
        LEFT JOIN LATERAL jsonb_array_elements_text(public_question->'knowledgeIds') p(point_id) ON true
        WHERE subject = $1 GROUP BY u.unit_id
      ) available ON available.unit_id = k.id
      ORDER BY k.sort_order, k.id`;
    const { rows } = await c.query<{
      id: string;
      title: string;
      points?: string[];
      content: { knowledgeIds?: string[]; sections?: { id: string; title: string }[] };
    }>(
      subject ? scoped : 'SELECT id,title,content FROM knowledge_point ORDER BY sort_order,id',
      subject ? [subject] : [],
    );
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      points: (r.content.knowledgeIds ?? [])
        .filter((id) => !r.points || r.points.includes(id))
        .map((id) => ({
          id,
          title: r.content.sections?.find((s) => s.id === id)?.title ?? id,
        })),
    }));
  });
}
