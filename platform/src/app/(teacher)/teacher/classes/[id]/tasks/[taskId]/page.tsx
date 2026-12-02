import { TaskReportView } from '@/features/classroom/task-report-view';

export default async function TaskReportPage({
  params,
}: {
  params: Promise<{ id: string; taskId: string }>;
}) {
  const { id, taskId } = await params;
  return <TaskReportView id={id} taskId={taskId} />;
}
