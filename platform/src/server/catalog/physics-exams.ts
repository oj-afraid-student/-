import 'server-only';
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
