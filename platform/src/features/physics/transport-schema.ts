import { z } from 'zod';

const mass = z.number().min(0.01).max(1000);
const gravity = z.number().min(1).max(30).default(10);
const velocity = z.number().min(-60).max(60);
const mu = z.number().min(0).max(2);
const distance = z.number().min(0.01).max(80);
const direction = z.enum(['left', 'right']);
const shape = z.enum(['block', 'ball']).default('block');

// A missing striker means that B approaches the guide directly. A launch
// may be specified by the input or inferred from a relative turning point.
export const twoBlocksPlankSchema = z.object({
  kind: z.literal('two_blocks_plank'),
  massA: mass,
  massB: mass,
  boardMass: mass,
  velocityA: velocity,
  velocityB: velocity,
  boardVelocity: velocity.default(0),
  frictionA: mu,
  frictionB: mu,
  gravity,
  baffle: z.enum(['left', 'right', 'both']).optional(),
  representative: z.boolean().default(false),
});
export type TwoBlocksPlank = z.infer<typeof twoBlocksPlankSchema>;

export const inclineCollisionSchema = z.object({
  kind: z.literal('incline_collision'),
  angleDeg: z.number().min(5).max(75),
  facing: direction.default('right'),
  gravity,
  massA: mass,
  massB: mass,
  gap: distance.max(40),
  velocityA: velocity.default(0),
  velocityB: velocity.default(0),
  frictionA: mu.default(0),
  frictionB: mu.default(0),
  onBoard: z.boolean().default(false),
  restitution: z.number().min(0).max(1).default(1),
  maxImpacts: z.number().int().min(1).max(6).default(3),
  representative: z.boolean().default(false),
});
export type InclineCollision = z.infer<typeof inclineCollisionSchema>;

export const arcTransferSchema = z.object({
  kind: z.literal('arc_transfer'),
  gravity,
  direction,
  radius: distance.max(20),
  massB: mass,
  arcMass: mass,
  massA: mass.nullable(),
  spring: z.boolean(),
  entry: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('top') }),
    z.object({ kind: z.literal('rise'), height: distance }),
    z.object({ kind: z.literal('speed'), speed: velocity.positive() }),
    z.object({ kind: z.literal('energy'), energy: z.number().positive().max(100000) }),
  ]),
  assumptions: z.array(z.string().max(80)).max(10).default([]),
});
export type ArcTransfer = z.infer<typeof arcTransferSchema>;

// A recoils from one edge. B flies from the other into a vertical loop.
// Only observations are stored. The incoming mass and speeds are derived.
export const flightArcImpactSchema = z.object({
  kind: z.literal('flight_arc_impact'),
  gravity,
  height: distance,
  distance,
  radius: distance.max(20),
  angleDeg: z.number().positive().lt(90),
  massB: mass,
  direction,
  assumptions: z.array(z.string().max(80)).max(8).default([]),
});
export type FlightArcImpact = z.infer<typeof flightArcImpactSchema>;

// A fixed suspension point is a geometric constraint. It never participates
// in collisions. Optional impact and rail data extend the same first swing.
export const pendulumSchema = z.object({
  kind: z.literal('string_pendulum'),
  gravity,
  bobMass: mass,
  length: distance.max(15),
  angleDeg: z.number().positive().max(90),
  stopAtBottom: z.boolean().default(false),
  direction,
  hit: z
    .object({
      target: z.enum(['block', 'cart']).optional(),
      blockMass: mass,
      restitution: z.number().min(0).max(1),
      removeBob: z.boolean(),
      cart: z
        .object({
          cartMass: mass,
          distance: distance.max(60),
          radius: z.number().min(0).max(20),
          friction: mu,
          groundFriction: mu.optional(),
        })
        .nullable(),
    })
    .nullable(),
  assumptions: z.array(z.string().max(80)).max(14).default([]),
});
export type StringPendulum = z.infer<typeof pendulumSchema>;

// Local s increases from the entry to the far end, independently of screen orientation.
export const beltSchema = z.object({
  kind: z.literal('belt_motion'),
  mass,
  gravity,
  shape,
  direction,
  angleDeg: z.number().min(-75).max(75),
  sinAngle: z.number().min(0).lt(1).nullish(),
  length: distance,
  beltSpeed: velocity,
  friction: mu,
  staticFriction: mu.nullish(),
  entry: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('speed'), speed: velocity.nonnegative() }),
    z.object({
      kind: z.literal('spring'),
      energy: z.number().positive().max(100000).nullish(),
      compression: z.number().positive().max(10).nullish(),
      stiffness: z.number().positive().max(100000).nullish(),
      run: z.number().min(0).max(50).nullish(),
    }),
  ]),
  // The end of the requested motion may be the edge, an initial flight, or the ground.
  landingDrop: z
    .union([z.number().min(0).max(100), z.literal('entry'), z.literal('preview')])
    .nullable()
    .default(null),
  representative: z.boolean().default(false),
});
export type Belt = z.infer<typeof beltSchema>;

