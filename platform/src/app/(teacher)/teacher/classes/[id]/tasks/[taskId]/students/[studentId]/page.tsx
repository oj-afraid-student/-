import { StudentSubmissionView } from '@/features/classroom/student-submission-view';
export default async function Page({
  params,
}: {
  params: Promise<{ id: string; taskId: string; studentId: string }>;
}) {
  const p = await params;
  return <StudentSubmissionView classId={p.id} taskId={p.taskId} studentId={p.studentId} />;
}
