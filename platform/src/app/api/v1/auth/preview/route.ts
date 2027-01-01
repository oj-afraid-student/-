import type { NextRequest } from 'next/server';
import { ApiError, success } from '@/server/http';
import { authResponse, readBody } from '@/server/auth/request';
import { MODE, previewIdentity } from '@/server/auth';
import { SESSION_COOKIE, sessionUser, sessionCookieOptions } from '@/server/auth/service';
export async function POST(request: NextRequest) {
  return authResponse(request, async () => {
    const owner = await sessionUser(request.cookies.get(SESSION_COOKIE)?.value);
    if (owner.role !== 'ADMIN') throw new ApiError('FORBIDDEN', 403, '仅限管理员。');
    if (request.headers.get('content-type') !== 'application/json')
      throw new ApiError('VALIDATION_ERROR', 400, '请求格式不正确。');
    const mode = await readBody(request);
    if (mode === '"ADMIN"') {
      const response = success(owner);
      response.cookies.delete(MODE);
      return response;
    }
    const user = await previewIdentity(
      mode === '"TEACHER"' ? 'TEACHER' : mode === '"STUDENT"' ? 'STUDENT' : '',
    );
    const response = success(user);
    response.cookies.set(MODE, user.role!, sessionCookieOptions);
    return response;
  });
}
