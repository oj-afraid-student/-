import type { NextRequest } from 'next/server';
import { practiceResponse } from '@/server/practice/request';
import { success } from '@/server/http';
import { getTaskStudentSubmission } from '@/server/classroom/student-submission';
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string; studentId: string }> },
) {
  const p = await params;
  return practiceResponse(request, async (user) =>
    success(await getTaskStudentSubmission(user, p.id, p.taskId, p.studentId)),
  );
}
