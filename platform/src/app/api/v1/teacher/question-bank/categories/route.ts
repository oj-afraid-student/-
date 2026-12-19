import type { NextRequest } from 'next/server';
import { practiceResponse, subjectQuery } from '@/server/practice/request';
import { success } from '@/server/http';
import { questionCategories } from '@/server/classroom/question-search';
export async function GET(request: NextRequest) {
  return practiceResponse(
    request,
    async (u) => success(await questionCategories(u, subjectQuery(request.nextUrl.searchParams))),
    ['subject'],
  );
}
