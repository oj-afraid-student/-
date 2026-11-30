'use client';

import Link from 'next/link';
import { useSession } from '@/features/auth/session';
import { EmptyState } from '@/shared/ui/common';

export function TeacherAccess({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  if (user?.role !== 'TEACHER') {
    return (
      <EmptyState title="教师工作台仅对教师开放">
        <Link className="btn" href="/learn">
          返回学习空间
        </Link>
      </EmptyState>
    );
  }
  return children;
}
