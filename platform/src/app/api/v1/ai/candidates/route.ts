import type { NextRequest } from 'next/server';
import { candidateScopes } from '@/server/ai/scope';
import { generateCandidate } from '@/server/ai/learning';
import { isSubject } from '@/shared/subjects';
import { ApiError, success } from '@/server/http';
import { practiceResponse, readJson } from '@/server/practice/request';

export async function POST(request: NextRequest) {
  return practiceResponse(request, async () =>
    success(await generateCandidate(await readJson(request))),
  );
}

export async function GET(request: NextRequest) {
  return practiceResponse(request, async () => {
    const subject = request.nextUrl.searchParams.get('subject') ?? 'MATH';
    if (!isSubject(subject)) throw new ApiError('VALIDATION_ERROR', 400, '学科无效。');
    return success(await candidateScopes(subject));
  }, ['subject']);
}
