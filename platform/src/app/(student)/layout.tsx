import { RequireUser, StudentAccess } from '@/features/auth/session';
export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireUser>
      <StudentAccess>{children}</StudentAccess>
    </RequireUser>
  );
}
