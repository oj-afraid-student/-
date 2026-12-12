import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { practiceResponse, readJson } from '@/server/practice/request';
import { ApiError, success } from '@/server/http';
import { applyPhysicsParameters, physicsSceneSchema } from '@/features/physics/scene-spec';
import { checkPhysicsSimHealth, simulatePhysicsScene } from '@/server/physics/sim-client';

const simulateRequestSchema = z
  .object({
    spec: physicsSceneSchema,
    overrides: z.record(z.string(), z.number().finite()).optional(),
  })
  .strict();

export async function GET(request: NextRequest) {
  return practiceResponse(request, async () => {
    const health = await checkPhysicsSimHealth();
    return success(health);
  });
}

export async function POST(request: NextRequest) {
  return practiceResponse(request, async () => {
    const parsed = simulateRequestSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      throw new ApiError('VALIDATION_ERROR', 400, '物理仿真参数格式有误，请检查后重试。');
    }
    const spec = parsed.data.overrides
      ? applyPhysicsParameters(parsed.data.spec, parsed.data.overrides)
      : parsed.data.spec;
    const simulation = await simulatePhysicsScene(spec);
    return success({ spec, simulation });
  });
}
