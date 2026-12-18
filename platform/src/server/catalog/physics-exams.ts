import 'server-only';
import { buildPhysicsDirectory } from '@/features/knowledge-map/physics-directory';
import { withPublishedQuestions } from '@/features/knowledge-map/graph-model';
import type { PublicQuestion } from '@/shared/contracts';
import type { PhysicsTopic } from '@/shared/physics-topics';

export function physicsGraph(
  units: Parameters<typeof buildPhysicsDirectory>[0],
  topic: PhysicsTopic,
  questions: PublicQuestion[],
) {
  return withPublishedQuestions(
    buildPhysicsDirectory(units, topic),
    questions.filter((q) => q.unitIds.some((id) => topic.unitIds.includes(id))),
  );
}
