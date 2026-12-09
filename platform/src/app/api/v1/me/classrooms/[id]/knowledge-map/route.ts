import type { NextRequest } from 'next/server';
import { getMyClassroomGraph } from '@/server/classroom/member-graph';
import { success } from '@/server/http';
import { practiceResponse, subjectQuery } from '@/server/practice/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return practiceResponse(
    request,
    async (user) =>
      success(
        await getMyClassroomGraph(
          user,
          (await params).id,
          subjectQuery(request.nextUrl.searchParams) ?? 'MATH',
        ),
      ),
    ['subject'],
  );
}
