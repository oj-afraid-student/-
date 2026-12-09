import 'server-only';
import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { CurrentUser, Subject } from '@/shared/contracts';
import type {
  ClassroomDetail,
  ClassroomMember,
  ClassroomMemberProgress,
  ClassroomSummary,
  ClassroomTask,
  ClassroomTaskReport,
  TaskStudentStatus,
  TeacherClassroom,
} from '@/shared/contracts/classroom';
import { withTransaction } from '@/server/db';
import { ApiError } from '@/server/http';
import { readStudentProgress } from '@/server/progress/service';

const idSchema = z.uuid();
const nameSchema = z.object({ name: z.string().trim().min(1).max(60) }).strict();
const joinSchema = z
  .object({
    joinCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-F0-9]{12}$/),
  })
  .strict();
const removeSchema = z.object({ studentId: idSchema }).strict();

function validate<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError('VALIDATION_ERROR', 400, message);
  return result.data;
}

function role(user: CurrentUser, expected: NonNullable<CurrentUser['role']>) {
  if ((user.role ?? 'STUDENT') !== expected)
    throw new ApiError(
      'FORBIDDEN',
      403,
      expected === 'TEACHER' ? '仅教师可以访问工作台。' : '请使用学生账号加入班级。',
    );
}

const classroomColumns = `c.id, c.name, c.join_code AS "joinCode",
  (SELECT count(*)::int FROM classroom_member m WHERE m.classroom_id = c.id) AS "memberCount"`;

export async function requireManagedClassroom(client: PoolClient, user: CurrentUser, id: string) {
  role(user, 'TEACHER');
  const classroomId = validate(idSchema, id, '无效的班级编号。');
  const {
    rows: [classroom],
  } = await client.query<TeacherClassroom>(
    `SELECT ${classroomColumns} FROM classroom c WHERE c.id = $1 AND c.teacher_id = $2`,
    [classroomId, user.id],
  );
  if (!classroom) throw new ApiError('NOT_FOUND', 404, '没有找到可访问的班级。');
  return classroom;
}

export async function listClassroomMembers(client: PoolClient, classroomId: string) {
  const { rows } = await client.query<ClassroomMember>(
    `SELECT m.student_id AS "studentId", u.username, m.joined_at AS "joinedAt"
      FROM classroom_member m JOIN app_user u ON u.id = m.student_id
      WHERE m.classroom_id = $1 ORDER BY m.joined_at, u.username`,
    [classroomId],
  );
  return rows;
}

export async function requireClassroomMember(
  client: PoolClient,
  classroomId: string,
  studentId: string,
  lock = false,
) {
  const memberId = validate(idSchema, studentId, '无效的成员编号。');
  const {
    rows: [student],
  } = await client.query<ClassroomMemberProgress['student']>(
    `SELECT m.student_id AS "studentId", u.username
      FROM classroom_member m JOIN app_user u ON u.id = m.student_id
      WHERE m.classroom_id = $1 AND m.student_id = $2` + (lock ? ' FOR KEY SHARE OF m' : ''),
    [classroomId, memberId],
  );
  if (!student) throw new ApiError('NOT_FOUND', 404, '没有找到该班级的成员。');
  return student;
}

export async function getClassroomMemberProgress(
  user: CurrentUser,
  id: string,
  studentId: string,
  subject?: Subject,
): Promise<ClassroomMemberProgress> {
  role(user, 'TEACHER');
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const classroom = await requireManagedClassroom(client, user, id);
    const student = await requireClassroomMember(client, classroom.id, studentId);

    const { submissionCount, minimumGradedCount, overall, points } = await readStudentProgress(
      client,
      student.studentId,
      subject,
    );
    return {
      classroomName: classroom.name,
      student,
      progress: {
        submissionCount,
        minimumGradedCount,
        overall,
        points: points.map(
          ({
            id,
            title,
            unitId,
            unitTitle,
            status,
            attemptCount,
            gradedCount,
            correctCount,
            accuracy,
          }) => ({
            id,
            title,
            unitId,
            unitTitle,
            status,
            attemptCount,
            gradedCount,
            correctCount,
            accuracy,
          }),
        ),
      },
    };
  });
}

