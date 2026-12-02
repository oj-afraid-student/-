import 'server-only';
import { z } from 'zod';
import { withTransaction } from '@/server/db';
import { ApiError } from '@/server/http';
import { requireManagedClassroom } from './service';
import type { CurrentUser, TeacherAnswerReview } from '@/shared/contracts';
const schema = z
  .object({
    practiceItemId: z.uuid(),
    expectedRevision: z.number().int().min(0),
    requestId: z.uuid(),
    decision: z.enum(['CORRECT', 'INCORRECT']),
    feedback: z.string().trim().min(1).max(1200),
    confirmed: z.literal(true),
  })
  .strict();
export async function reviewTaskAnswer(
  user: CurrentUser,
  classId: string,
  taskId: string,
  studentId: string,
  input: unknown,
) {
  if (user.role !== 'TEACHER')
    throw new ApiError('FORBIDDEN', 403, '只有班级管理教师可以人工复核。');
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new ApiError('VALIDATION_ERROR', 400, '请选择复核结论并填写1—1200字的复核依据。');
  const data = parsed.data;
  return withTransaction(async (c) => {
    await requireManagedClassroom(c, user, classId);
    if (!z.uuid().safeParse(taskId).success || !z.uuid().safeParse(studentId).success)
      throw new ApiError('NOT_FOUND', 404, '没有找到本任务的已提交作答。');
    const {
      rows: [mapped],
    } = await c.query<{ practiceId: string; submissionId: string }>(
      `SELECT p.practice_id AS "practiceId",s.id AS "submissionId" FROM classroom_task t JOIN classroom_task_student r ON r.task_id=t.id JOIN classroom_task_practice p ON p.task_id=t.id AND p.student_id=r.student_id JOIN submission s ON s.practice_id=p.practice_id WHERE t.classroom_id=$1 AND t.id=$2 AND t.published_at IS NOT NULL AND r.student_id=$3`,
      [classId, taskId, studentId],
    );
    if (!mapped) throw new ApiError('NOT_FOUND', 404, '没有找到本任务的已提交作答。');
    // Same lock order as submission: serialize all grading changes on one practice.
    await c.query('SELECT id FROM practice WHERE id=$1 FOR UPDATE', [mapped.practiceId]);
    await c.query('SELECT id FROM submission WHERE id=$1 FOR UPDATE', [mapped.submissionId]);
    const {
      rows: [prior],
    } = await c.query<{
      practice_item_id: string;
      revision: number;
      is_correct: boolean;
      feedback: string;
      reviewed_by: string;
    }>(
      'SELECT practice_item_id,revision,is_correct,feedback,reviewed_by FROM submission_answer_review WHERE submission_id=$1 AND request_id=$2',
      [mapped.submissionId, data.requestId],
    );
    if (prior) {
      if (
        prior.practice_item_id !== data.practiceItemId ||
        prior.revision !== data.expectedRevision + 1 ||
        prior.is_correct !== (data.decision === 'CORRECT') ||
        prior.feedback !== data.feedback ||
        prior.reviewed_by !== user.id
      )
        throw new ApiError('CONFLICT', 409, '该请求已处理，请重新读取后再修改。');
      return { revision: prior.revision, alreadySaved: true };
    }
    const {
      rows: [answer],
    } = await c.query<{ is_correct: boolean | null; teacher_review: TeacherAnswerReview | null }>(
      'SELECT is_correct,teacher_review FROM submission_answer WHERE submission_id=$1 AND practice_item_id=$2',
      [mapped.submissionId, data.practiceItemId],
    );
    if (!answer) throw new ApiError('NOT_FOUND', 404, '该题不属于此学生的本次提交。');
    const revision = answer.teacher_review?.revision ?? 0;
    if (revision !== data.expectedRevision)
      throw new ApiError('CONFLICT', 409, '该题复核结果已更新，请刷新后核对再保存。');
    if (answer.is_correct !== null && !answer.teacher_review)
      throw new ApiError('CONFLICT', 409, '该题已自动判定，仅待复核题及人工复核结果支持此操作。');
    const correct = data.decision === 'CORRECT';
    const {
      rows: [audit],
    } = await c.query<{ reviewedAt: Date | string }>(
      `INSERT INTO submission_answer_review(submission_id,practice_item_id,revision,request_id,reviewed_by,reviewer_name,previous_is_correct,is_correct,feedback) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING reviewed_at AS "reviewedAt"`,
      [
        mapped.submissionId,
        data.practiceItemId,
        revision + 1,
        data.requestId,
        user.id,
        user.username,
        answer.is_correct,
        correct,
        data.feedback,
      ],
    );
    const review: TeacherAnswerReview = {
      revision: revision + 1,
      decision: data.decision,
      feedback: data.feedback,
      reviewerName: user.username,
      reviewedAt: new Date(audit.reviewedAt).toISOString(),
    };
    await c.query(
      'UPDATE submission_answer SET is_correct=$3,teacher_review=$4 WHERE submission_id=$1 AND practice_item_id=$2',
      [mapped.submissionId, data.practiceItemId, correct, review],
    );
    const {
      rows: [counts],
    } = await c.query<{ total: number; graded: number; correct: number }>(
      `SELECT count(*)::int AS total,count(is_correct)::int AS graded,count(*) FILTER(WHERE is_correct)::int AS correct FROM submission_answer WHERE submission_id=$1`,
      [mapped.submissionId],
    );
    await c.query('UPDATE submission SET graded_count=$2,correct_count=$3 WHERE id=$1', [
      mapped.submissionId,
      counts.graded,
      counts.correct,
    ]);
    return { revision: revision + 1, alreadySaved: false };
  });
}
