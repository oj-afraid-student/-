import type { NextRequest } from 'next/server';
import { practiceResponse } from '@/server/practice/request';
import { success } from '@/server/http';
import { taskPaper } from '@/server/classroom/paper';
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string; edition: string }> },
) {
  const p = await params;
  return practiceResponse(request, async (u) =>
    success(await taskPaper(u, p.id, p.taskId, p.edition)),
  );
}
