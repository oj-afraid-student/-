import { makeImpactScene } from './impact-models';
import { z } from 'zod';
import { mechanismSchema } from './mechanism-schema';

const finite = z.number().finite();
const vec3Schema = z.tuple([finite, finite, finite]);

export const frictionZoneSchema = z
  .object({
    minX: finite,
    maxX: finite,
    mu: finite.min(0).max(2),
    label: z.string().max(40).optional(),
  })
  .strict();

export const groundTemplateSchema = z
  .object({
    y: finite.default(0),
    length: finite.min(4).max(80).default(24),
    defaultFriction: finite.min(0).max(2).default(0),
    restitution: finite.min(0).max(1).default(0.8),
    frictionZones: z.array(frictionZoneSchema).max(6).default([]),
  })
  .strict();

export const wallTemplateSchema = z
  .object({
    id: z.string().min(1).max(40),
    label: z.string().max(40).default('挡板'),
    x: finite,
    height: finite.min(0.4).max(10).default(2.2),
    thickness: finite.min(0.1).max(2).default(0.3),
    restitution: finite.min(0).max(1).default(1),
  })
  .strict();

export const blockTemplateSchema = z
  .object({
    kind: z.literal('block'),
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    mass: finite.min(0.01).max(1000),
    size: vec3Schema.default([0.8, 0.6, 0.8]),
    position: vec3Schema,
    velocity: vec3Schema.default([0, 0, 0]),
    friction: finite.min(0).max(2).default(0),
    restitution: finite.min(0).max(1).default(1),
    color: z.string().max(24).default('#2f6feb'),
    fixed: z.boolean().default(false),
    onPlankId: z.string().max(40).optional(),
  })
  .strict();

export const ballTemplateSchema = z
  .object({
    kind: z.literal('ball'),
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    mass: finite.min(0.001).max(1000),
    radius: finite.positive().max(2).default(0.32),
    position: vec3Schema,
    velocity: vec3Schema.default([0, 0, 0]),
    friction: finite.min(0).max(2).default(0),
    restitution: finite.min(0).max(1).default(1),
    color: z.string().max(24).default('#e85d3f'),
    fixed: z.boolean().default(false),
  })
  .strict();

export const plankTemplateSchema = z
  .object({
    kind: z.literal('plank'),
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    mass: finite.min(0.1).max(1000),
    length: finite.min(1.5).max(80).default(5),
    thickness: finite.min(0.15).max(1).default(0.35),
    depth: finite.min(0.5).max(3).default(1.2),
    position: vec3Schema,
    velocity: vec3Schema.default([0, 0, 0]),
    groundFriction: finite.min(0).max(2).default(0),
    topFriction: finite.min(0).max(2).default(0.25),
    restitution: finite.min(0).max(1).default(0.5),
    wheeled: z.boolean().default(true),
    color: z.string().max(24).default('#475569'),
  })
  .strict();

export const arcTrackTemplateSchema = z
  .object({
    kind: z.literal('arc_track'),
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    mass: finite.min(0.1).max(1000).default(3),
    radius: finite.positive().max(20).default(2),
    sweepDeg: finite.positive().lt(180).optional(),
    position: vec3Schema,
    velocity: vec3Schema.default([0, 0, 0]),
    facing: z.enum(['left', 'right']).default('left'),
    movable: z.boolean().default(true),
    friction: finite.min(0).max(2).default(0),
    color: z.string().max(24).default('#0ea5a4'),
  })
  .strict();

export const inclineTemplateSchema = z
  .object({
    kind: z.literal('incline'),
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    angleDeg: finite.min(5).max(75).default(30),
    length: finite.min(1).max(16).default(4),
    position: vec3Schema,
    facing: z.enum(['left', 'right']).default('right'),
    friction: finite.min(0).max(2).default(0.15),
    color: z.string().max(24).default('#64748b'),
  })
  .strict();

export const conveyorTemplateSchema = z
  .object({
    kind: z.literal('conveyor'),
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    length: finite.min(1.5).max(20).default(6),
    speed: finite.min(-20).max(20).default(3),
    position: vec3Schema,
    friction: finite.min(0).max(2).default(0.3),
    color: z.string().max(24).default('#334155'),
  })
  .strict();

