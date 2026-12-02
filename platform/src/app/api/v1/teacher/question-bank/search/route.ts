import type { NextRequest } from 'next/server';
import { practiceResponse, readJson } from '@/server/practice/request';
import { success } from '@/server/http';
import { searchQuestions } from '@/server/classroom/question-search';
export async function POST(request: NextRequest) {
  return practiceResponse(request, async (u) =>
    success(await searchQuestions(u, await readJson(request))),
  );
}
