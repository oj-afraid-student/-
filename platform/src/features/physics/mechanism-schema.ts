import {
  twoBlocksPlankSchema,
  inclineCollisionSchema,
  arcTransferSchema,
  flightArcImpactSchema,
  pendulumSchema,
  arcPlankSchema,
  wallBoardSchema,
  returnBeltSchema,
  springCartArcSchema,
  beltSchema,
  boatSchema,
  plankSchema,
  splitSchema,
  wedgeSchema,
} from './transport-schema';
import { forceProgramSchema } from './force-program-schema';
import {
  inclineSpringImpactSchema,
  verticalSpringImpactSchema,
  bumperSchema,
} from './spring-impact-schema';
import { straightFlightSchema } from './straight-flight-schema';
import { motionStagesSchema } from './motion-stages-schema';
import { verticalImpactSchema, lineImpactSchema } from './impact-schema';
import { z } from 'zod';

const mass = z.number().min(0.01).max(1000);
const speed = z.number().nonnegative().max(50);
const time = z.number().positive().max(20);
export const mechanismSchema = z
  .discriminatedUnion('kind', [
    twoBlocksPlankSchema,
    inclineCollisionSchema,
    arcTransferSchema,
    flightArcImpactSchema,
    pendulumSchema,
    arcPlankSchema,
    wallBoardSchema,
    returnBeltSchema,
    springCartArcSchema,
    beltSchema,
    boatSchema,
    plankSchema,
    splitSchema,
    wedgeSchema,
    forceProgramSchema,
    inclineSpringImpactSchema,
    verticalSpringImpactSchema,
    bumperSchema,
    motionStagesSchema,
    straightFlightSchema,
    verticalImpactSchema,
    lineImpactSchema,
    z.object({
      kind: z.literal('rod_fall'),
      upperMass: mass,
      lowerMass: mass,
      length: z.number().min(0.3).max(15),
      gravity: z.number().min(1).max(30),
    }),
    z.object({
      kind: z.literal('force_graph'),
      mass,
      initialSpeed: z.number().min(-50).max(50),
      knots: z
        .array(z.tuple([z.number().min(0).max(20), z.number().min(-1000).max(1000)]))
        .min(2)
        .max(32),
    }),
    z.object({
      kind: z.literal('collision_graph'),
      massB: mass,
      impactTime: time,
      initialA: speed,
      beforeA: speed,
      afterA: speed,
      afterB: speed,
      stopB: time,
    }),
    z.object({
      kind: z.literal('arc_stick_belt'),
      radius: z.number().min(0.6).max(6),
      length: z.number().min(1.5).max(20),
      beltSpeed: speed.positive().max(20),
      massA: mass,
      massB: mass,
      gravity: z.number().min(1).max(30),
    }),
  ])
  .superRefine((p, ctx) => {
    function invalid(message: string) {
      ctx.addIssue({ code: 'custom', message });
    }
    if (
      p.kind === 'force_graph' &&
      (p.knots[0]?.[0] !== 0 ||
        p.knots.at(-1)![0] < 1 ||
        p.knots.some(([t], i) => i > 0 && t <= p.knots[i - 1][0]))
    )
      invalid('力图必须从 0 秒开始，折点时间须依次增加。');
    if (p.kind === 'arc_stick_belt') {
      const shared = (Math.sqrt(2 * p.gravity * p.radius) * p.massA) / (p.massA + p.massB);
      if ((2 * p.length) / (p.beltSpeed + shared) + 2 * Math.sqrt(p.radius / p.gravity) + 0.4 > 20)
        invalid('该传送带过程超过当前可演示时长。');
    }
    if (p.kind === 'collision_graph') {
      if (!(
        p.initialA > p.beforeA &&
        p.beforeA > p.afterA &&
        p.afterB >= p.afterA &&
        p.afterB > 0 &&
        p.afterB - p.afterA <= p.beforeA &&
        p.stopB > p.impactTime
      ))
        invalid('请复核碰撞时刻、碰撞前后的三处速度读数和 B 停止的时刻。');
      const stopA = p.impactTime + (p.afterA * p.impactTime) / (p.initialA - p.beforeA);
      if (stopA > p.stopB) invalid('该图像的后续运动超出单次碰撞模型范围。');
    }
  });
export type Mechanism = z.infer<typeof mechanismSchema>;