export const physicsBodySchema = z.discriminatedUnion('kind', [
  blockTemplateSchema,
  ballTemplateSchema,
  plankTemplateSchema,
  arcTrackTemplateSchema,
  inclineTemplateSchema,
  conveyorTemplateSchema,
]);

export const springConnectorSchema = z
  .object({
    kind: z.literal('spring'),
    id: z.string().min(1).max(40),
    label: z.string().max(40).default('轻弹簧'),
    bodyA: z.string().min(1).max(40),
    bodyB: z.string().min(1).max(40),
    stiffness: finite.min(0.5).max(5000).default(40),
    restLength: finite.min(0.3).max(15).default(2.4),
    initialCompression: finite.min(-5).max(5).default(0),
    releaseTime: finite.min(0).max(20).default(0),
  })
  .strict();

export const rodConnectorSchema = z
  .object({
    kind: z.literal('rod'),
    id: z.string().min(1).max(40),
    label: z.string().max(40).default('轻杆'),
    bodyA: z.string().min(1).max(40),
    bodyB: z.string().min(1).max(40),
    length: finite.min(0.3).max(15).default(2),
    rigid: z.boolean().default(true),
  })
  .strict();

export const physicsConnectorSchema = z.discriminatedUnion('kind', [
  springConnectorSchema,
  rodConnectorSchema,
]);

export const physicsEventSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('explosion'),
      time: finite.min(0).max(20),
      bodyA: z.string().min(1).max(40),
      bodyB: z.string().min(1).max(40),
      impulse: finite.min(0.05).max(500),
      direction: vec3Schema.default([1, 0, 0]),
      label: z.string().max(60).default('瞬时爆炸分离'),
    })
    .strict(),
  z
    .object({
      kind: z.literal('impulse'),
      time: finite.min(0).max(20),
      bodyId: z.string().min(1).max(40),
      impulse: vec3Schema,
      label: z.string().max(60).default('瞬时冲量'),
    })
    .strict(),
]);

export const physicsParameterSchema = z
  .object({
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    unit: z.string().max(16).default(''),
    value: finite,
    min: finite,
    max: finite,
    step: finite.positive(),
    target: z.string().min(1).max(80),
  })
  .strict();

export const templateIdSchema = z.enum([
  'elastic_collision',
  'inelastic_collision',
  'recoil_explosion',
  'block_on_plank',
  'spring_cart',
  'movable_arc_track',
  'incline_collision',
  'free_fall_rebound',
  'bullet_block',
  'conveyor_belt',
  'custom_scene',
]);

export const physicsSceneSchema = z
  .object({
    mechanism: mechanismSchema.optional(),
    version: z.literal(1).default(1),
    templateId: templateIdSchema.default('custom_scene'),
    title: z.string().min(1).max(120),
    summary: z.string().max(400).default(''),
    gravity: finite.min(0).max(30).default(10),
    duration: finite.min(1).max(20).default(6),
    dt: finite.min(0.002).max(0.05).default(0.01),
    ground: groundTemplateSchema.default({
      y: 0,
      length: 24,
      defaultFriction: 0,
      restitution: 0.8,
      frictionZones: [],
    }),
    walls: z.array(wallTemplateSchema).max(6).default([]),
    bodies: z.array(physicsBodySchema).min(1).max(12),
    connectors: z.array(physicsConnectorSchema).max(6).default([]),
    events: z.array(physicsEventSchema).max(6).default([]),
    parameters: z.array(physicsParameterSchema).max(10).default([]),
    conservationNotes: z.array(z.string().max(200)).max(6).default([]),
  })
  .strict();

export type PhysicsSceneSpec = z.infer<typeof physicsSceneSchema>;
export function usesVerticalTelemetry(spec: PhysicsSceneSpec) {
  const p = spec.mechanism;
  return (
    spec.templateId === 'free_fall_rebound' ||
    p?.kind === 'vertical_spring_impact' ||
    (p?.kind === 'force_program' && p.bodies.every((b) => b.axis === 'y' || b.axis === 'fixed'))
  );
}
export type PhysicsBodySpec = z.infer<typeof physicsBodySchema>;
export type PhysicsConnectorSpec = z.infer<typeof physicsConnectorSchema>;
export type PhysicsParameterSpec = z.infer<typeof physicsParameterSchema>;
export type PhysicsTemplateId = z.infer<typeof templateIdSchema>;

