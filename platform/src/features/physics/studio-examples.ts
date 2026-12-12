import {makeSpringImpactScene,makeVerticalSpringScene} from './spring-impact';
import { makeMotionScene } from './motion-stages';
import type { StudyProblem } from '@/shared/study-contract';
import { physicsSceneSchema, type PhysicsSceneSpec } from './scene-spec';

export interface PhysicsStudioExample {
  id: string;
  label: string;
  problem: StudyProblem;
  spec: PhysicsSceneSpec;
}

export const PHYSICS_STUDIO_EXAMPLES: PhysicsStudioExample[] = [
  {
    id: 'collision',
    label: '两球对心碰撞（弹性 / 非弹性）',
    problem: {
      title: '光滑水平面两球对心碰撞',
      text: '在光滑水平面上，质量为 2 kg 的小球 A 以 4 m/s 的速度向右运动，与静止的质量为 3 kg 的小球 B 发生对心碰撞。可通过调节恢复系数 e 对比弹性碰撞（e=1）与完全非弹性碰撞（e=0）的动量与动能变化。',
      conditions: [
        '水平面光滑（μ = 0）',
        'm_A = 2 kg，v_A0 = 4 m/s',
        'm_B = 3 kg，v_B0 = 0 m/s',
        '恢复系数 e 可在 0 ~ 1 间调节',
      ],
      questions: ['求弹性碰撞（e=1）后 A、B 两球的速度', '对比完全非弹性碰撞（e=0）损失的动能'],
      uncertainties: [],
    },
    spec: physicsSceneSchema.parse({
      version: 1,
      templateId: 'elastic_collision',
      title: '两球对心碰撞实验',
      summary: '调节恢复系数 e 观察动量守恒与机械能损失的区别。',
      gravity: 10,
      duration: 5,
      dt: 0.01,
      ground: { y: 0, length: 24, defaultFriction: 0, restitution: 0.9, frictionZones: [] },
      walls: [],
      bodies: [
        {
          kind: 'ball',
          id: 'A',
          label: '小球 A',
          mass: 2,
          radius: 0.38,
          position: [-3.5, 0.38, 0],
          velocity: [4, 0, 0],
          friction: 0,
          restitution: 1,
          color: '#e85d3f',
          fixed: false,
        },
        {
          kind: 'ball',
          id: 'B',
          label: '小球 B',
          mass: 3,
          radius: 0.44,
          position: [0.5, 0.44, 0],
          velocity: [0, 0, 0],
          friction: 0,
          restitution: 1,
          color: '#2f6feb',
          fixed: false,
        },
      ],
      connectors: [],
      events: [],
      parameters: [
        { id: 'mA', label: 'A 质量 m_A', unit: 'kg', value: 2, min: 0.5, max: 10, step: 0.5, target: 'body:A.mass' },
        { id: 'vA', label: 'A 初速 v_0', unit: 'm/s', value: 4, min: 0.5, max: 10, step: 0.5, target: 'body:A.vx' },
        { id: 'mB', label: 'B 质量 m_B', unit: 'kg', value: 3, min: 0.5, max: 10, step: 0.5, target: 'body:B.mass' },
        { id: 'e', label: '恢复系数 e', unit: '', value: 1, min: 0, max: 1, step: 0.1, target: 'all.restitution' },
      ],
      conservationNotes: [
        '水平方向不受外力，系统总动量 P_x 始终守恒',
        'e = 1 时为弹性碰撞，总动能守恒；e = 0 时碰后共速，动能损失最大',
      ],
    }),
  },
  {
    id: 'spring-cart',
    label: '弹簧释放与平板车（板块模型）',
    problem: {
      title: '弹簧释放与平板车',
      text: 'A、B 两物体质量分别为 3 kg 与 2 kg，静止在质量为 4 kg 的平板小车 C 上，A、B 间有一根被压缩的轻弹簧，地面光滑。弹簧突然释放后，A、B 在小车上相对滑动。',
      conditions: [
        '地面光滑，小车质量 M = 4 kg',
        'm_A = 3 kg，m_B = 2 kg，初始均静止',
        'A、B 与平板车上表面动摩擦因数 μ = 0.25',
        '弹簧被压缩后在 t = 0.3 s 释放',
      ],
      questions: ['判断 A、B、C 组成的系统水平动量是否守恒', '判断弹簧释放后平板车 C 的运动方向'],
      uncertainties: [],
    },
    spec: physicsSceneSchema.parse({
      version: 1,
      templateId: 'spring_cart',
      title: '弹簧释放与平板车',
      summary: 'A、B 滑块在光滑地面的平板车上由压缩弹簧弹开，观察摩擦力与小车反冲。',
      gravity: 10,
      duration: 5,
      dt: 0.01,
      ground: { y: 0, length: 24, defaultFriction: 0, restitution: 0.5, frictionZones: [] },
      walls: [],
      bodies: [
        {
          kind: 'plank',
          id: 'C',
          label: '平板车 C',
          mass: 4,
          length: 7.5,
          thickness: 0.36,
          depth: 1.3,
          position: [0, 0.18, 0],
          velocity: [0, 0, 0],
          groundFriction: 0,
          topFriction: 0.25,
          restitution: 0.5,
          wheeled: true,
          color: '#475569',
        },
        {
          kind: 'block',
          id: 'A',
          label: '物块 A',
          mass: 3,
          size: [0.85, 0.65, 0.85],
          position: [-1.0, 0.685, 0],
          velocity: [0, 0, 0],
          friction: 0.25,
          restitution: 0.5,
          color: '#e85d3f',
          fixed: false,
          onPlankId: 'C',
        },
        {
          kind: 'block',
          id: 'B',
          label: '物块 B',
          mass: 2,
          size: [0.75, 0.6, 0.75],
          position: [1.0, 0.66, 0],
          velocity: [0, 0, 0],
          friction: 0.25,
          restitution: 0.5,
          color: '#2f6feb',
          fixed: false,
          onPlankId: 'C',
        },
      ],
      connectors: [
        {
          kind: 'spring',
          id: 'S1',
          label: '压缩弹簧',
          bodyA: 'A',
          bodyB: 'B',
          stiffness: 45,
          restLength: 3.4,
          initialCompression: 1.4,
          releaseTime: 0.25,
        },
      ],
      events: [],
      parameters: [
        { id: 'mA', label: 'A 质量 m_A', unit: 'kg', value: 3, min: 1, max: 8, step: 0.5, target: 'body:A.mass' },
        { id: 'mB', label: 'B 质量 m_B', unit: 'kg', value: 2, min: 1, max: 8, step: 0.5, target: 'body:B.mass' },
        { id: 'mu', label: '车面摩擦 μ', unit: '', value: 0.25, min: 0, max: 0.8, step: 0.05, target: 'body:C.topFriction' },
        { id: 'k', label: '弹簧劲度 k', unit: 'N/m', value: 45, min: 10, max: 120, step: 5, target: 'spring:S1.stiffness' },
      ],
      conservationNotes: [
        '地面光滑，A + B + C 系统水平总动量始终为 0',
        'A 质量大于 B，若 μ 相同，A 对小车向左的摩擦力大于 B 对小车向右的摩擦力，故 C 向左运动',
      ],
    }),
  },
  {
    id: 'arc-track',
    label: '小球滑上可动 1/4 圆弧槽',
    problem: {
      title: '小球滑上可动圆弧轨道',
      text: '光滑水平面上静置一质量为 3 kg、半径为 2 m 的光滑四分之一圆弧轨道，质量为 1 kg 的小球以水平初速度 6 m/s 滑上圆弧轨道。',
      conditions: [
        '水平面与圆弧轨道内壁均光滑',
        '轨道质量 M = 3 kg，半径 R = 2 m，可自由滑动',
        '小球质量 m = 1 kg，水平初速度 v_0 = 6 m/s',
      ],
      questions: ['求小球到达最高点时两者的共同水平速度', '观察水平方向动量守恒与机械能守恒'],
      uncertainties: [],
    },
    spec: physicsSceneSchema.parse({
      version: 1,
      templateId: 'movable_arc_track',
      title: '可动 1/4 圆弧轨道',
      summary: '小球滑上光滑可动圆弧槽，到达最高点时与槽水平共速。',
      gravity: 10,
      duration: 5,
      dt: 0.01,
      ground: { y: 0, length: 24, defaultFriction: 0, restitution: 0.9, frictionZones: [] },
      walls: [],
      bodies: [
        {
          kind: 'ball',
          id: 'ball',
          label: '小球 m',
          mass: 1,
          radius: 0.26,
          position: [-3.2, 0.26, 0],
          velocity: [6, 0, 0],
          friction: 0,
          restitution: 1,
          color: '#e85d3f',
          fixed: false,
        },
        {
          kind: 'arc_track',
          id: 'track',
          label: '圆弧槽 M',
          mass: 3,
          radius: 2.0,
          position: [0.5, 0, 0],
          velocity: [0, 0, 0],
          facing: 'left',
          movable: true,
          friction: 0,
          color: '#0ea5a4',
        },
      ],
      connectors: [],
      events: [],
      parameters: [
        { id: 'm', label: '小球质量 m', unit: 'kg', value: 1, min: 0.5, max: 6, step: 0.5, target: 'body:ball.mass' },
        { id: 'M', label: '轨道质量 M', unit: 'kg', value: 3, min: 1, max: 10, step: 0.5, target: 'body:track.mass' },
        { id: 'v0', label: '初速度 v_0', unit: 'm/s', value: 6, min: 2, max: 12, step: 0.5, target: 'body:ball.vx' },
      ],
      conservationNotes: [
        '系统水平方向不受外力，水平总动量 P_x 守恒',
        '最高点处小球相对轨道静止，二者水平速度均为 m v_0 / (m + M)',
      ],
    }),
  },
  {
    id: 'recoil',
    label: '空中炮弹爆炸反冲（平抛分离）',
    problem: {
      title: '运动中炮弹爆炸分成两块',
      text: '炮弹在距地面高 5 m 处水平向右飞行，初速度为 4 m/s。在 t = 0.2 s 时爆炸分成质量为 1 kg 的甲块和 3 kg 的乙块，爆炸瞬间产生水平内力冲量。',
      conditions: [
        '初始高度 h = 5 m，爆炸前水平速度 v_0 = 4 m/s',
        'm_甲 = 1 kg，m_乙 = 3 kg',
        '爆炸时间极短，水平方向动量守恒',
        'g = 10 m/s²，不计空气阻力',
      ],
      questions: ['比较爆炸前后系统的水平总动量', '观察甲、乙两块的落地点间距'],
      uncertainties: [],
    },
    spec: physicsSceneSchema.parse({
      version: 1,
      templateId: 'recoil_explosion',
      title: '空中爆炸反冲实验',
      summary: '炮弹在空中水平爆炸分裂为甲、乙两块，验证瞬时内力不改变水平总动量。',
      gravity: 10,
      duration: 2.2,
      dt: 0.01,
      ground: { y: 0, length: 30, defaultFriction: 0.5, restitution: 0.15, frictionZones: [] },
      walls: [],
      bodies: [
        {
          kind: 'ball',
          id: 'A',
          label: '甲块',
          mass: 1,
          radius: 0.25,
          position: [-2.2, 5.0, 0],
          velocity: [4, 0, 0],
          friction: 0.5,
          restitution: 0.15,
          color: '#e85d3f',
          fixed: false,
        },
        {
          kind: 'ball',
          id: 'B',
          label: '乙块',
          mass: 3,
          radius: 0.36,
          position: [-1.55, 5.0, 0],
          velocity: [4, 0, 0],
          friction: 0.5,
          restitution: 0.15,
          color: '#2f6feb',
          fixed: false,
        },
      ],
      connectors: [],
      events: [
        {
          kind: 'explosion',
          time: 0.2,
          bodyA: 'A',
          bodyB: 'B',
          impulse: 6,
          direction: [1, 0, 0],
          label: '炮弹在空中水平爆炸分离',
        },
      ],
      parameters: [
        { id: 'v0', label: '炸前速度 v_0', unit: 'm/s', value: 4, min: 0, max: 10, step: 0.5, target: 'body:A.vx' },
        { id: 'J', label: '爆炸冲量 I', unit: 'N·s', value: 6, min: 1, max: 16, step: 1, target: 'event:0.impulse' },
        { id: 'h', label: '爆炸高度 h', unit: 'm', value: 5, min: 2, max: 10, step: 0.5, target: 'body:A.y' },
      ],
      conservationNotes: [
        '爆炸瞬间内力远大于重力，水平总动量 P_x 守恒',
        '爆炸将化学能转化为机械能，系统总动能显著增加',
      ],
    }),
  },
  {
    id: 'incline-collision',
    label: '斜面下滑后水平面碰撞',
    problem: {
      title: '下斜面后在水平面碰撞',
      text: '物块 A 从倾角 30°、长度 4 m 的斜面上滑下，滑到光滑水平面后与静止的物块 B 发生碰撞，右侧有弹性挡板。',
      conditions: [
        '斜面倾角 θ = 30°，长度 L = 4 m，动摩擦因数 μ = 0.1',
        '水平面光滑，右侧 x = 6 m 处有弹性挡板',
        'm_A = 2 kg，m_B = 2 kg',
      ],
      questions: ['求物块 A 滑到斜面底端的速度', '观察 A、B 碰撞及碰挡板反弹的多过程'],
      uncertainties: [],
    },
    spec: physicsSceneSchema.parse({
      version: 1,
      templateId: 'incline_collision',
      title: '斜面下滑与水平碰撞',
      summary: '多过程力学场景：斜面匀加速下滑 -> 水平面碰撞 -> 挡板反弹。',
      gravity: 10,
      duration: 6,
      dt: 0.01,
      ground: { y: 0, length: 24, defaultFriction: 0, restitution: 0.9, frictionZones: [] },
      walls: [{ id: 'W1', label: '弹性挡板', x: 6.2, height: 2.2, thickness: 0.3, restitution: 1 }],
      bodies: [
        {
          kind: 'incline',
          id: 'ramp',
          label: '斜面',
          angleDeg: 30,
          length: 4.0,
          position: [-2.0, 0, 0],
          facing: 'right',
          friction: 0.1,
          color: '#64748b',
        },
        {
          kind: 'block',
          id: 'A',
          label: '滑块 A',
          mass: 2,
          size: [0.65, 0.5, 0.65],
          position: [-4.9, 1.85, 0],
          velocity: [0, 0, 0],
          friction: 0,
          restitution: 1,
          color: '#e85d3f',
          fixed: false,
        },
        {
          kind: 'block',
          id: 'B',
          label: '滑块 B',
          mass: 2,
          size: [0.65, 0.5, 0.65],
          position: [1.5, 0.25, 0],
          velocity: [0, 0, 0],
          friction: 0,
          restitution: 1,
          color: '#2f6feb',
          fixed: false,
        },
      ],
      connectors: [],
      events: [],
      parameters: [
        { id: 'muRamp', label: '斜面摩擦 μ', unit: '', value: 0.1, min: 0, max: 0.5, step: 0.05, target: 'body:ramp.friction' },
        { id: 'mA', label: 'A 质量 m_A', unit: 'kg', value: 2, min: 0.5, max: 8, step: 0.5, target: 'body:A.mass' },
        { id: 'mB', label: 'B 质量 m_B', unit: 'kg', value: 2, min: 0.5, max: 8, step: 0.5, target: 'body:B.mass' },
        { id: 'e', label: '碰撞恢复系数 e', unit: '', value: 1, min: 0, max: 1, step: 0.1, target: 'all.restitution' },
      ],
      conservationNotes: [
        '下滑阶段重力与摩擦力做功，水平碰撞阶段 A、B 系统水平动量守恒',
        '撞击固定挡板时挡板提供外力冲量，系统动量反向',
      ],
    }),
  },
  {
    id: 'rebound',
    label: '竖直下落撞地反弹（动量定理）',
    problem: {
      title: '钢球竖直下落碰地反弹',
      text: '质量为 0.5 kg 的小球从离地 3.2 m 高处由静止下落，与地面碰撞后反弹。调节地面恢复系数 e 观察动量变化量 Δp 与冲量。',
      conditions: [
        '小球质量 m = 0.5 kg，初始高度 h = 3.2 m',
        '重力加速度 g = 10 m/s²，不计空气阻力',
        '地面恢复系数 e 可调',
      ],
      questions: ['求落地前瞬间速度与反弹速度', '用动量定理计算碰撞前后动量变化量 Δp'],
      uncertainties: [],
    },
    spec: physicsSceneSchema.parse({
      version: 1,
      templateId: 'free_fall_rebound',
      title: '自由下落与碰地反弹',
      summary: '直观观察下落、触地反弹时的速度符号反转与动量变化量 Δp。',
      gravity: 10,
      duration: 4,
      dt: 0.01,
      ground: { y: 0, length: 16, defaultFriction: 0, restitution: 0.72, frictionZones: [] },
      walls: [],
      bodies: [
        {
          kind: 'ball',
          id: 'ball',
          label: '钢球',
          mass: 0.5,
          radius: 0.3,
          position: [0, 3.2, 0],
          velocity: [0, 0, 0],
          friction: 0,
          restitution: 0.72,
          color: '#e85d3f',
          fixed: false,
        },
      ],
      connectors: [],
      events: [],
      parameters: [
        { id: 'h', label: '释放高度 h', unit: 'm', value: 3.2, min: 0.8, max: 8, step: 0.2, target: 'body:ball.y' },
        { id: 'm', label: '小球质量 m', unit: 'kg', value: 0.5, min: 0.1, max: 5, step: 0.1, target: 'body:ball.mass' },
        { id: 'e', label: '反弹系数 e', unit: '', value: 0.72, min: 0, max: 1, step: 0.05, target: 'ground.restitution' },
      ],
      conservationNotes: [
        '反弹时速度反向，动量变化量大小 |Δp| = m(v_1 + v_2)，注意正方向符号',
      ],
    }),
  },
  {
    id: 'vertical-spring-impact', label: '落块撞上弹簧钢板',
    problem: {title:'竖直弹簧与落块',text:'竖直轻弹簧下端固定，上端支撑质量为 m 的静止钢板。质量为 m 的物块从板上方 h 处自由落下，碰后粘连，共同下移 x₀ 至最低点 Q。', conditions:[], questions:['求碰后速度与弹性势能的增加量。'], uncertainties:[]},
    spec: makeVerticalSpringScene({kind:'vertical_spring_impact',plateMass:1,fallingMass:1,gravity:10,dropHeight:1,travelToLowest:0.5,stiffness:null,representative:true}),
  },
  {
    id:'incline-spring-impact', label:'斜面弹簧与两物块碰撞',
    problem:{title:'斜面上的弹簧与碰撞',text:'光滑固定斜面向右升高，底端固定的轻弹簧连接物块 A。A 原先静止，弹簧压缩 ℓ。等质量物块 B 从弹簧原长处静止释放，沿坡下滑，与 A 完全非弹性碰撞但不粘连。',conditions:[],questions:['碰后会不会分离？'],uncertainties:[]},
    spec:makeSpringImpactScene({kind:'incline_spring_impact',massA:1,massB:1,angleDeg:30,gravity:10,compression:1,stiffness:null,release:{from:'natural_length'},initialDownSpeed:0,uphill:'right',contact:'unbonded',representative:true}),
  },
  {
    id: 'flight-arc-plank',
    label: '平抛入弧、滑上木板',
    problem: {
      title: '固定圆弧与自由木板',
      text: '物块从右侧以 1 m/s 水平向左抛出，沿切线进入半径 0.4 m 的固定圆弧，入口半径向左上方与水平成 30°。物块质量 1 kg，从最低点向右滑上光滑地面上静止的足够长木板。板质量 0.5 kg，最终速度 2 m/s，g = 10 m/s²。',
      conditions: [], questions: ['求平抛落差、最低点压力及轨道摩擦功。'], uncertainties: [],
    },
    spec: makeMotionScene({kind:'motion_stages',mass:1,gravity:10,stages:[
      {kind:'horizontal_flight',speed:1,direction:'left',drop:null},
      {kind:'fixed_arc',radius:0.4,entryElevationDeg:30,exitDirection:'right',smooth:false,entrySpeed:null,bottomSpeed:null,frictionWork:null},
      {kind:'sliding_plank',mass:0.5,direction:'right',entrySpeed:null,finalCommonSpeed:2,kineticFriction:null},
    ]}),
  },
];

