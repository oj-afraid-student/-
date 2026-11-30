import type { NextRequest } from 'next/server';
import { success } from '@/server/http';
import { practiceResponse } from '@/server/practice/request';
import { startTask } from '@/server/classroom/tasks';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  const p = await context.params;
  return practiceResponse(request, async (user) => success(await startTask(user, p.taskId)));
}
