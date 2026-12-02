import type { PublicQuestion } from './learning';
export interface BankEntry {
  versionId: string;
  question: PublicQuestion;
  reference: { answerText: string; explanation: string };
  subject?: string;
}
export interface BankFilter {
  subject: string;
  unitId: string;
  knowledgeId: string;
  keyword: string;
  type: string;
  difficulty: string;
  page: number;
  pageSize: number;
}
export interface BankPage {
  items: BankEntry[];
  total: number;
  page: number;
  pageSize: number;
}
export interface BankUnit {
  id: string;
  title: string;
  points: { id: string; title: string }[];
}
export interface TaskPaper {
  id: string;
  title: string;
  publishedAt: string | null;
  edition: 'student' | 'analysis';
  questions: {
    question: PublicQuestion;
    reference?: { answerText: string; explanation: string };
  }[];
}
