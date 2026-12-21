import { AppShell } from '@/shared/ui/app-shell';
import { RequireUser, StudentAccess } from '@/features/auth/session';
export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireUser>
      <StudentAccess>
        <AppShell>{children}</AppShell>
      </StudentAccess>
    </RequireUser>
  );
}
