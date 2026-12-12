import { z } from 'zod';
const verticalDatum = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('height'), value: z.number().min(0).max(100) }),
  z.object({ kind: z.literal('speed'), value: z.number().min(-100).max(100).transform(Math.abs) }),
]);
export const verticalImpactSchema = z.object({
  kind: z.literal('vertical_impact'),
  mass: z.number().min(0.001).max(1000),
  incoming: verticalDatum,
  outgoing: verticalDatum,
  gravity: z
    .number()
    .min(1)
    .max(30)
    .nullish()
    .transform((g) => g ?? 10),
  contactTime: z.number().positive().max(5).nullable().default(null),
  bufferFraction: z.number().positive().max(1).nullable().default(null),
});
const id = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9]{0,7}$/)
  .refine((s) => s !== 'wall' && !(s in Object.prototype));
export const lineImpactSchema = z.object({
  kind: z.literal('line_impacts'),
  shape: z.enum(['ball', 'block']).default('block'),
  objects: z
    .array(
      z.object({
        id,
        mass: z.number().min(0.01).max(1000),
        x: z.number().min(-40).max(40),
        v: z.number().min(-50).max(50),
      }),
    )
    .min(2)
    .max(5),
  impacts: z
    .array(
      z.object({
        a: id,
        b: z.union([id, z.literal('wall')]),
        e: z.number().min(0).max(1).nullable(),
      }),
    )
    .min(1)
    .max(8),
  wallX: z.number().min(-40).max(40).nullable().default(null),
  alternateElastic: z.boolean().default(false),
});
export type ImpactModel = z.infer<typeof verticalImpactSchema> | z.infer<typeof lineImpactSchema>;
