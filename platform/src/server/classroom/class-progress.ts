import 'server-only';
import type { CurrentUser, Subject } from '@/shared/contracts';
import type { ClassroomProgress } from '@/shared/contracts/classroom';
import { withTransaction } from '@/server/db';
import { buildClassroomProgress } from '@/server/progress/model';
import { readProgressRecords } from '@/server/progress/service';
import { requireManagedClassroom } from './service';

export async function getClassroomProgress(
  user: CurrentUser,
  id: string,
  subject: Subject,
): Promise<ClassroomProgress> {
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { id: classroomId, name, memberCount } = await requireManagedClassroom(client, user, id);
    const { units, attempts } = await readProgressRecords(client, { classroomId }, subject);
    return { classroomName: name, memberCount, ...buildClassroomProgress(units, attempts) };
  });
}
