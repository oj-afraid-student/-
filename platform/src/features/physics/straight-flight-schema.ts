import { z } from 'zod';
export const straightFlightSchema = z.object({
  kind: z.literal('straight_flight'),
  shape: z.enum(['ball', 'block']).optional(),
  mass: z.number().positive(),
  gravity: z.number().positive().max(30),
  speed: z.number().nonnegative(),
  direction: z.enum(['left', 'right']),
  angleDeg: z.number().min(-90).max(90), // signed launch/track angle above horizontal
  segments: z
    .array(
      z.object({
        length: z.number().positive(),
        friction: z.number().nonnegative(),
        appliedForce: z.number(), // signed tangential external force; gravity is separate
      }),
    )
    .max(10),
  landingDrop: z.number().nonnegative().nullable(), // below the end of the track
});
export type StraightPlan = z.infer<typeof straightFlightSchema>;
