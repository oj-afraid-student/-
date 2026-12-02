import type { NextRequest } from 'next/server';
import { success } from '@/server/http';
import { practiceResponse, readJson } from '@/server/practice/request';
import { listTeacherClassrooms, createClassroom } from '@/server/classroom/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return practiceResponse(request, async (user) => success(await listTeacherClassrooms(user)));
}
export async function POST(request: NextRequest) {
  return practiceResponse(request, async (user) =>
    success(await createClassroom(user, await readJson(request)), 201),
  );
}