export async function listTeacherClassrooms(user: CurrentUser) {
  role(user, 'TEACHER');
  return withTransaction(async (client) => {
    const { rows } = await client.query<TeacherClassroom>(
      `SELECT ${classroomColumns} FROM classroom c WHERE c.teacher_id = $1 ORDER BY c.created_at DESC, c.id`,
      [user.id],
    );
    return rows;
  });
}

export async function createClassroom(user: CurrentUser, input: unknown) {
  role(user, 'TEACHER');
  const { name } = validate(nameSchema, input, '班级名称需为 1—60 个字符。');
  return withTransaction(async (client) => {
    const {
      rows: [classroom],
    } = await client.query<TeacherClassroom>(
      `INSERT INTO classroom (teacher_id, name, join_code) VALUES ($1, $2, $3)
        ON CONFLICT (join_code) DO NOTHING RETURNING id, name, join_code AS "joinCode", 0 AS "memberCount"`,
      [user.id, name, randomBytes(6).toString('hex').toUpperCase()],
    );
    if (!classroom) throw new ApiError('CONFLICT', 409, '未能分配班级码，请重试。');
    return classroom;
  });
}

export async function removeClassroomMember(user: CurrentUser, id: string, input: unknown) {
  role(user, 'TEACHER');
  const { studentId } = validate(removeSchema, input, '请选择有效的成员。');
  return withTransaction(async (client) => {
    const classroom = await requireManagedClassroom(client, user, id);
    await client.query('DELETE FROM classroom_member WHERE classroom_id = $1 AND student_id = $2', [
      classroom.id,
      studentId,
    ]);
    return { success: true };
  });
}

export async function listStudentClassrooms(user: CurrentUser) {
  role(user, 'STUDENT');
  return withTransaction(async (client) => {
    const { rows } = await client.query<ClassroomSummary>(
      `SELECT c.id, c.name, (SELECT count(*)::int FROM classroom_member m WHERE m.classroom_id = c.id) AS "memberCount"
        FROM classroom c JOIN classroom_member mine ON mine.classroom_id = c.id
        WHERE mine.student_id = $1 ORDER BY mine.joined_at DESC, c.id`,
      [user.id],
    );
    return rows;
  });
}

export async function joinClassroom(user: CurrentUser, input: unknown) {
  role(user, 'STUDENT');
  const { joinCode } = validate(joinSchema, input, '请输入 12 位班级码。');
  return withTransaction(async (client) => {
    const {
      rows: [classroom],
    } = await client.query<Pick<ClassroomSummary, 'id' | 'name'>>(
      'SELECT id, name FROM classroom WHERE join_code = $1',
      [joinCode],
    );
    if (!classroom) throw new ApiError('NOT_FOUND', 404, '班级码无效，请向教师核对。');
    await client.query(
      'INSERT INTO classroom_member (classroom_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [classroom.id, user.id],
    );
    return classroom;
  });
}

const publishedTaskColumns = 'id, title, published_at AS "publishedAt"';

export async function getClassroomDetail(user: CurrentUser, id: string): Promise<ClassroomDetail> {
  role(user, 'TEACHER');
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const classroom = await requireManagedClassroom(client, user, id);
    const members = await listClassroomMembers(client, classroom.id);
    const { rows: tasks } = await client.query<ClassroomTask>(
      `SELECT ${publishedTaskColumns} FROM classroom_task
        WHERE classroom_id = $1 AND published_at IS NOT NULL ORDER BY published_at DESC, id`,
      [classroom.id],
    );
    return { classroom, members, tasks };
  });
}

