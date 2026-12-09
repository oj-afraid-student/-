import type { NextRequest } from 'next/server';
import { getTeacherMemberGraph, saveTeacherMemberGraph } from '@/server/classroom/member-graph';
import { success } from '@/server/http';
import { practiceResponse, readJson, subjectQuery } from '@/server/practice/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string; studentId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  return practiceResponse(
    request,
    async (user) => {
      const { id, studentId } = await params;
      const subject = subjectQuery(request.nextUrl.searchParams) ?? 'MATH';
      return success(await getTeacherMemberGraph(user, id, studentId, subject));
    },
    ['subject'],
  );
}

export async function POST(request: NextRequest, { params }: Params) {
  return practiceResponse(request, async (user) => {
    const { id, studentId } = await params;
    return success(await saveTeacherMemberGraph(user, id, studentId, await readJson(request)));
  });
}
