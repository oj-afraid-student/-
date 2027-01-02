import type { NextRequest } from 'next/server';
import { currentIdentity } from '@/server/auth';
import { authResponse } from '@/server/auth/request';
import { isTeacherAccount } from '@/server/auth/teachers';
import { getPool } from '@/server/db';
import { ApiError, success } from '@/server/http';
import { canPublishCandidate } from '@/server/ai/publish';
import { practiceCatalog, publicQuestion } from '@/server/practice/catalog';
import { withTransaction } from '@/server/db';
export async function GET(request: NextRequest) {
  return authResponse(request, async () => {
    if ((await currentIdentity()).role !== 'ADMIN')
      throw new ApiError('FORBIDDEN', 403, '请先返回管理员工作台。');
    if (request.nextUrl.searchParams.get('view') === 'bank') {
      const bank = await withTransaction(async (c) =>
        (await practiceCatalog(c).listPublished()).map(({ question }) => {
          const { id, version, title, stem, subject, knowledgeIds } = publicQuestion(question);
          return {
            id,
            version,
            title,
            stem,
            subject: subject === 'PHYSICS' ? '物理' : '数学',
            tags: knowledgeIds.join(' · '),
            editable: /^(?:Q\d{1,12}|PHY-UPL-\d{3,12})$/.test(id),
          };
        }),
      );
      return success(bank);
    }
    const db = getPool();
    const [accounts, rooms, attempts, total] = await Promise.all([
      db.query<{ id: string; username: string; created_at: Date }>(
        'SELECT id,username,created_at FROM app_user ORDER BY created_at DESC',
      ),
      db.query(
        'SELECT c.name,u.username AS teacher,count(m.student_id)::int AS members,c.created_at FROM classroom c JOIN app_user u ON c.teacher_id=u.id LEFT JOIN classroom_member m ON m.classroom_id=c.id GROUP BY c.id,u.username ORDER BY c.created_at DESC',
      ),
      db.query("SELECT count(*)::int AS total FROM practice WHERE status='SUBMITTED'"),
      withTransaction(async (c) => (await practiceCatalog(c).listPublished()).length),
    ]);
    const admins = process.env.ZHIXU_ADMIN_IDS?.toLowerCase()
      .split(',')
      .map((s) => s.trim());
    const users = accounts.rows.map(({ id, username, created_at }) => ({
      username,
      created_at,
      role: admins?.includes(id)
        ? '管理员'
        : isTeacherAccount(id) || id === process.env.ZHIXU_PREVIEW_TEACHER_ID
          ? '教师'
          : '学生',
      review: canPublishCandidate(id),
    }));
    return success({
      users,
      rooms: rooms.rows,
      submitted: attempts.rows[0].total,
      total,
      review: canPublishCandidate(process.env.ZHIXU_PREVIEW_STUDENT_ID || 'disabled'),
    });
  }, ['view']);
}
