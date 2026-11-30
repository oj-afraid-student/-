import type { NextRequest } from 'next/server';
import { success } from '@/server/http';
import { practiceResponse, readJson } from '@/server/practice/request';
import { joinClassroom, listStudentClassrooms } from '@/server/classroom/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return practiceResponse(request, async (user) => success(await listStudentClassrooms(user)));
}
export async function POST(request: NextRequest) {
  return practiceResponse(request, async (user) =>
    success(await joinClassroom(user, await readJson(request))),
  );
}
