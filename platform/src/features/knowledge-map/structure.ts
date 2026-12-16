import { request } from '@/shared/api/client';
import type { LearningApi } from '@/shared/api/learning-api';
import type { Subject } from '@/shared/contracts';
import { SOLID_GEOMETRY, type MathTopic } from '@/shared/math-topics';
import { MOMENTUM_TOPIC, type PhysicsTopic } from '@/shared/physics-topics';
import { withPublishedQuestions, type GraphStructure } from './graph-model';

export async function loadGraphStructure(
  api: LearningApi,
  signal: AbortSignal,
  subject: Subject,
  mathTopic?: MathTopic,
  physicsTopic?: PhysicsTopic,
): Promise<GraphStructure> {
  if (subject === 'PHYSICS' && physicsTopic && physicsTopic.id !== MOMENTUM_TOPIC) {
    return api.physicsGraphDirectory(signal, physicsTopic.id);
  }
  const [directory, questions] = await Promise.all([
    subject === 'PHYSICS'
      ? api.physicsGraphDirectory(signal, physicsTopic?.id)
      : mathTopic && mathTopic.id !== SOLID_GEOMETRY
        ? api.mathGraphDirectory(mathTopic.id, signal)
        : request<GraphStructure>('', '/content/geometry-knowledge-map.json', { signal }),
    api.publishedGraphQuestions(signal, subject),
  ]);
  const topic = physicsTopic ?? mathTopic;
  return withPublishedQuestions(
    directory,
    topic
      ? questions.filter((question) => question.unitIds.some((id) => topic.unitIds.includes(id)))
      : questions,
  );
}
