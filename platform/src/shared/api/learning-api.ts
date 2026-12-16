import type {
  Credentials,
  CreatePracticeRequest,
  CurrentUser,
  HistoryPage,
  HistoryQuery,
  KnowledgeDetail,
  KnowledgeSummary,
  LearningDiagnosis,
  LogoutResult,
  Practice,
  PracticeRecommendation,
  PublicQuestion,
  StudentProgress,
  Subject,
  SubmissionDetail,
  SubmitPracticeRequest,
  SubmitPracticeResult,
} from '@/shared/contracts';
import type { GraphStructure } from '@/features/knowledge-map/graph-model';
import { MATH_TOPIC_PARAM } from '@/shared/math-topics';
import { PHYSICS_TOPIC_PARAM } from '@/shared/physics-topics';
import { request } from './client';
import { HINT_REQUEST_TIMEOUT_MS } from './timeouts';

export function createLearningApi(base = '/api/v1') {
  const get = <T>(path: string, signal?: AbortSignal) => request<T>(base, path, { signal });
  const post = <T>(path: string, body?: unknown) =>
    request<T>(base, path, { method: 'POST', body });
  const subjectQuery = (subject: Subject) => (subject === 'PHYSICS' ? '?subject=PHYSICS' : '');
  return {
    register: (credentials: Credentials) => post<CurrentUser>('/auth/register', credentials),
    login: (credentials: Credentials) => post<CurrentUser>('/auth/login', credentials),
    logout: () => post<LogoutResult>('/auth/logout'),
    me: (signal?: AbortSignal) => get<CurrentUser>('/auth/me', signal),
    knowledgePoints: (signal?: AbortSignal, subject: Subject = 'MATH') =>
      get<KnowledgeSummary[]>('/knowledge-points' + subjectQuery(subject), signal),
    knowledgePoint: (id: string, signal?: AbortSignal, subject: Subject = 'MATH') =>
      get<KnowledgeDetail>(
        `/knowledge-points/${encodeURIComponent(id)}` + subjectQuery(subject),
        signal,
      ),
    physicsGraphDirectory: (signal?: AbortSignal, id?: string) =>
      get<GraphStructure>(
        '/knowledge-map/physics' +
          (id ? '?' + new URLSearchParams({ [PHYSICS_TOPIC_PARAM]: id }) : ''),
        signal,
      ),
    mathGraphDirectory: (id: string, signal?: AbortSignal) =>
      get<GraphStructure>(
        '/knowledge-map/math?' + new URLSearchParams({ [MATH_TOPIC_PARAM]: id }),
        signal,
      ),
    publishedGraphQuestions: (signal?: AbortSignal, subject: Subject = 'MATH') =>
      get<PublicQuestion[]>('/knowledge-map/questions' + subjectQuery(subject), signal),
    createPractice: (selection: CreatePracticeRequest) => post<Practice>('/practices', selection),
    practice: (id: string, signal?: AbortSignal) =>
      get<Practice>(`/practices/${encodeURIComponent(id)}`, signal),
    submit: (id: string, answers: SubmitPracticeRequest) =>
      post<SubmitPracticeResult>(`/practices/${encodeURIComponent(id)}/submit`, answers),
    progress: (signal?: AbortSignal, subject: Subject = 'MATH') =>
      get<StudentProgress>('/me/progress' + subjectQuery(subject), signal),
    recommendations: (subject: Subject, signal?: AbortSignal) =>
      get<PracticeRecommendation[]>('/me/progress/recommendations' + subjectQuery(subject), signal),
    diagnoseLearning: (subject: Subject) =>
      request<LearningDiagnosis>(base, '/me/progress/diagnosis' + subjectQuery(subject), {
        method: 'POST',
        timeoutMs: HINT_REQUEST_TIMEOUT_MS,
      }),
    history: ({ page = 1, pageSize = 20, subject }: HistoryQuery = {}, signal?: AbortSignal) =>
      get<HistoryPage>(
        `/me/submissions?page=${page}&pageSize=${pageSize}${subject === 'PHYSICS' ? '&subject=PHYSICS' : ''}`,
        signal,
      ),
    submission: (id: string, signal?: AbortSignal) =>
      get<SubmissionDetail>(`/me/submissions/${encodeURIComponent(id)}`, signal),
  };
}

export type LearningApi = ReturnType<typeof createLearningApi>;
