import { z } from 'zod';

const mass = z.number().min(0.01).max(1000);
export const inclineSpringImpactSchema = z.object({
  kind: z.literal('incline_spring_impact'),
  massA: mass,
  massB: mass,
  gravity: z.number().min(1).max(30),
  angleDeg: z.number().min(5).max(75),
  uphill: z.enum(['left', 'right']),
  compression: z.number().positive().nullable(),
  stiffness: z.number().positive().nullable().default(null),
  release: z.discriminatedUnion('from', [
    z.object({ from: z.literal('natural_length') }),
    z.object({ from: z.literal('gap'), distance: z.number().positive() }),
  ]),
  initialDownSpeed: z.number().nonnegative().default(0),
  contact: z.enum(['unbonded', 'bonded']),
  representative: z.boolean(),
});
export type InclineSpringImpact = z.infer<typeof inclineSpringImpactSchema>;

export const bumperSchema = z.object({
  kind: z.literal('spring_bumper'),
  massA: mass,
  massB: mass,
  velocityA: z.number(),
  velocityB: z.number(),
  stiffness: z.number().positive().nullable(),
  cart: z
    .object({
      side: z.enum(['left', 'right']),
      mass,
      length: z.number().positive().max(40),
      friction: z.number().positive().max(2),
      gravity: z.number().min(1).max(30).default(10),
    })
    .nullable()
    .optional(),
});
export type Bumper = z.infer<typeof bumperSchema>;

// Distances are measured from the plate's loaded equilibrium, along the vertical axis.
export const verticalSpringImpactSchema = z.object({
  kind: z.literal('vertical_spring_impact'),
  plateMass: mass,
  fallingMass: mass,
  gravity: z.number().min(1).max(30),
  dropHeight: z.number().positive(),
  travelToLowest: z
    .number()
    .positive()
    .nullish()
    .transform((x) => x ?? null),
  stiffness: z
    .number()
    .positive()
    .nullish()
    .transform((x) => x ?? null),
  representative: z.boolean(),
});
export type VerticalSpringImpact = z.infer<typeof verticalSpringImpactSchema>;
