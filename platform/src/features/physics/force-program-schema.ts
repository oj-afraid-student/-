import { z } from 'zod';
const id = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,15}$/)
  .refine((v) => !(v in Object.prototype) && v !== 't' && v !== 'pi');
export const scalar = z.union([z.number(), z.string().min(1).max(160)]);
export const forceProgramSchema = z.object({
  kind: z.literal('force_program'),
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(400),
  gravity: z.number().min(0).max(30),
  bodies: z
    .array(
      z.object({
        id,
        label: z.string().min(1).max(40),
        shape: z.enum(['ball', 'block']),
        axis: z.enum(['x', 'y', 'xy', 'fixed']),
        mass: z.number().min(0.01).max(1000),
        size: z.number().min(0.02).max(3),
        x: z.number(),
        y: z.number(),
        vx: z.number().default(0),
        vy: z.number().default(0),
      }),
    )
    .min(1)
    .max(8),
  springs: z
    .array(
      z.object({
        a: id,
        b: id,
        k: z.number().min(0.5).max(5000),
        length: z.number().min(0.3).max(15),
      }),
    )
    .max(8)
    .default([]),
  stages: z
    .array(
      z.object({
        label: z.string().min(1).max(80),
        seconds: z.number().positive().max(20),
        forces: z
          .array(z.object({ on: id, fx: scalar, fy: scalar }))
          .max(16)
          .default([]),
        until: z
          .discriminatedUnion('kind', [
            z.object({
              kind: z.literal('contact'),
              a: id,
              b: id,
              axis: z.enum(['x', 'y']),
              e: z.number().min(0).max(1),
              stick: z.boolean().default(false),
            }),
            z.object({
              kind: z.literal('crossing'),
              value: scalar,
              direction: z.enum(['rising', 'falling']),
            }),
          ])
          .nullish(),
      }),
    )
    .min(1)
    .max(10),
});
export type ForceProgram = z.infer<typeof forceProgramSchema>;