export async function getClassroomTaskReport(
  user: CurrentUser,
  id: string,
  taskId: string,
): Promise<ClassroomTaskReport> {
  role(user, 'TEACHER');
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { id: classroomId, name, memberCount } = await requireManagedClassroom(client, user, id);
    const {
      rows: [task],
    } = await client.query<ClassroomTask>(
      `SELECT ${publishedTaskColumns} FROM classroom_task
        WHERE classroom_id = $1 AND id = $2 AND published_at IS NOT NULL`,
      [classroomId, validate(idSchema, taskId, '无效的任务编号。')],
    );
    if (!task) throw new ApiError('NOT_FOUND', 404, '没有找到可访问的已发布任务。');
    const { rows: students } = await client.query<TaskStudentStatus>(
      `SELECT r.student_id AS "studentId", u.username, COALESCE(s.grading_status, 'NOT_SUBMITTED') AS status,
        s.score, s.submitted_at AS "submittedAt"
        FROM classroom_task_student r JOIN app_user u ON u.id = r.student_id
        LEFT JOIN classroom_task_practice p ON p.task_id = r.task_id AND p.student_id = r.student_id
        LEFT JOIN submission s ON s.practice_id = p.practice_id
        WHERE r.task_id = $1 ORDER BY u.username`,
      [task.id],
    );
    const {
      rows: [{ count: questionCount }],
    } = await client.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM classroom_task_question WHERE task_id = $1',
      [task.id],
    );
    const { rows: knowledge } = await client.query<{
      id: string;
      title: string;
      gradedCount: number;
      correctCount: number;
    }>(
      `WITH tagged AS (
        SELECT DISTINCT q.position, q.question_version_id, tag.id
        FROM classroom_task_question q JOIN question_version v ON v.id = q.question_version_id
        CROSS JOIN LATERAL jsonb_array_elements_text(v.public_question->'knowledgeIds') AS tag(id)
        WHERE q.task_id = $1
      ), judged AS (
        SELECT i.position, i.question_version_id, a.is_correct
        FROM classroom_task_practice mapped JOIN submission s ON s.practice_id = mapped.practice_id
        JOIN submission_answer a ON a.submission_id = s.id
        JOIN practice_item i ON i.id = a.practice_item_id AND i.practice_id = mapped.practice_id
        WHERE mapped.task_id = $1 AND a.is_correct IS NOT NULL
      ), titles AS (
        SELECT DISTINCT ON (section->>'id') section->>'id' AS id, section->>'title' AS title
        FROM knowledge_point k CROSS JOIN LATERAL jsonb_array_elements(k.content->'sections') AS section
        ORDER BY section->>'id', k.sort_order, k.id
      )
      SELECT x.id, COALESCE(t.title, k.title, x.id) AS title,
        count(j.is_correct)::int AS "gradedCount", count(*) FILTER (WHERE j.is_correct)::int AS "correctCount"
      FROM tagged x LEFT JOIN judged j ON j.position = x.position AND j.question_version_id = x.question_version_id
      LEFT JOIN titles t ON t.id = x.id LEFT JOIN knowledge_point k ON k.id = x.id
      GROUP BY x.id, t.title, k.title ORDER BY x.id`,
      [task.id],
    );
    const submitted = students.filter(({ status }) => status !== 'NOT_SUBMITTED').length;
    const scores = students.flatMap(({ score }) => (score === null ? [] : [score]));
    return {
      classroom: { id: classroomId, name, memberCount },
      task,
      questionCount,
      counts: {
        expected: students.length,
        submitted,
        missing: students.length - submitted,
        pending: students.filter(({ status }) => status === 'PENDING_REVIEW').length,
        scored: scores.length,
        averageScore: scores.length
          ? scores.reduce((sum, score) => sum + score, 0) / scores.length
          : null,
      },
      students,
      knowledgePoints: knowledge.map((point) => ({
        ...point,
        accuracy: point.gradedCount ? point.correctCount / point.gradedCount : null,
      })),
    };
  });
}
