'use client';

import { SimulationTask } from './simulation-task';
import type { Subject } from '@/shared/contracts';
import type { CandidateDiagram } from '@/shared/candidate-diagram';
import type { StudyGuidance, StudyProblem } from '@/shared/study-contract';
import type { requestKnowledgeTags } from '@/shared/api/knowledge-tags';

export const STUDY_KNOWLEDGE_ANCHOR = 'study-knowledge-title';

export interface StudyKnowledgeSelection {
  result: Awaited<ReturnType<typeof requestKnowledgeTags>>;
  selected: string[];
}

interface StudyReturnDraft {
  text: string;
  photo: string;
  photoName: string;
  fullPhoto?: string;
  croppedPhoto?: string;
  problem: StudyProblem;
  selectedQuestion: number;
  answers: Record<number, string>;
  followup: string;
  guidance: StudyGuidance | null;
  redrawn: { diagram: CandidateDiagram; photo: string } | null;
  knowledge?: StudyKnowledgeSelection;
  anchorTop?: number;
}

// A new recognition creates a new problem object. Editing an answer keeps that identity.
const drafts = new Map<
  string,
  { userId: string; draft: StudyReturnDraft; subject: Subject; simulation: SimulationTask }
>();

export function clearStudyReturns() {
  for (const item of drafts.values()) item.simulation.cancel();
  drafts.clear();
}

export function saveStudyReturn(
  userId: string,
  draft: StudyReturnDraft,
  subject: Subject = 'MATH',
) {
  for (const [id, item] of drafts) {
    if (
      item.userId === userId &&
      item.subject === subject &&
      item.draft.problem === draft.problem
    ) {
      item.draft = draft;
      drafts.delete(id);
      drafts.set(id, item);
      return id;
    }
  }
  // Bound retained photos and scene data without evicting in-flight work.
  for (const [id, item] of drafts) {
    if (drafts.size < 6) break;
    if (item.simulation.snapshot() !== 'running') drafts.delete(id);
  }
  const id = crypto.randomUUID();
  drafts.set(id, { userId, subject, draft, simulation: new SimulationTask() });
  return id;
}

export function studySession(userId: string | undefined, id: string | null, subject: Subject) {
  const item = id ? drafts.get(id) : undefined;
  return item && item.userId === userId && item.subject === subject ? item : undefined;
}
export function readStudyReturn(
  userId: string | undefined,
  id: string | null,
  subject: Subject = 'MATH',
) {
  return studySession(userId, id, subject)?.draft;
}

export function studyLabInput(userId: string | undefined, returnId: string, subject: Subject) {
  const item = studySession(userId, returnId, subject);
  if (!item) return;
  const { problem, photo, selectedQuestion: question, answers, guidance } = item.draft;
  return {
    problem,
    photo: photo || undefined,
    studyContext: {
      returnId,
      question,
      progress: answers[question] || '',
      hint: guidance?.hint || '',
      simulation: item.simulation,
    },
  };
}
