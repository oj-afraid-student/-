import type { NextRequest } from 'next/server';
import { buildCatalogDirectory } from '@/features/knowledge-map/physics-directory';
import { listKnowledgeDetails } from '@/server/catalog/service';
import { success } from '@/server/http';
import { practiceResponse } from '@/server/practice/request';
import { missing } from '@/server/practice/rules';
import { findMathTopic, MATH_TOPIC_PARAM } from '@/shared/math-topics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return practiceResponse(request, async () => {
    const topic = findMathTopic(request.nextUrl.searchParams.get(MATH_TOPIC_PARAM)) ?? missing();
    const units = (await listKnowledgeDetails('MATH')).filter((unit) =>
      topic.unitIds.includes(unit.id),
    );
    return success(buildCatalogDirectory(units, topic.title, '/learn/'));
  }, [MATH_TOPIC_PARAM]);
}
