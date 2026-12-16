import type { NextRequest } from 'next/server';
import { getClassroomProgress } from '@/server/classroom/class-progress';
import { success } from '@/server/http';
import { practiceResponse, subjectQuery } from '@/server/practice/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return practiceResponse(
    request,
    async (user) => {
      const subject = subjectQuery(request.nextUrl.searchParams) ?? 'MATH';
      return success(await getClassroomProgress(user, (await params).id, subject));
    },
    ['subject'],
  );
}
