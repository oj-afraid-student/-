import { MemberGraphView } from '@/features/classroom/member-graph-view';
import { isSubject } from '@/shared/subjects';

export default async function StudentClassroomGraphPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ subject?: string | string[] }>;
}) {
  const { id } = await params;
  const { subject } = await searchParams;
  return (
    <MemberGraphView key={id} id={id} initialSubject={isSubject(subject) ? subject : 'MATH'} />
  );
}
