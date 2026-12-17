import { generateDrawing } from '@/server/ai/physics-drawing';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { practiceResponse, readJson } from '@/server/practice/request';
import { ApiError, success } from '@/server/http';
import { problemSchema, photoSchema } from '@/shared/study-contract';
const input = z.object({ problem: problemSchema, photo: photoSchema.optional() }).strict();
export async function POST(request: NextRequest) {
  return practiceResponse(request, async () => {
    const parsed = input.safeParse(await readJson(request));
    if (!parsed.success) throw new ApiError('VALIDATION_ERROR', 400, '请先核对题目和分问。');
    return success(await generateDrawing(parsed.data.problem, parsed.data.photo));
  });
}
