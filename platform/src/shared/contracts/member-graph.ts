import type { GraphNode } from '@/features/knowledge-map/graph-model';
import type { Subject } from './learning';
import type { ProgressCounts } from './progress';

export type EditableGraphNode = Pick<GraphNode, 'id' | 'label' | 'parentId'>;

export interface MemberKnowledgeGraph {
  classroomName: string;
  studentName: string;
  subject: Subject;
  revision: number;
  needsReview: boolean;
  nodes: GraphNode[];
  knowledgeProgress: Record<string, ProgressCounts>;
}

export interface SaveMemberKnowledgeGraph {
  subject: Subject;
  expectedRevision: number;
  nodes: EditableGraphNode[];
}
