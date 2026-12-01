import type { Subject } from '@/shared/contracts';

export function isSubject(value: unknown): value is Subject {
  return value === 'MATH' || value === 'PHYSICS';
}

export function subjectPath(subject: Subject, path: string): string {
  return subject === 'PHYSICS' ? '/physics' + path : path;
}
