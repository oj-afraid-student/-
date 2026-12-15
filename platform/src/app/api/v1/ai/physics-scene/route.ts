import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { practiceResponse, readJson } from '@/server/practice/request';
import { ApiError, success } from '@/server/http';
import { logAi, withAiTrace } from '@/server/ai/trace';
import { photoSchema, problemSchema } from '@/shared/study-contract';
import { generatePhysicsScene } from '@/server/ai/physics-scene';
import { simulatePhysicsScene } from '@/server/physics/sim-client';

const requestSchema = z
  .object({
    problem: problemSchema.extend({ text: z.string().trim().max(10000) }),
    photo: photoSchema.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.problem.text || v.photo));

export async function POST(request: NextRequest) {
  return withAiTrace(request, async () => {
    const start = Date.now();
    const response = await practiceResponse(request, async () => {
      const parsed = requestSchema.safeParse(await readJson(request));
      if (!parsed.success) {
        throw new ApiError('VALIDATION_ERROR', 400, '请先核对物理题干与条件后再生成仿真场景。');
      }
      const generated = await generatePhysicsScene(parsed.data.problem, parsed.data.photo);
      const simulation = await simulatePhysicsScene(generated.spec);
      const outcome = generated.spec.partial
        ? 'partial'
        : generated.spec.preview || generated.spec.symbols?.length
          ? 'illustrative'
          : 'complete';
      logAi('physics-scene.simulation', {
        kind: generated.spec.mechanism?.kind ?? generated.spec.templateId,
        outcome,
        frames: simulation.frames.length,
      });
      return success({
        outcome,
        spec: generated.spec,
        recognizedText: generated.recognizedText,
        source: generated.source,
        verification: generated.verification,
        simulation,
      });
    });
    logAi('physics-scene.response', {
      status: response.status,
      elapsedMs: Date.now() - start,
    });
    return response;
  });
}
