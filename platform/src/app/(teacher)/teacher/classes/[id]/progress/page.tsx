import { ClassroomProgressView } from '@/features/classroom/classroom-progress-view';
import { isSubject } from '@/shared/subjects';

export default async function ClassroomProgressPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ subject?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const subject = isSubject(query.subject) ? query.subject : 'MATH';
  return <ClassroomProgressView key={`${id}/${subject}`} id={id} subject={subject} />;
}
