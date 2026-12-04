import { request } from '@/shared/api/client';
import type { LearningApi } from '@/shared/api/learning-api';
import type { Subject } from '@/shared/contracts';
import { withPublishedQuestions, type GraphStructure } from './graph-model';

export async function loadGraphStructure(
  api: LearningApi,
  signal: AbortSignal,
  subject: Subject,
): Promise<GraphStructure> {
  const [directory, questions] = await Promise.all([
    subject === 'PHYSICS'
      ? api.physicsGraphDirectory(signal)
      : request<GraphStructure>('', '/content/geometry-knowledge-map.json', { signal }),
    api.publishedGraphQuestions(signal, subject),
  ]);
  return withPublishedQuestions(directory, questions);
}
