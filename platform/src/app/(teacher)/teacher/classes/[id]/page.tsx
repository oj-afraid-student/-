import { TeacherClassroomView } from '@/features/classroom/classroom-views';

export default async function TeacherClassroomPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <TeacherClassroomView id={(await params).id} />;
}
