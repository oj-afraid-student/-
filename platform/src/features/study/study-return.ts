'use client';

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

// Keep one same-tab snapshot when leaving the study page, scoped to the signed-in user.
let pendingReturn:
  { id: string; userId: string; draft: StudyReturnDraft; subject: Subject } | undefined;

export function saveStudyReturn(
  userId: string,
  draft: StudyReturnDraft,
  subject: Subject = 'MATH',
) {
  const id = crypto.randomUUID();
  pendingReturn = { id, userId, draft, subject };
  return id;
}

export function readStudyReturn(
  userId: string | undefined,
  id: string | null,
  subject: Subject = 'MATH',
) {
  return pendingReturn?.id === id &&
    pendingReturn.userId === userId &&
    pendingReturn.subject === subject
    ? pendingReturn.draft
    : undefined;
}
