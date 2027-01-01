import 'server-only';
import { cookies } from 'next/headers';
import { getPool } from '@/server/db';
import { ApiError } from '@/server/http';
import type { CurrentUser } from '@/shared/contracts';
import { SESSION_COOKIE, sessionUser } from './service';
export const MODE = 'zhixu_preview';

export async function previewIdentity(mode: string): Promise<CurrentUser> {
  if (mode !== 'STUDENT' && mode !== 'TEACHER')
    throw new ApiError('VALIDATION_ERROR', 400, '请选择学生或教师。');
  const id =
    mode === 'STUDENT'
      ? process.env.ZHIXU_PREVIEW_STUDENT_ID
      : process.env.ZHIXU_PREVIEW_TEACHER_ID;
  const name = mode === 'STUDENT' ? 'zx_demo_student' : 'zx_demo_teacher';
  if (id) {
    const { rows } = await getPool().query(
      'SELECT id, username FROM app_user WHERE id::text=$1 AND username=$2',
      [id, name],
    );
    if (rows[0]) return { ...rows[0], role: mode, adminPreview: true };
  }
  throw new ApiError('CONFLICT', 409, '体验账号尚未初始化，请联系部署人员。');
}
export async function currentIdentity(): Promise<CurrentUser> {
  const jar = await cookies();
  const owner = await sessionUser(jar.get(SESSION_COOKIE)?.value);
  const mode = jar.get(MODE)?.value;
  return owner.role === 'ADMIN' && mode ? previewIdentity(mode) : owner;
}
export async function requireCurrentUser(): Promise<CurrentUser> {
  const user = await currentIdentity();
  if (user.role === 'ADMIN') throw new ApiError('FORBIDDEN', 403, '请先选择体验身份。');
  return user;
}
