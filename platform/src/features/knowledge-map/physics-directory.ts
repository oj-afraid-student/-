import type { KnowledgeDetail } from '@/shared/contracts';
import { findPhysicsTopic, MOMENTUM_TOPIC, type PhysicsTopic } from '@/shared/physics-topics';
import type { GraphNode, GraphStructure } from './graph-model';

type DirectoryUnit = Pick<
  KnowledgeDetail,
  'id' | 'title' | 'summary' | 'order' | 'extension' | 'knowledgeIds' | 'sections' | 'figures'
>;

export function buildPhysicsDirectory(
  units: readonly DirectoryUnit[],
  topic?: PhysicsTopic,
): GraphStructure {
  const momentum = findPhysicsTopic(MOMENTUM_TOPIC)!;
  const selected =
    topic ?? (units.every((unit) => momentum.unitIds.includes(unit.id)) ? momentum : undefined);
  const selectedUnits = topic ? units.filter((unit) => topic.unitIds.includes(unit.id)) : units;
  return buildCatalogDirectory(
    selectedUnits,
    selected?.title ?? '高中物理',
    '/physics/learn/',
    selected?.summary ??
      (topic ? selectedUnits.map((unit) => unit.title).join('、') + '。' : undefined),
  );
}

export function buildCatalogDirectory(
  units: readonly DirectoryUnit[],
  title: string,
  learnPath: string,
  summary?: string,
): GraphStructure {
  if (!units.length) return { nodes: [], placeholder: false };
  const nodes: GraphNode[] = [
    {
      id: 'overview',
      label: title,
      parentId: null,
      kind: 'overview',
      summary,
    },
  ];
  const groups = [
    { id: 'core', label: '基础单元', extension: false },
    { id: 'extension', label: '拓展单元', extension: true },
  ];
  const ordered = [...units].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  for (const group of groups) {
    const children = ordered.filter((unit) => !!unit.extension === group.extension);
    if (!children.length) continue;
    nodes.push({ id: group.id, label: group.label, parentId: 'overview', kind: 'group' });
    for (const unit of children) {
      const detailHref = learnPath + encodeURIComponent(unit.id);
      const unitId = 'unit:' + unit.id;
      nodes.push({
        id: unitId,
        label: unit.sections.some((section) => section.title === unit.title)
          ? `${unit.title}（单元）`
          : unit.title,
        code: unit.id,
        parentId: group.id,
        kind: 'unit',
        summary: unit.summary,
        figures: unit.figures,
        knowledgeIds: unit.knowledgeIds,
        detailHref,
      });
      for (const section of unit.sections) {
        nodes.push({
          id: 'point:' + section.id,
          code: section.id,
          label: section.title,
          parentId: unitId,
          kind: 'point',
          paragraphs: section.paragraphs,
          figures: unit.figures,
          knowledgeIds: [section.id],
          detailHref: detailHref + '#section-' + encodeURIComponent(section.id),
        });
      }
    }
  }
  return { nodes, placeholder: false };
}
