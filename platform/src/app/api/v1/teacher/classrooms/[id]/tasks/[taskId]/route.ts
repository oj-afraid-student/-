import type { NextRequest } from 'next/server';
import { success } from '@/server/http';
import { practiceResponse } from '@/server/practice/request';
import { getClassroomTaskReport } from '@/server/classroom/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  return practiceResponse(request, async (user) => {
    const { id, taskId } = await params;
    return success(await getClassroomTaskReport(user, id, taskId));
  });
}
