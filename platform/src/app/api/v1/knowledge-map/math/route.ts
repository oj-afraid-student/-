import type { NextRequest } from 'next/server';
import { readMathGraphDirectory } from '@/server/catalog/math-graph';
import { success } from '@/server/http';
import { practiceResponse } from '@/server/practice/request';
import { missing } from '@/server/practice/rules';
import { findMathTopic, MATH_TOPIC_PARAM } from '@/shared/math-topics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return practiceResponse(request, async () => {
    const topic = findMathTopic(request.nextUrl.searchParams.get(MATH_TOPIC_PARAM)) ?? missing();
    return success(await readMathGraphDirectory(topic));
  }, [MATH_TOPIC_PARAM]);
}
