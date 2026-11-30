import type { NextRequest } from 'next/server';
import { success } from '@/server/http';
import { practiceResponse } from '@/server/practice/request';
import { getClassroomDetail } from '@/server/classroom/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return practiceResponse(request, async (user) =>
    success(await getClassroomDetail(user, (await params).id)),
  );
}
