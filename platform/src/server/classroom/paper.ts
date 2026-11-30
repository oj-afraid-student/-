import 'server-only';
import type { CurrentUser } from '@/shared/contracts';
import type { TaskPaper } from '@/shared/contracts/paper';
import { ApiError } from '@/server/http';
import { readDraft } from './tasks';
export async function taskPaper(
  user: CurrentUser,
  classId: string,
  taskId: string,
  edition: string,
): Promise<TaskPaper> {
  if (edition !== 'student' && edition !== 'analysis')
    throw new ApiError('VALIDATION_ERROR', 400, '试卷版本不存在。');
  const draft = await readDraft(user, classId, taskId);
  return {
    id: draft.id,
    title: draft.title,
    publishedAt: draft.publishedAt,
    edition,
    questions: draft.questions.map((q) => ({
      question: q.question,
      ...(edition === 'analysis' ? { reference: q.reference } : {}),
    })),
  };
}