export const plankSchema = z.object({
  kind: z.literal('free_plank'),
  mass,
  boardMass: mass,
  gravity,
  shape,
  velocity,
  boardVelocity: velocity,
  length: distance.nullish(),
  // Relative position from the left edge, if the block doesn't start at an edge.
  offset: z.number().nonnegative().max(80).nullish(),
  friction: mu.nullish(),
  commonTime: z.number().positive().max(20).nullish(),
  representative: z.boolean().default(false),
});
export const boatSchema = z.object({
  kind: z.literal('relative_walk'),
  mass,
  boardMass: mass.nullish(),
  direction,
  distance,
  recoilDistance: distance.nullish(),
  time: z.number().positive().max(20).nullish(),
  representative: z.boolean().default(false),
});
export const splitSchema = z.object({
  kind: z.literal('separation'),
  massA: mass,
  massB: mass,
  initialSpeed: velocity,
  release: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('energy'), value: z.number().positive().max(100000) }),
    z.object({ kind: z.literal('relativeSpeed'), value: z.number().positive().max(120) }),
    z.object({ kind: z.literal('impulse'), value: z.number().positive().max(10000) }),
    z.object({ kind: z.literal('velocityA'), value: velocity }),
    z.object({ kind: z.literal('velocityB'), value: velocity }),
  ]),
  spring: z.boolean().default(false),
  representative: z.boolean().default(false),
});
export const wedgeSchema = z.object({
  kind: z.literal('free_wedge'),
  mass,
  boardMass: mass,
  direction,
  shape,
  gravity,
  angleDeg: z.number().min(5).max(75),
  length: z.number().min(0.1).max(80),
  representative: z.boolean().default(false),
});
export type Exchange =
  | z.infer<typeof plankSchema>
  | z.infer<typeof boatSchema>
  | z.infer<typeof splitSchema>
  | z.infer<typeof wedgeSchema>;

// A and B are roles (cart-bound and arc-bound) independent of drawing orientation.
export const springCartArcSchema = z.object({
  kind: z.literal('spring_cart_arc'),
  massA: mass,
  massB: mass,
  gravity,
  radius: distance.max(20),
  length: distance,
  friction: mu,
  arcSide: direction,
  topCondition: z.literal('critical_contact'),
  cartMass: mass.nullish(),
  massRange: z.tuple([mass, mass]).nullish(),
});
export type SpringCartArc = z.infer<typeof springCartArcSchema>;

// Distances are measured in the board frame. Only CD dissipates energy.
export const arcPlankSchema = z.object({
  kind: z.literal('arc_plank_spring'),
  boardMass: mass,
  massP: mass,
  massQ: mass,
  radius: distance.max(20),
  drop: distance,
  bc: distance,
  cd: distance,
  gravity,
  stiffness: z.number().positive().max(100000).nullish(),
  friction: mu.nullish(),
  stop: z.literal('second_C'),
});
export type ArcPlank = z.infer<typeof arcPlankSchema>;

// The wall may be specified by a measured gap or the number of impacts
// before rest. Never ask vision to estimate an unknown gap from the diagram.
export const wallBoardSchema = z.object({
  kind: z.literal('wall_board'),
  entry: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('moving_pendulum'),
      massA: mass,
      massC: mass,
      length: distance.max(15),
    }),
    z.object({ kind: z.literal('speed'), speed: velocity.positive() }),
  ]),
  massB: mass,
  boardMass: mass,
  friction: mu.positive(),
  gravity,
  gap: z.number().positive().max(80).nullish(),
  count: z.number().int().min(1).max(32).default(3),
  wallSide: direction.default('left'),
});
export type WallBoard = z.infer<typeof wallBoardSchema>;

export const returnBeltSchema = z.object({
  kind: z.literal('return_belt'),
  entry: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('drop'), height: distance.max(20) }),
    z.object({ kind: z.literal('speed'), speed: velocity.positive() }),
  ]),
  massA: mass,
  massB: mass,
  length: distance,
  gravity,
  friction: mu.positive(),
  beltSpeed: velocity.positive(),
  stiffness: z.number().min(0.5).max(5000).nullish(),
  gap: z.number().positive().max(80).nullish(),
  lockAtEquilibrium: z.literal(true),
  count: z.number().int().min(1).max(12).default(3),
});
export type ReturnBelt = z.infer<typeof returnBeltSchema>;
