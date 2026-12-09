import type { NextRequest } from 'next/server';
import { getClassroomMemberProgress } from '@/server/classroom/service';
import { success } from '@/server/http';
import { practiceResponse, subjectQuery } from '@/server/practice/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; studentId: string }> },
) {
  return practiceResponse(
    request,
    async (user) => {
      const { id, studentId } = await params;
      const subject = subjectQuery(request.nextUrl.searchParams);
      return success(await getClassroomMemberProgress(user, id, studentId, subject));
    },
    ['subject'],
  );
}
