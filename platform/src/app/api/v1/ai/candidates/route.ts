import type { NextRequest } from 'next/server';
import { listKnowledgeDetails } from '@/server/catalog/service';
import { candidateScopes } from '@/server/ai/scope';
import { generateCandidate } from '@/server/ai/learning';
import { success } from '@/server/http';
import { practiceResponse, readJson, subjectQuery } from '@/server/practice/request';

export async function POST(request: NextRequest) {
  return practiceResponse(request, async () =>
    success(await generateCandidate(await readJson(request))),
  );
}

export async function GET(request: NextRequest) {
  return practiceResponse(request, async () => {
    if (subjectQuery(request.nextUrl.searchParams) === 'PHYSICS') {
      const units = await listKnowledgeDetails('PHYSICS');
      return success(
        units.map(({ id, title, sections }) => ({
          id,
          title,
          points: sections.map((point) => ({ id: point.id, title: point.title, preview: false })),
        })),
      );
    }
    return success(await candidateScopes());
  }, ['subject']);
}
