import { MemberProgressView } from '@/features/classroom/member-progress-view';
import { isSubject } from '@/shared/subjects';

export default async function MemberProgressPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; studentId: string }>;
  searchParams: Promise<{ subject?: string | string[] }>;
}) {
  const [{ id, studentId }, query] = await Promise.all([params, searchParams]);
  const subject = isSubject(query.subject) ? query.subject : 'MATH';
  return (
    <MemberProgressView
      key={`${id}/${studentId}/${subject}`}
      id={id}
      studentId={studentId}
      subject={subject}
    />
  );
}
