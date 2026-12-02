import type { NextRequest } from 'next/server';
import { practiceResponse, readJson } from '@/server/practice/request';
import { success } from '@/server/http';
import { reviewTaskAnswer } from '@/server/classroom/review';
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string; studentId: string }> },
) {
  const p = await params;
  return practiceResponse(request, async (user) =>
    success(await reviewTaskAnswer(user, p.id, p.taskId, p.studentId, await readJson(request))),
  );
}
