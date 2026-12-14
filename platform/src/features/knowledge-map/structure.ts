import { request } from '@/shared/api/client';
import type { LearningApi } from '@/shared/api/learning-api';
import type { Subject } from '@/shared/contracts';
import { SOLID_GEOMETRY, type MathTopic } from '@/shared/math-topics';
import { withPublishedQuestions, type GraphStructure } from './graph-model';

export async function loadGraphStructure(
  api: LearningApi,
  signal: AbortSignal,
  subject: Subject,
  mathTopic?: MathTopic,
): Promise<GraphStructure> {
  const [directory, questions] = await Promise.all([
    subject === 'PHYSICS'
      ? api.physicsGraphDirectory(signal)
      : mathTopic && mathTopic.id !== SOLID_GEOMETRY
        ? api.mathGraphDirectory(mathTopic.id, signal)
        : request<GraphStructure>('', '/content/geometry-knowledge-map.json', { signal }),
    api.publishedGraphQuestions(signal, subject),
  ]);
  return withPublishedQuestions(
    directory,
    mathTopic
      ? questions.filter((question) =>
          question.unitIds.some((id) => mathTopic.unitIds.includes(id)),
        )
      : questions,
  );
}
