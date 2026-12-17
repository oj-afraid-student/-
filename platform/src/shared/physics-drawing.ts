import { z } from 'zod';
// AI, validation and the on-page legend share one vocabulary.
export const bodies = {
  ball: '小球',
  block: '滑块',
  point: '质点',
  cart: '小车',
  pulley: '滑轮',
  truck: '货车',
} as const;
export const links = {
  board: '木板',
  stopBoard: '挡板木板',
  flatCart: '平板车',
  stopCart: '挡板车',
  belt: '传送带',
  arc: '半圆轨道',
  spring: '弹簧',
  rope: '轻绳',
  rod: '刚杆',
  track: '轨道／斜面',
  wall: '墙面',
  line: '辅助线',
} as const;
export type Body = keyof typeof bodies;
export type Link = keyof typeof links;
const coord = z.number().min(0).max(100);
const name = z.string().trim().min(1).max(12);
const baseDrawing = z.object({
  stages: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(24),
        note: z.string().trim().max(100),
        pendulum: z
          .object({
            x: coord,
            y: coord,
            radius: coord,
            degrees: z.number().min(0).max(90),
            release: z.boolean(),
          })
          .optional(),
        marks: z
          .array(z.object({ x: coord, y: coord, text: name }))
          .max(16)
          .optional(),
        lines: z
          .array(
            z.object({
              x: coord,
              y: coord,
              x2: coord,
              y2: coord,
              name: name.optional(),
              motion: z.enum(['left', 'right']).optional(),
              kind: z.enum(Object.keys(links) as Link[]).optional(),
            }),
          )
          .max(12),
        objects: z
          .array(
            z.object({
              name,
              tilt: z.number().min(-90).max(90).optional(),
              shape: z.enum(Object.keys(bodies) as Body[]),
              x: coord,
              y: coord,
              direction: z.enum([
                'left',
                'right',
                'up',
                'down',
                'none',
                'upRight',
                'upLeft',
                'downRight',
                'downLeft',
              ]),
            }),
          )
          .max(8),
      }),
    )
    .min(1)
    .max(5),
});
export type Drawing = z.infer<typeof baseDrawing>;

// Keep the first representation of an object across all frames. Older model
// responses sometimes return the spring itself as a named particle.
export const drawingSchema = baseDrawing.transform((drawing, ctx) => {
  const shapes = new Map<string, Body>();
  for (const stage of drawing.stages) {
    const springs = stage.objects.filter((o) => /^(轻质?|理想)?弹簧[A-Za-z0-9]*$/.test(o.name));
    stage.objects = stage.objects.filter((o) => !springs.includes(o));
    if (
      !stage.objects.length &&
      !stage.lines.some((l) =>
        ['flatCart', 'stopCart', 'board', 'stopBoard'].includes(l.kind ?? ''),
      )
    ) {
      ctx.addIssue({ code: 'custom', message: '缺少运动物体' });
      return z.NEVER;
    }
    for (const o of stage.objects) {
      o.shape = shapes.get(o.name) ?? o.shape;
      shapes.set(o.name, o.shape);
    }
    if (!stage.lines.some((l) => l.kind === 'spring')) {
      for (const o of springs) {
        if (stage.lines.length >= 12) break;
        const x = Math.min(94, Math.max(6, o.x));
        stage.lines.push({ kind: 'spring', x: x - 6, x2: x + 6, y: o.y, y2: o.y });
      }
    }
  }
  return drawing;
});
