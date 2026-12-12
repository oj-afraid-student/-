import 'server-only';
import type { PhysicsSceneSpec, SimulationResult } from '@/features/physics/scene-spec';
import { runWebSimulation } from '@/features/physics/web-simulator';

const DEFAULT_SIM_URL = 'http://127.0.0.1:8765';

function simBaseUrl(): string {
  return (process.env.ZHIXU_PHYSICS_SIM_URL || DEFAULT_SIM_URL).replace(/\/$/, '');
}

export async function checkPhysicsSimHealth(): Promise<{
  available: boolean;
  engine: 'sapien+viser' | 'web-fallback';
  viserUrl: string | null;
  viserVersion?: string;
}> {
  try {
    const res = await fetch(`${simBaseUrl()}/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return { available: false, engine: 'web-fallback', viserUrl: null };
    const data = (await res.json()) as {
      ok?: boolean;
      viserUrl?: string;
      viserVersion?: string;
    };
    if (data.ok && typeof data.viserUrl === 'string') {
      return {
        available: true,
        engine: 'sapien+viser',
        viserUrl: data.viserUrl,
        viserVersion: data.viserVersion,
      };
    }
  } catch {
    // Local SAPIEN + Viser sidecar is not running; fallback cleanly.
  }
  return { available: false, engine: 'web-fallback', viserUrl: null };
}

export async function simulatePhysicsScene(spec: PhysicsSceneSpec): Promise<SimulationResult> {
  if (spec.mechanism) return runWebSimulation(spec);
  try {
    const res = await fetch(`${simBaseUrl()}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spec }),
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = (await res.json()) as SimulationResult;
      if (data && Array.isArray(data.frames) && data.frames.length > 0) {
        return {
          engine: 'sapien+viser',
          viserUrl: data.viserUrl ?? null,
          engineNote: data.engineNote || 'SAPIEN 物理引擎 + Viser 实时三维渲染',
          frames: data.frames,
          events: Array.isArray(data.events) ? data.events : [],
        };
      }
    }
  } catch {
    // Fallback to built-in TypeScript integrator when sidecar is offline.
  }
  return runWebSimulation(spec);
}
