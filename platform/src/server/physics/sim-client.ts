import 'server-only';
import type { PhysicsSceneSpec, SimulationResult } from '@/features/physics/scene-spec';
import { runWebSimulation } from '@/features/physics/web-simulator';

export async function checkPhysicsSimHealth(): Promise<{
  available: boolean;
  engine: 'sapien+viser' | 'web-fallback';
  viserUrl: string | null;
  viserVersion?: string;
}> {
  return { available: false, engine: 'web-fallback', viserUrl: null };
}

export async function simulatePhysicsScene(spec: PhysicsSceneSpec): Promise<SimulationResult> {
  return runWebSimulation(spec);
}
