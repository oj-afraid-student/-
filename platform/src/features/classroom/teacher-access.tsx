'use client';
import { RoleAccess } from '@/features/auth/session';

export function TeacherAccess({ children }: { children: React.ReactNode }) {
  return <RoleAccess teacher>{children}</RoleAccess>;
}