export function physicsStudioExample(id?: string): PhysicsStudioExample {
  return PHYSICS_STUDIO_EXAMPLES.find((item) => item.id === id) ?? PHYSICS_STUDIO_EXAMPLES[0];
}

/**
 * Deterministic fallback recipe matcher when AI model is unconfigured or fails.
 * Picks the closest template object composition from problem text & conditions.
 */
export function matchPhysicsTemplate(problem: StudyProblem): PhysicsSceneSpec {
  const joined = [problem.title, problem.text, ...problem.conditions, ...problem.questions].join(' ');
  let base = PHYSICS_STUDIO_EXAMPLES[0].spec;
  if (/圆弧|弧形|弧槽|人船/.test(joined)) {
    base = physicsStudioExample('arc-track').spec;
  } else if (/平板车|木板|板块|弹簧/.test(joined)) {
    base = physicsStudioExample('spring-cart').spec;
  } else if (/爆炸|炮弹|礼花|反冲/.test(joined)) {
    base = physicsStudioExample('recoil').spec;
  } else if (/斜面|斜坡|倾角/.test(joined)) {
    base = physicsStudioExample('incline-collision').spec;
  } else if (/下落|坠|缓冲|反弹|碰地|落地|蹦床/.test(joined) && !/两球|两滑块|小车|追/.test(joined)) {
    base = physicsStudioExample('rebound').spec;
  } else {
    base = physicsStudioExample('collision').spec;
  }

  const spec: PhysicsSceneSpec = structuredClone(base);
  spec.title = problem.title.slice(0, 120) || spec.title;
  if (/完全非弹性|粘在一起|粘合|共速/.test(joined)) {
    spec.templateId = 'inelastic_collision';
    for (const b of spec.bodies) {
      if ('restitution' in b) b.restitution = 0;
    }
    const eParam = spec.parameters.find((p) => p.target === 'all.restitution');
    if (eParam) eParam.value = 0;
  }
  return physicsSceneSchema.parse(spec);
}
