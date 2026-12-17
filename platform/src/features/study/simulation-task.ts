import type { Truck } from '../physics/truck';
import type { GeometryEntry } from '../geometry/lab-studio';
import type { PhysicsSceneApiResponse } from '../physics/physics-lab-studio';
import type { StudyProblem } from '@/shared/study-contract';

type Output =
  | { subject: 'MATH'; entry: GeometryEntry; generationId: string }
  | { subject: 'PHYSICS'; truck: Truck }
  | { subject: 'PHYSICS'; scene: PhysicsSceneApiResponse };
type Phase = 'idle' | 'running' | 'ready' | 'failed';
export interface SimulationInput {
  problem: StudyProblem;
  photo?: string;
  strictCoverage?: boolean;
  needsRecognition?: boolean;
}

// Owned by the question draft, independent of the lifetime of either page.
export class SimulationTask {
  private listeners = new Set<() => void>();
  private phase: Phase = 'idle';
  current?: {
    controller: AbortController;
    input: SimulationInput;
    promise: Promise<Output>;
    displayed?: boolean;
  };
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.phase;
  private update(phase: Phase) {
    this.phase = phase;
    this.listeners.forEach((listener) => listener());
  }
  start(input: SimulationInput, run: (signal: AbortSignal) => Promise<Output>) {
    if (this.current && this.phase === 'running') return this.current;
    const controller = new AbortController();
    const promise = Promise.resolve().then(() => run(controller.signal));
    this.current = { controller, input, promise };
    this.update('running');
    const settle = (phase: Phase) => {
      if (this.current?.controller === controller) this.update(phase);
    };
    void promise.then(
      () => settle('ready'),
      () => settle('failed'),
    );
    return this.current;
  }
  recognized(signal: AbortSignal, problem: StudyProblem) {
    if (this.current?.controller.signal !== signal) return;
    this.current.input = { ...this.current.input, problem, needsRecognition: false };
  }
  markDisplayed(controller: AbortController) {
    if (this.current?.controller !== controller || this.current.displayed) return false;
    this.current.displayed = true;
    return true;
  }
  cancel() {
    this.current?.controller.abort();
    this.current = undefined;
    this.update('idle');
  }
}
