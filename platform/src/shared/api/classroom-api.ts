import type {
  ClassroomDetail,
  ClassroomMemberProgress,
  ClassroomProgress,
  ClassroomSummary,
  ClassroomTaskReport,
  TeacherClassroom,
} from '@/shared/contracts/classroom';
import type { Subject } from '@/shared/contracts';
import type {
  MemberKnowledgeGraph,
  SaveMemberKnowledgeGraph,
} from '@/shared/contracts/member-graph';
import { request } from './client';

const api = '/api/v1';
const teacher = '/teacher/classrooms';
const student = '/me/classrooms';

function memberGraphPath(id: string, studentId?: string) {
  const classroomId = encodeURIComponent(id);
  return studentId
    ? `${teacher}/${classroomId}/members/${encodeURIComponent(studentId)}/knowledge-map`
    : `${student}/${classroomId}/knowledge-map`;
}

export const classroomApi = {
  memberGraph: (id: string, subject: Subject, signal: AbortSignal, studentId?: string) =>
    request<MemberKnowledgeGraph>(api, memberGraphPath(id, studentId) + `?subject=${subject}`, {
      signal,
    }),
  saveMemberGraph: (id: string, studentId: string, body: SaveMemberKnowledgeGraph) =>
    request<MemberKnowledgeGraph>(api, memberGraphPath(id, studentId), { method: 'POST', body }),
  listTeacher: (signal: AbortSignal) => request<TeacherClassroom[]>(api, teacher, { signal }),
  create: (name: string) =>
    request<TeacherClassroom>(api, teacher, { method: 'POST', body: { name } }),
  detail: (id: string, signal: AbortSignal) =>
    request<ClassroomDetail>(api, `${teacher}/${encodeURIComponent(id)}`, { signal }),
  classroomProgress: (id: string, subject: Subject, signal: AbortSignal) =>
    request<ClassroomProgress>(
      api,
      `${teacher}/${encodeURIComponent(id)}/progress?subject=${subject}`,
      { signal },
    ),
  memberProgress: (id: string, studentId: string, subject: Subject, signal: AbortSignal) =>
    request<ClassroomMemberProgress>(
      api,
      `${teacher}/${encodeURIComponent(id)}/members/${encodeURIComponent(studentId)}/progress?subject=${subject}`,
      { signal },
    ),
  remove: (id: string, studentId: string) =>
    request<{ success: boolean }>(api, `${teacher}/${encodeURIComponent(id)}/members/remove`, {
      method: 'POST',
      body: { studentId },
    }),
  taskReport: (id: string, taskId: string, signal: AbortSignal) =>
    request<ClassroomTaskReport>(
      api,
      `${teacher}/${encodeURIComponent(id)}/tasks/${encodeURIComponent(taskId)}`,
      { signal },
    ),
  listStudent: (signal: AbortSignal) => request<ClassroomSummary[]>(api, student, { signal }),
  join: (joinCode: string) =>
    request<Pick<ClassroomSummary, 'id' | 'name'>>(api, student, {
      method: 'POST',
      body: { joinCode },
    }),
};
