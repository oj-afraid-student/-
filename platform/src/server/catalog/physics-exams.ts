import 'server-only';
import { buildPhysicsDirectory } from '@/features/knowledge-map/physics-directory';
import type { GraphStructure } from '@/features/knowledge-map/graph-model';
import { MOMENTUM_TOPIC, type PhysicsTopic } from '@/shared/physics-topics';
import entries from '../../../fixtures/server/physics-exam-index.json' with { type: 'json' };
import originals from '../../../fixtures/server/physics-exam-originals.json' with { type: 'json' };
import units from '../../../fixtures/server/physics-topic-units.json' with { type: 'json' };

export const physicsExamEntries = entries;
export const physicsExamUnits = units;
const originalsById = new Map(originals.map(({ id, stem }) => [id, stem]));

export function getPhysicsExam(id: string) {
  const entry = entries.find((record) => record.id === id);
  const stem = originalsById.get(id);
  if (!entry || !stem) return undefined;
  const unit = units.find((record) => record.id === entry.unitId);
  const point = unit?.sections.find((record) => record.id === entry.knowledgeId);
  if (!unit || !point) return undefined;
  return { ...entry, stem, point: point.title, unit: unit.title };
}

// Return only the selected topic's public stems. Exams are read-only, outside the graded bank.
export function physicsGraph(
  units: Parameters<typeof buildPhysicsDirectory>[0],
  topic: PhysicsTopic,
): GraphStructure {
  const directory = buildPhysicsDirectory(units, topic);
  if (topic.id === MOMENTUM_TOPIC) return directory;
  const questions = entries
    .filter((entry) => entry.topicId === topic.id)
    .map((entry) => {
      const stem = originalsById.get(entry.id);
      if (!stem) throw new Error('缺少物理真题题干 ' + entry.id);
      return {
        id: entry.id,
        title: entry.year + '年 ' + entry.paper + ' · 第 ' + entry.number + ' 题',
        examType: entry.type,
        stem,
        unitIds: [entry.unitId],
        knowledgeIds: [entry.knowledgeId],
        figures: [],
        readingOnly: true,
        needsReview: false,
        version: 1,
      };
    });
  return { ...directory, questions };
}
