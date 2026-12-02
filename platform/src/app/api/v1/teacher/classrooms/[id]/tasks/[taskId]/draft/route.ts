import type { NextRequest } from 'next/server';
import { success } from '@/server/http';
import { practiceResponse, readJson } from '@/server/practice/request';
import { readDraft, saveDraft } from '@/server/classroom/tasks';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; taskId: string }> },
) {
  const p = await context.params;
  return practiceResponse(request, async (user) => success(await readDraft(user, p.id, p.taskId)));
}
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; taskId: string }> },
) {
  const p = await context.params;
  return practiceResponse(request, async (user) =>
    success(await saveDraft(user, p.id, p.taskId, await readJson(request))),
  );
}
