import type { NextRequest } from 'next/server';
import { buildPhysicsDirectory } from '@/features/knowledge-map/physics-directory';
import { listKnowledgeDetails } from '@/server/catalog/service';
import { success } from '@/server/http';
import { practiceResponse } from '@/server/practice/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return practiceResponse(request, async () =>
    success(buildPhysicsDirectory(await listKnowledgeDetails('PHYSICS'))),
  );
}