export interface BodyFrameState {
  id: string;
  label: string;
  kind: PhysicsBodySpec['kind'];
  pos: [number, number, number];
  vel: [number, number, number];
  mass: number;
  momentumX: number;
  momentumY: number;
  ke: number;
  pe: number;
}

export interface SimulationFrame {
  t: number;
  bodies: Record<string, BodyFrameState>;
  totalMomentumX: number;
  totalMomentumY: number;
  springPe?: number;
  totalKe: number;
  totalPe: number;
}

export interface SimulationEventLog {
  beforeT?: number;
  afterT?: number;
  t: number;
  label: string;
}

export interface SimulationResult {
  engine: 'sapien+viser' | 'web-fallback';
  viserUrl: string | null;
  engineNote: string;
  frames: SimulationFrame[];
  events: SimulationEventLog[];
}

/**
 * Apply interactive parameter overrides (e.g. "body:A.mass", "body:A.vx",
 * "body:A.restitution", "body:A.y", "ground.defaultFriction", "spring:S1.stiffness",
 * "event:0.impulse", "gravity") onto a PhysicsSceneSpec copy.
 */
export function applyPhysicsParameters(
  spec: PhysicsSceneSpec,
  overrides: Record<string, number>,
): PhysicsSceneSpec {
  const next: PhysicsSceneSpec = structuredClone(spec);
  for (const param of next.parameters) {
    const val = overrides[param.id];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    if (param.target.startsWith('impact.') && (val < param.min || val > param.max)) continue;
    param.value = val;
    const target = param.target;
    if (target === 'gravity') {
      next.gravity = val;
      continue;
    }
    if (target === 'ground.defaultFriction') {
      next.ground.defaultFriction = val;
      continue;
    }
    if (target === 'ground.restitution') {
      next.ground.restitution = val;
      continue;
    }
    if (target.startsWith('body:')) {
      const [id, prop] = target.slice(5).split('.');
      const body = next.bodies.find((b) => b.id === id);
      if (!body || !prop) continue;
      if (prop === 'mass' && 'mass' in body) body.mass = Math.max(0.01, val);
      else if (prop === 'vx' && 'velocity' in body) body.velocity[0] = val;
      else if (prop === 'vy' && 'velocity' in body) body.velocity[1] = val;
      else if (prop === 'x') body.position[0] = val;
      else if (prop === 'y') body.position[1] = val;
      else if (prop === 'friction' && 'friction' in body) body.friction = Math.max(0, val);
      else if (prop === 'topFriction' && body.kind === 'plank') body.topFriction = Math.max(0, val);
      else if (prop === 'groundFriction' && body.kind === 'plank')
        body.groundFriction = Math.max(0, val);
      else if (prop === 'restitution' && 'restitution' in body)
        body.restitution = Math.min(1, Math.max(0, val));
      else if (prop === 'speed' && body.kind === 'conveyor') body.speed = val;
      else if (prop === 'angleDeg' && body.kind === 'incline')
        body.angleDeg = Math.min(75, Math.max(5, val));
      continue;
    }
    if (target === 'all.restitution') {
      for (const body of next.bodies) {
        if ('restitution' in body) body.restitution = Math.min(1, Math.max(0, val));
      }
      continue;
    }
    if (target.startsWith('spring:')) {
      const [id, prop] = target.slice(7).split('.');
      const conn = next.connectors.find((c) => c.kind === 'spring' && c.id === id);
      if (!conn || conn.kind !== 'spring') continue;
      if (prop === 'stiffness') conn.stiffness = Math.max(0.5, val);
      else if (prop === 'restLength') conn.restLength = Math.max(0.3, val);
      else if (prop === 'initialCompression') conn.initialCompression = val;
      continue;
    }
    if (target.startsWith('event:')) {
      const [idxStr, prop] = target.slice(6).split('.');
      const ev = next.events[Number(idxStr)];
      if (ev && ev.kind === 'explosion' && prop === 'impulse') {
        ev.impulse = Math.max(0.05, val);
      }
    }
  }
  if (next.mechanism?.kind === 'vertical_impact' || next.mechanism?.kind === 'line_impacts')
    return makeImpactScene(next.mechanism, next.parameters);
  return next;
}
