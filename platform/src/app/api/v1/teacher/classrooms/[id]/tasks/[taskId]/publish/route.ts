import type { NextRequest } from 'next/server';
import { success } from '@/server/http';
import { practiceResponse, readJson } from '@/server/practice/request';
import { publishTask } from '@/server/classroom/tasks';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; taskId: string }> },
) {
  const p = await context.params;
  return practiceResponse(request, async (user) =>
    success(await publishTask(user, p.id, p.taskId, await readJson(request))),
  );
}
