import type { NextRequest } from 'next/server';
import { physicsGraph } from '@/server/catalog/physics-exams';
import { listKnowledgeDetails, listPublishedQuestions } from '@/server/catalog/service';
import { ApiError, success } from '@/server/http';
import { practiceResponse } from '@/server/practice/request';
import { findPhysicsTopic, MOMENTUM_TOPIC, PHYSICS_TOPIC_PARAM } from '@/shared/physics-topics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return practiceResponse(request, async () => {
    const values = request.nextUrl.searchParams.getAll(PHYSICS_TOPIC_PARAM);
    const topic = values.length <= 1 ? findPhysicsTopic(values[0] ?? MOMENTUM_TOPIC) : undefined;
    if (!topic) throw new ApiError('VALIDATION_ERROR', 400, '请选择有效的物理专题。');
    const [units, questions] = await Promise.all([
      listKnowledgeDetails('PHYSICS'),
      listPublishedQuestions('PHYSICS'),
    ]);
    return success(physicsGraph(units, topic, questions));
  }, [PHYSICS_TOPIC_PARAM]);
}
