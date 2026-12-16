import type { NextRequest } from 'next/server';
import { requireNoBody } from '@/server/auth/request';
import { success } from '@/server/http';
import { practiceResponse, subjectQuery } from '@/server/practice/request';
import { generateLearningDiagnosis } from '@/server/progress/diagnosis';
import { getStudentProgress } from '@/server/progress/service';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  return practiceResponse(
    request,
    async (user) => {
      await requireNoBody(request);
      const subject = subjectQuery(request.nextUrl.searchParams) ?? 'MATH';
      const profile = await getStudentProgress(user.id, subject);
      return success(await generateLearningDiagnosis(profile, subject));
    },
    ['subject'],
  );
}
