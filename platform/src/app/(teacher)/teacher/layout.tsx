import { RequireUser } from '@/features/auth/session';
import { TeacherAccess } from '@/features/classroom/teacher-access';

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireUser>
      <TeacherAccess>{children}</TeacherAccess>
    </RequireUser>
  );
}
