import type { NextRequest } from 'next/server';
import { success } from '@/server/http';
import { practiceResponse, readJson } from '@/server/practice/request';
import { removeClassroomMember } from '@/server/classroom/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return practiceResponse(request, async (user) =>
    success(await removeClassroomMember(user, (await params).id, await readJson(request))),
  );
}
