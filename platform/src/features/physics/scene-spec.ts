import { substituteSymbols, symbolSchema, withSymbols } from './symbols';
import { makeMechanismScene } from './mechanisms';
import { makeWallBoardScene } from './wall-board';
import { makeReturnBeltScene } from './return-belt';
import { makeSpringCartArcScene } from './spring-cart-arc';
import { makeBeltScene } from './belt-motion';
import { makeExchangeScene } from './momentum-exchange';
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

export const plankTopFrictionZoneSchema = z
  .object({
    minLocalX: finite.min(0),
    maxLocalX: finite.min(0),
    mu: finite.min(0).max(2),
  })
  .strict();

export const plankSpringBumperSchema = z
  .object({
    side: z.enum(['left', 'right']),
    restLength: finite.min(0.1).max(20),
    stiffness: finite.min(0.5).max(5000).default(40),
  })
  .strict();

export const plankTemplateSchema = z
  .object({
    kind: z.literal('plank'),
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    mass: finite.min(0.01).max(1000),
    length: finite.min(0.01).max(80).default(5),
    thickness: finite.min(0.15).max(1).default(0.35),
    depth: finite.min(0.5).max(3).default(1.2),
    position: vec3Schema,
    velocity: vec3Schema.default([0, 0, 0]),
    groundFriction: finite.min(0).max(2).default(0),
    topFriction: finite.min(0).max(2).default(0.25),
    topFrictionZones: z.array(plankTopFrictionZoneSchema).max(6).optional(),
    restitution: finite.min(0).max(1).default(0.5),
    wheeled: z.boolean().default(true),
    fixed: z.boolean().optional(),
    baffle: z.enum(['left', 'right', 'both']).optional(),
    baffleHeight: finite.min(0.1).max(3).optional(),
    baffleThickness: finite.min(0.05).max(1).optional(),
    springBumper: plankSpringBumperSchema.optional(),
    color: z.string().max(24).default('#475569'),
  })
  .strict();

