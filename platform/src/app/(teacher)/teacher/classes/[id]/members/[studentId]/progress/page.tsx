import { MemberProgressView } from '@/features/classroom/member-progress-view';

export default async function MemberProgressPage({
  params,
}: {
  params: Promise<{ id: string; studentId: string }>;
}) {
  const { id, studentId } = await params;
  return <MemberProgressView key={`${id}/${studentId}`} id={id} studentId={studentId} />;
}
