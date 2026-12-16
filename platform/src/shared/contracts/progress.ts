import type { PublicQuestion } from './learning';

export interface ProgressCounts {
  attemptCount: number;
  gradedCount: number;
  correctCount: number;
  accuracy: number | null;
}

export interface KnowledgeProgress extends ProgressCounts {
  id: string;
  title: string;
  unitId: string | null;
  unitTitle: string | null;
  status: 'NO_ATTEMPTS' | 'INSUFFICIENT_EVIDENCE' | 'ENOUGH_EVIDENCE';
  latestSubmissionId: string | null;
}

export type ProgressOverview = Omit<StudentProgress, 'points'> & {
  points: Omit<KnowledgeProgress, 'latestSubmissionId'>[];
};

export interface StudentProgress {
  submissionCount: number;
  minimumGradedCount: number;
  overall: ProgressCounts;
  points: KnowledgeProgress[];
}

export interface ProgressEvidence {
  id: string;
  title: string;
  accuracy: number;
  gradedCount: number;
  correctCount: number;
  insufficientEvidence: boolean;
}

export interface PracticeRecommendation {
  question: PublicQuestion;
  evidence: ProgressEvidence;
}

export interface LearningDiagnosis {
  overall: ProgressCounts;
  minimumGradedCount: number;
  summary: string;
  suggestions: {
    evidence: ProgressEvidence;
    study: string;
    practice: string;
  }[];
}
