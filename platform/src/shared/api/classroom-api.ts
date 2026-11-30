import type {
  ClassroomDetail,
  ClassroomMemberProgress,
  ClassroomSummary,
  ClassroomTaskReport,
  TeacherClassroom,
} from '@/shared/contracts/classroom';
import { request } from './client';

const api = '/api/v1';
const teacher = '/teacher/classrooms';
const student = '/me/classrooms';

export const classroomApi = {
  listTeacher: (signal: AbortSignal) => request<TeacherClassroom[]>(api, teacher, { signal }),
  create: (name: string) =>
    request<TeacherClassroom>(api, teacher, { method: 'POST', body: { name } }),
  detail: (id: string, signal: AbortSignal) =>
    request<ClassroomDetail>(api, `${teacher}/${encodeURIComponent(id)}`, { signal }),
  memberProgress: (id: string, studentId: string, signal: AbortSignal) =>
    request<ClassroomMemberProgress>(
      api,
      `${teacher}/${encodeURIComponent(id)}/members/${encodeURIComponent(studentId)}/progress`,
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
