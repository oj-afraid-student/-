import type { NextRequest } from 'next/server';
import { listPublishedQuestions } from '@/server/catalog/service';
import { success } from '@/server/http';
import { practiceResponse, subjectQuery } from '@/server/practice/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return practiceResponse(
    request,
    async () => success(await listPublishedQuestions(subjectQuery(request.nextUrl.searchParams))),
    ['subject'],
  );
}
