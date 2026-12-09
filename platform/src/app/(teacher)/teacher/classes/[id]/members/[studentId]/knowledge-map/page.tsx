import { MemberGraphView } from '@/features/classroom/member-graph-view';
import { isSubject } from '@/shared/subjects';

export default async function TeacherMemberGraphPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; studentId: string }>;
  searchParams: Promise<{ subject?: string | string[] }>;
}) {
  const { id, studentId } = await params;
  const { subject } = await searchParams;
  return (
    <MemberGraphView
      key={id + '/' + studentId}
      id={id}
      studentId={studentId}
      initialSubject={isSubject(subject) ? subject : 'MATH'}
    />
  );
}
