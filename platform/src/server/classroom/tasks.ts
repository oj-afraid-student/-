import 'server-only';
import { z } from 'zod';
import { withTransaction } from '@/server/db';
import { ApiError } from '@/server/http';
import type { CurrentUser } from '@/shared/contracts';
import type { StudentClassroomTask } from '@/shared/contracts/classroom';
import type { BankEntry } from '@/shared/contracts/paper';
import { requireManagedClassroom } from './service';
import { practiceCatalog, publicQuestion } from '@/server/practice/catalog';

const uuid = z.uuid();
const draft = z
  .object({
    title: z.string().trim().min(1).max(120),
    versionIds: z
      .array(uuid)
      .min(1)
      .max(100)
      .refine((a) => new Set(a).size === a.length),
    revision: z.number().int().positive().optional(),
  })
  .strict();
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new ApiError('VALIDATION_ERROR', 400, '任务信息不完整或格式不正确。');
  return r.data;
}
function teacher(user: CurrentUser) {
  if (user.role !== 'TEACHER') throw new ApiError('FORBIDDEN', 403, '仅教师可以选题与发布任务。');
}
const missing = () => {
  throw new ApiError('NOT_FOUND', 404, '没有找到可访问的任务。');
};
export async function questionBank(user: CurrentUser) {
  teacher(user);
  return withTransaction(async (client) => {
    const bank = await practiceCatalog(client).listPublished();
    const { rows: units } = await client.query<{
      id: string;
      title: string;
      content: Record<string, unknown>;
    }>('SELECT id,title,content FROM knowledge_point ORDER BY sort_order,id');
    return bank.map((v) => ({
      versionId: v.versionId,
      question: publicQuestion(v.question),
      reference: v.reference,
      subject:
        v.question.subject ??
        (v.question.unitIds.some((id) => {
          const u = units.find((u) => u.id === id);
          return (
            u?.content.subject === 'PHYSICS' ||
            id.startsWith('PHY') ||
            id.startsWith('MP') ||
            /动量|碰撞|物理/.test(u?.title ?? '')
          );
        })
          ? 'PHYSICS'
          : 'MATH'),
    }));
  });
}
export async function listTasks(user: CurrentUser, classId: string) {
  return withTransaction(async (c) => {
    await requireManagedClassroom(c, user, classId);
    return (
      await c.query(
        'SELECT id,title,published_at AS "publishedAt",revision FROM classroom_task WHERE classroom_id=$1 ORDER BY published_at DESC NULLS FIRST,id',
        [classId],
      )
    ).rows;
  });
}
export async function readDraft(
  user: CurrentUser,
  classId: string,
  taskId: string,
): Promise<{
  id: string;
  title: string;
  publishedAt: string | null;
  revision: number;
  questions: BankEntry[];
}> {
  return withTransaction(async (c) => {
    await requireManagedClassroom(c, user, classId);
    parse(uuid, taskId);
    const {
      rows: [task],
    } = await c.query(
      'SELECT id,title,published_at AS "publishedAt",revision FROM classroom_task WHERE id=$1 AND classroom_id=$2',
      [taskId, classId],
    );
    if (!task) return missing();
    const { rows } = await c.query<{ versionId: string }>(
      'SELECT question_version_id AS "versionId" FROM classroom_task_question WHERE task_id=$1 ORDER BY position',
      [taskId],
    );
    const bank = await practiceCatalog(c).loadQuestionVersions(rows.map((r) => r.versionId));
    return {
      ...task,
      questions: bank.map((v) => ({
        versionId: v.versionId,
        question: publicQuestion(v.question),
        reference: v.reference,
      })),
    };
  });
}
export async function saveDraft(
  user: CurrentUser,
  classId: string,
  taskId: string | null,
  input: unknown,
) {
  teacher(user);
  const data = parse(draft, input);
  return withTransaction(async (c) => {
    await requireManagedClassroom(c, user, classId);
    let id = taskId,
      revision = 1;
    if (id) {
      parse(uuid, id);
      const {
        rows: [t],
      } = await c.query(
        'SELECT revision,published_at FROM classroom_task WHERE id=$1 AND classroom_id=$2 FOR UPDATE',
        [id, classId],
      );
      if (!t) return missing();
      if (t.published_at || t.revision !== data.revision)
        throw new ApiError('CONFLICT', 409, '任务已发布或草稿已更新，请重新读取。');
      revision = t.revision + 1;
    }
    const bank = await practiceCatalog(c).listPublished();
    if (data.versionIds.some((id) => !bank.some((v) => v.versionId === id)))
      throw new ApiError('CONFLICT', 409, '选题已修订或下架，请重新选题并复核。');
    if (!id) {
      id = (
        await c.query<{ id: string }>(
          'INSERT INTO classroom_task(classroom_id,title) VALUES($1,$2) RETURNING id',
          [classId, data.title],
        )
      ).rows[0].id;
    } else {
      await c.query('UPDATE classroom_task SET title=$2,revision=$3 WHERE id=$1', [
        id,
        data.title,
        revision,
      ]);
      await c.query('DELETE FROM classroom_task_question WHERE task_id=$1', [id]);
    }
    for (const [index, version] of data.versionIds.entries())
      await c.query(
        'INSERT INTO classroom_task_question(task_id,position,question_version_id) VALUES($1,$2,$3)',
        [id, index + 1, version],
      );
    return { id, revision };
  });
}
export async function publishTask(
  user: CurrentUser,
  classId: string,
  taskId: string,
  input: unknown,
) {
  teacher(user);
  const data = parse(
    z.object({ revision: z.number().int().positive(), confirmed: z.literal(true) }).strict(),
    input,
  );
  return withTransaction(async (c) => {
    await requireManagedClassroom(c, user, classId);
    parse(uuid, taskId);
    const {
      rows: [t],
    } = await c.query(
      'SELECT revision,published_at FROM classroom_task WHERE id=$1 AND classroom_id=$2 FOR UPDATE',
      [taskId, classId],
    );
    if (!t) return missing();
    if (t.revision !== data.revision)
      throw new ApiError('CONFLICT', 409, '草稿已变化，请重新读取并复核。');
    if (t.published_at) return { id: taskId, published: true };
    const { rows: qs } = await c.query<{ id: string }>(
      'SELECT question_version_id AS id FROM classroom_task_question WHERE task_id=$1 ORDER BY position',
      [taskId],
    );
    const bank = await practiceCatalog(c).listPublished();
    if (!qs.length || qs.some((q) => !bank.some((v) => v.versionId === q.id)))
      throw new ApiError('CONFLICT', 409, '选题已修订或下架，请重新选题并复核。');
    // One statement fixes the publication roster, independent of later joins/removals.
    const roster = await c.query(
      'INSERT INTO classroom_task_student(task_id,student_id) SELECT $1,student_id FROM classroom_member WHERE classroom_id=$2 RETURNING student_id',
      [taskId, classId],
    );
    if (!roster.rows.length)
      throw new ApiError('VALIDATION_ERROR', 400, '班级尚无学生，不能发布。');
    await c.query('UPDATE classroom_task SET published_at=now() WHERE id=$1', [taskId]);
    return { id: taskId, published: true };
  });
}
export async function studentTasks(user: CurrentUser): Promise<StudentClassroomTask[]> {
  if (user.role === 'TEACHER') throw new ApiError('FORBIDDEN', 403, '请使用学生账号。');
  return withTransaction(async (c) => {
    const { rows } = await c.query<StudentClassroomTask>(
      `SELECT t.id, t.title, c.name AS "classroomName", t.published_at AS "publishedAt",
              p.practice_id AS "practiceId", s.id AS "submissionId",
              CASE WHEN (
                SELECT bool_and(COALESCE(v.public_question->>'subject', 'MATH') = 'PHYSICS')
                FROM classroom_task_question q
                JOIN question_version v ON v.id = q.question_version_id
                WHERE q.task_id = t.id
              ) THEN 'PHYSICS' ELSE 'MATH' END AS subject
       FROM classroom_task_student r
       JOIN classroom_task t ON t.id = r.task_id
       JOIN classroom c ON c.id = t.classroom_id
       LEFT JOIN classroom_task_practice p ON p.task_id = t.id AND p.student_id = r.student_id
       LEFT JOIN submission s ON s.practice_id = p.practice_id
       WHERE r.student_id = $1 AND t.published_at IS NOT NULL
       ORDER BY t.published_at DESC, t.id`,
      [user.id],
    );
    return rows;
  });
}
export async function startTask(user: CurrentUser, taskId: string) {
  if (user.role === 'TEACHER') throw new ApiError('FORBIDDEN', 403, '请使用学生账号。');
  parse(uuid, taskId);
  return withTransaction(async (c) => {
    const {
      rows: [roster],
    } = await c.query(
      `SELECT r.task_id FROM classroom_task_student r JOIN classroom_task t ON t.id=r.task_id WHERE r.task_id=$1 AND r.student_id=$2 AND t.published_at IS NOT NULL FOR UPDATE OF r`,
      [taskId, user.id],
    );
    if (!roster) return missing();
    const {
      rows: [existing],
    } = await c.query(
      'SELECT practice_id AS id FROM classroom_task_practice WHERE task_id=$1 AND student_id=$2',
      [taskId, user.id],
    );
    if (existing) return existing as { id: string };
    const { rows: questions } = await c.query<{ id: string; key: string }>(
      'SELECT q.question_version_id AS id,v.question_key AS key FROM classroom_task_question q JOIN question_version v ON v.id=q.question_version_id WHERE q.task_id=$1 ORDER BY q.position',
      [taskId],
    );
    const {
      rows: [practice],
    } = await c.query<{ id: string }>(
      'INSERT INTO practice(user_id,selection) VALUES($1,$2) RETURNING id',
      [user.id, { mode: 'EXPLICIT', questionIds: questions.map((q) => q.key) }],
    );
    for (const [index, q] of questions.entries())
      await c.query(
        'INSERT INTO practice_item(practice_id,question_version_id,position) VALUES($1,$2,$3)',
        [practice.id, q.id, index + 1],
      );
    await c.query(
      'INSERT INTO classroom_task_practice(task_id,student_id,practice_id) VALUES($1,$2,$3)',
      [taskId, user.id, practice.id],
    );
    return practice;
  });
}
