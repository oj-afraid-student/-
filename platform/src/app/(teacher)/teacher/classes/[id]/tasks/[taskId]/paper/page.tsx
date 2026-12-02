import { TaskPaperView } from '@/features/classroom/task-paper-view';
export default async function Page({
  params,
}: {
  params: Promise<{ id: string; taskId: string }>;
}) {
  const p = await params;
  return <TaskPaperView classId={p.id} taskId={p.taskId} />;
}
