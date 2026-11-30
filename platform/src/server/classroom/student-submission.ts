import 'server-only';
import { z } from 'zod';
import { withTransaction } from '@/server/db';
import { ApiError } from '@/server/http';
import { requireManagedClassroom } from './service';
import { readSubmission } from '@/server/practice/service';
import type { CurrentUser } from '@/shared/contracts';
import type { ClassroomStudentSubmission } from '@/shared/contracts/classroom';
export async function getTaskStudentSubmission(
  user: CurrentUser,
  classId: string,
  taskId: string,
  studentId: string,
): Promise<ClassroomStudentSubmission> {
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const classroom = await requireManagedClassroom(client, user, classId);
    if (!z.uuid().safeParse(taskId).success || !z.uuid().safeParse(studentId).success)
      throw new ApiError('NOT_FOUND', 404, '没有找到可访问的任务作答。');
    const {
      rows: [row],
    } = await client.query<{
      studentId: string;
      username: string;
      taskTitle: string;
      submissionId: string | null;
    }>(
      `SELECT r.student_id AS "studentId",u.username,t.title AS "taskTitle",s.id AS "submissionId" FROM classroom_task t JOIN classroom_task_student r ON r.task_id=t.id JOIN app_user u ON u.id=r.student_id LEFT JOIN classroom_task_practice p ON p.task_id=r.task_id AND p.student_id=r.student_id LEFT JOIN submission s ON s.practice_id=p.practice_id WHERE t.id=$1 AND t.classroom_id=$2 AND t.published_at IS NOT NULL AND r.student_id=$3`,
      [taskId, classroom.id, studentId],
    );
    if (!row) throw new ApiError('NOT_FOUND', 404, '没有找到可访问的任务作答。');
    if (!row.submissionId)
      throw new ApiError('NOT_FOUND', 404, '该学生尚未提交本任务，暂无作答内容。');
    return {
      classroomName: classroom.name,
      taskTitle: row.taskTitle,
      student: { studentId: row.studentId, username: row.username },
      result: await readSubmission(client, row.studentId, row.submissionId),
    };
  });
}
