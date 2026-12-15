import { z } from 'zod';

const positive = z.number().positive();
const speed = z.number().nonnegative();
const stageSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('horizontal_flight'),
    speed: positive,
    drop: positive.nullable().default(null), // Can be determined by the tangent of the next track.
    direction: z.enum(['left', 'right']),
  }),
  z.object({
    kind: z.literal('fixed_arc'),
    radius: positive.max(20),
    // Angle of the entry radius above the horizontal on the upstream side.
    entryElevationDeg: z.number().gt(-90).max(90),
    exitDirection: z.enum(['left', 'right']),
    entrySpeed: speed.nullable().default(null),
    criticalTop: z.boolean().optional(),
    smooth: z.boolean().nullish(),
    kineticFriction: z.number().nonnegative().nullable().optional(),
    frictionWork: z.number().nonpositive().nullable().default(null),
    bottomSpeed: speed.nullable().default(null),
  }),
  z.object({
    kind: z.literal('sliding_plank'),
    mass: positive,
    direction: z.enum(['left', 'right']),
    entrySpeed: positive.nullable().default(null),
    finalCommonSpeed: positive.nullable().default(null),
    kineticFriction: positive.nullable().default(null),
    impact: z
      .object({
        targetMass: positive,
        restitution: z.number().min(0).max(1).default(1),
      })
      .nullable()
      .optional(),
  }),
]);

export const motionStagesSchema = z.object({
  kind: z.literal('motion_stages'),
  shape: z.enum(['ball', 'block']).optional(),
  mass: positive,
  gravity: positive.max(30),
  stages: z.array(stageSchema).min(1).max(3),
});
export type MotionStages = z.infer<typeof motionStagesSchema>;
