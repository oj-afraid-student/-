import 'server-only';
import { buildCatalogDirectory } from '@/features/knowledge-map/physics-directory';
import type { MathTopic } from '@/shared/math-topics';
import { listKnowledgeDetails } from './service';

export async function readMathGraphDirectory(topic: MathTopic) {
  const units = (await listKnowledgeDetails('MATH')).filter((unit) =>
    topic.unitIds.includes(unit.id),
  );
  return buildCatalogDirectory(units, topic.title, '/learn/');
}