export const arcTrackTemplateSchema = z
  .object({
    kind: z.literal('arc_track'),
    id: z.string().min(1).max(40),
    label: z.string().min(1).max(40),
    mass: finite.min(0.01).max(1000).default(3),
    radius: finite.positive().max(20).default(2),
    sweepDeg: finite.positive().max(180).optional(),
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
    length: finite.min(0.1).max(80).default(4),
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
    length: finite.min(0.01).max(80).default(6),
    speed: finite.min(-60).max(60).default(3),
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
    length: finite.min(0.01).max(15).default(2),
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
    preview: z.string().max(1400).optional(),
    partial: z.boolean().optional(),
    symbols: z.array(symbolSchema).max(10).optional(),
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
  frictionHeat?: number;
  trackNormal?: number;
  springLocked?: boolean;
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
  if (spec.symbols?.length && spec.mechanism) {
    const symbols = structuredClone(spec.symbols);
    for (const s of symbols) {
      const param = spec.parameters.find((p) => p.id === 'symbol.' + s.name);
      const v = overrides['symbol.' + s.name];
      if (param && Number.isFinite(v) && v >= param.min && v <= param.max) s.value = v;
    }
    const raw = substituteSymbols(spec.mechanism, symbols);
    const updated = makeMechanismScene(mechanismSchema.parse(raw));
    const extra = Object.fromEntries(
      spec.parameters
        .filter((p) => !p.id.startsWith('symbol.') && Number.isFinite(overrides[p.id]))
        .map((p) => [p.id, overrides[p.id]]),
    );
    const bound = withSymbols(
      Object.keys(extra).length ? applyPhysicsParameters(updated, extra) : updated,
      symbols,
    );
    for (const p of bound.parameters) {
      const original = spec.parameters.find((x) => x.id === p.id);
      if (original && p.id.startsWith('symbol.')) {
        p.min = original.min;
        p.max = original.max;
        p.step = original.step;
      }
    }
    return bound;
  }
  const next: PhysicsSceneSpec = structuredClone(spec);
  const model = next.mechanism;
  if (model?.kind === 'arc_transfer') {
    for (const { id, min, max } of next.parameters) {
      const value = overrides[id];
      if (!Number.isFinite(value) || value < min || value > max) continue;
      if (id === 'radius' || id === 'arcMass' || id === 'massB' || id === 'gravity')
        model[id] = value;
      if (id === 'massA' && model.massA !== null) model.massA = value;
      if (id === 'speed' && model.entry.kind === 'speed') model.entry.speed = value;
      if (id === 'energy' && model.entry.kind === 'energy') model.entry.energy = value;
      if (id === 'height' && model.entry.kind === 'rise') model.entry.height = value;
    }
    return makeMechanismScene(model);
  }
  if (model?.kind === 'flight_arc_impact') {
    for (const { id, min, max } of next.parameters) {
      const value = overrides[id];
      if (!Number.isFinite(value) || value < min || value > max) continue;
      if (
        id === 'height' ||
        id === 'distance' ||
        id === 'angleDeg' ||
        id === 'massB' ||
        id === 'radius' ||
        id === 'gravity'
      )
        model[id] = value;
    }
    return makeMechanismScene(model);
  }
  if (model?.kind === 'string_pendulum') {
    for (const { id, min, max } of next.parameters) {
      const value = overrides[id];
      if (!Number.isFinite(value) || value < min || value > max) continue;
      if (id === 'angleDeg' || id === 'bobMass' || id === 'length') model[id] = value;
      if (model.hit && id === 'blockMass') model.hit.blockMass = value;
      if (model.hit && id === 'restitution') model.hit.restitution = value;
      if (
        model.hit?.cart &&
        (id === 'cartMass' || id === 'distance' || id === 'radius' || id === 'friction')
      )
        model.hit.cart[id] = value;
    }
    return makeMechanismScene(model);
  }
  if (model?.kind === 'wall_board' || model?.kind === 'return_belt') {
    const param = next.parameters.find((p) => p.id === 'count');
    if (
      param &&
      Number.isInteger(overrides.count) &&
      overrides.count >= param.min &&
      overrides.count <= param.max
    )
      model.count = overrides.count;
    return model.kind === 'wall_board' ? makeWallBoardScene(model) : makeReturnBeltScene(model);
  }
  if (model?.kind === 'spring_cart_arc') {
    const mass = overrides.cartMass;
    const range = model.massRange;
    if (range && Number.isFinite(mass) && mass >= range[0] && mass <= range[1])
      model.cartMass = mass;
    return makeSpringCartArcScene(model);
  }
  if (
    model?.kind === 'belt_motion' ||
    model?.kind === 'free_plank' ||
    model?.kind === 'separation'
  ) {
    for (const param of next.parameters) {
      const value = overrides[param.id];
      if (
        !Number.isFinite(value) ||
        value < param.min ||
        value > param.max ||
        value === param.value
      )
        continue;
      if (model.kind === 'belt_motion') {
        if (param.target === 'belt.energy' && model.entry.kind === 'spring') {
          model.entry.energy = value;
          if (model.entry.stiffness) model.entry.compression = null;
        }
        if (param.target === 'belt.entrySpeed' && model.entry.kind === 'speed')
          model.entry.speed = value;
        if (param.target === 'belt.beltSpeed') model.beltSpeed = value;
        if (param.target === 'belt.friction') model.friction = value;
        if (param.target === 'belt.angleDeg') {
          model.angleDeg = value;
          model.sinAngle = null;
        }
      } else if (model.kind === 'free_plank') {
        if (param.target === 'exchange.velocity') model.velocity = value;
        if (param.target === 'exchange.friction') model.friction = value;
        model.friction ??= next.parameters.find((q) => q.id === 'friction')?.value;
        model.commonTime = null;
      } else if (param.target === 'exchange.energy') model.release = { kind: 'energy', value };
    }
    const verified = mechanismSchema.parse(model);
    if (
      verified.kind === 'belt_motion' ||
      verified.kind === 'free_plank' ||
      verified.kind === 'separation'
    ) {
      const updated =
        verified.kind === 'belt_motion' ? makeBeltScene(verified) : makeExchangeScene(verified);
      // Keep the slider scale fixed while dragging, including the energy range.
      for (const param of updated.parameters) {
        const original = spec.parameters.find((p) => p.target === param.target);
        if (original && original.min <= param.value && param.value <= original.max) {
          param.min = original.min;
          param.max = original.max;
        }
      }
      return updated;
    }
  }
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
