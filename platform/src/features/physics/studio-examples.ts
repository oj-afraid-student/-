import { withSymbols } from './symbols';
import { resolveSymbols } from './symbolic-plan';
import { makeMechanismScene } from './mechanisms';
import { mechanismSchema } from './mechanism-schema';
import {makeSpringImpactScene,makeVerticalSpringScene} from './spring-impact';
import { makeMotionScene } from './motion-stages';
import { makeInclineCollisionScene } from './incline-collision';
import type { StudyProblem } from '@/shared/study-contract';
import { physicsSceneSchema, type PhysicsSceneSpec } from './scene-spec';

export interface PhysicsStudioExample {
  id: string;
  label: string;
  problem: StudyProblem;
  spec: PhysicsSceneSpec;
}

function experiment(
  id: string,
  title: string,
  text: string,
  question: string,
  model: unknown,
): PhysicsStudioExample {
  const input = resolveSymbols(model,text);
  return {
    id,
    label: title,
    problem: { title, text, conditions: [], questions: [question], uncertainties: [] },
    spec: withSymbols(makeMechanismScene(mechanismSchema.parse(input.model)),input.symbols),
  };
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
  experiment(
    'arc-transfer', '弹簧释放 · 弹性碰撞与可动圆弧',
    '1. 如图所示，置于光滑水平面上的轻弹簧左端固定，右端放置质量为2m的小球A，小球A置于弹簧原长位置。质量为m的小球B和质量为4m，半径为R的光滑四分之一圆弧体C静止在足够长的光滑水平面上，圆弧体C的水平面侧与地面的连接处相切。用力向左推动小球A压缩弹簧，由静止释放小球A后A与小球B发生弹性碰撞，小球B运动到圆弧体的最高点时，恰好与圆弧体相对静止。两小球均可视为质点，重力加速度为g。',
    '求弹簧初始弹性势能、B 与 C 第一次分离时 B 的速率、B 首次到达底端时对 C 的压力。',
    {kind:'arc_transfer',massA:'2m',massB:'m',arcMass:'4m',radius:'R',gravity:'g',direction:'right',spring:true,entry:{kind:'top'}},
  ),
  experiment(
    'flight-arc-impact', '两球弹性碰撞 · 平抛与竖直圆弧',
    '小球 A、B 静放在光滑水平平台上。A 向右运动，与 B 发生弹性碰撞。A 从平台左边缘飞出，落到低 h=0.8 m 的地面时距左边缘的水平位移 x=0.4 m。B 从平台右边缘飞出，沿切线进入固定的竖直光滑圆弧轨道的 D 点，恰好能通过最高点 C。B 的质量 m₂=2 kg，轨道半径 R=0.4 m，OD 与竖直方向的夹角 θ=60°，g=10 m/s²。',
    '求 A 碰后速度、B 在 D 点对轨道的压力、A 碰前的速度和质量。',
    {kind:'flight_arc_impact',height:0.8,distance:0.4,radius:0.4,angleDeg:60,massB:2,gravity:10,direction:'right'},
  ),
  experiment(
    'pendulum-cart', '绳摆碰撞 · 可动圆弧小车',
    '质量 M=3 kg 的小车静止在光滑水平面上，左侧为长 s=2 m 的粗糙水平轨道，右侧为半径 R=0.25 m 的光滑四分之一圆弧。质量 m₀=1 kg 的物块静止在车的最左端，质量 m=0.5 kg 的小球用长 L=1.8 m 的轻绳悬挂于 O 点。将小球拉至与 O 等高，由静止释放，在最低点与物块发生弹性碰撞。碰后撤去小球。水平轨道动摩擦因数 μ=0.1，g=10 m/s²。',
    '求小球与物块碰撞前瞬间小球的速度大小，观察物块与小车的后续运动。',
    { kind: 'string_pendulum', gravity: 10, length: 1.8, angleDeg: 90, bobMass: 0.5, direction: 'right',
      hit: { blockMass: 1, restitution: 1, removeBob: true,
        cart: { cartMass: 3, distance: 2, radius: 0.25, friction: 0.1 } } },
  ),
  experiment(
    'spring-belt',
    '弹簧释放、倾斜传送带与斜抛',
    '左端固定的弹簧储能 4.5 J，将质量 1 kg 的滑块沿光滑水平导轨向右弹出。滑块平滑进入倾角 30°、长度 8 m 的传送带，带速 8 m/s，顺时针转动。动摩擦因数为 √3/2，g=10 m/s²。滑块从顶端飞出后落地。求离带速度、电机多做的功，以及使落点不随储能变化的最小弹性势能。',
    '调节弹性势能，观察滑块在何处达到带速以及落点如何变化。',
    {
      kind: 'belt_motion',
      mass: 1,
      length: 8,
      angleDeg: 30,
      direction: 'right',
      beltSpeed: 8,
      friction: Math.sqrt(3) / 2,
      entry: { kind: 'spring', energy: 4.5 },
      landingDrop: 'entry',
    },
  ),
  experiment(
    'reverse-belt',
    '水平传送带上的折返',
    '水平传送带长 4 m，上表面以 2 m/s 向右运动。质量 1 kg 的小物块从右端以 3 m/s 向左滑上，动摩擦因数为 0.2，g=10 m/s²。',
    '物块从哪一端离开？',
    {
      kind: 'belt_motion',
      mass: 1,
      length: 4,
      angleDeg: 0,
      direction: 'left',
      beltSpeed: -2,
      friction: 0.2,
      entry: { kind: 'speed', speed: 3 },
    },
  ),
  experiment(
    'arc-plank-spring',
    '符号题 · 可动圆弧木板与弹簧',
    '光滑水平面上，质量为 m 的长木板静止，左端为半径为 R 的四分之一光滑圆弧，在 B 点与水平部分相切。右端固定轻弹簧，弹簧自由端在 D 点上方。BC = CD = R，BC 段光滑，CD 段均匀粗糙。质量为 m 的小物块 Q 静止在 B 点，质量为 m 的小物块 P 从 A 点上方 R 处静止下落，沿切线进入圆弧。P 和 Q 碰后粘在一起，第二次到达 C 点时相对木板静止。重力加速度为 g。',
    '求碰撞前木板的位移、碰撞中损失的机械能与最大弹性势能。',
    { kind:'arc_plank_spring', boardMass:'m', massP:'m', massQ:'m', radius:'R', drop:'R',
      bc:'R', cd:'R', gravity:'g', stop:'second_C', stiffness:null, friction:null },
  ),
  experiment(
    'pendulum-board',
    '可动悬点摆 · 木板多次碰壁',
    '质量 m₁=4 kg 的滑块 C 套在光滑水平杆上，用长 L=2.25 m 的轻绳连接质量 m₀=1 kg 的小球 A。光滑地面上有质量 M=4 kg 的足够长木板 Q，右端放质量 m=2 kg 的物块 B，动摩擦因数 μ=0.2。木板左侧 x 处有固定挡板 P，碰后速度大小不变、方向反向。将滑块 C 向左移动，让轻绳水平拉直，同时静止释放。A 到最低点与 B 弹性碰撞，此后不再相碰。g=10 m/s²。',
    '求滑块移动距离、碰后 B 的速度和木板撞挡板 n 次后静止所需的 x。',
    {
      kind: 'wall_board',
      entry: { kind: 'moving_pendulum', massA: 1, massC: 4, length: 2.25 },
      massB: 2, boardMass: 4, gravity: 10, friction: 0.2, wallSide: 'left',
    },
  ),
  experiment(
    'return-belt',
    '曲面下滑 · 传送带折返与弹簧锁定',
    '左侧光滑台面上弹簧左端固定，右端连接质量 M=2 kg 的物块 A。中间水平传送带长 l=1 m，以 v=2 m/s 逆时针转动。右边光滑曲面上质量 m=1 kg 的物块 B 自高度 h=1 m 静止释放，带面动摩擦因数 μ=0.2。A 初始静止在平衡位置，与 B 发生对心弹性碰撞。每次碰后 A 回到平衡位置时立即锁定，下一次碰撞前解锁。g=10 m/s²。',
    '求 B 首次碰前速率、能否返回曲面和第 n 次碰后速率。',
    {
      kind: 'return_belt',
      entry: { kind: 'drop', height: 1 },
      massA: 2, massB: 1, length: 1, beltSpeed: 2, friction: 0.2, gravity: 10,
      lockAtEquilibrium: true,
    },
  ),
  experiment(
    'spring-cart-arc',
    '弹簧分离 · 滑上小车与半圆上行',
    '光滑水平轨道右端与固定半圆轨道相切，半径 R=0.32 m。两个静止物块质量分别为 m_A=2 kg、m_B=1 kg，中间夹着未拴接的压缩弹簧。剪断细绳后 A 向左滑上静止小车，B 向右恰好通过半圆轨道最高点。地面光滑，车面与水平轨道等高，车长 L=0.5 m，动摩擦因数 μ=0.2，1 kg≤M≤3.5 kg，g=10 m/s²。',
    '求 B 在最低点对轨道的压力、初始弹性势能和 A 在小车上滑动产生的热量 Q。',
    {
      kind: 'spring_cart_arc',
      massA: 2,
      massB: 1,
      radius: 0.32,
      length: 0.5,
      friction: 0.2,
      gravity: 10,
      massRange: [1, 3.5],
      arcSide: 'right',
      topCondition: 'critical_contact',
    },
  ),
  experiment(
    'free-plank',
    '板块模型 · 共速与滑离',
    '质量 2 kg 的滑块以 5 m/s 从左端滑上静止的平板车。车质量 3 kg，长 4.8 m，地面光滑，板面动摩擦因数为 0.2，g=10 m/s²。',
    '多大的相对初速会使滑块滑离？',
    {
      kind: 'free_plank',
      mass: 2,
      boardMass: 3,
      length: 4.8,
      friction: 0.2,
      velocity: 5,
      boardVelocity: 0,
    },
  ),
  experiment(
    'spring-release',
    '弹簧释放与双车反冲',
    '光滑水平面上两车紧靠着压缩的轻弹簧，均静止。左车质量 2 kg，右车质量 1 kg，释放后弹性势能 3 J 全部转化为两车动能，弹簧与车不相连。',
    '比较双车的动量变化与动能。',
    {
      kind: 'separation',
      massA: 2,
      massB: 1,
      initialSpeed: 0,
      spring: true,
      release: { kind: 'energy', value: 3 },
    },
  ),
  experiment(
    'person-boat',
    '人船模型 · 质心守恒',
    '质量 60 kg 的人沿静止的 180 kg 小船向右行走 4 m 后停止，历时 4 s，水的阻力不计。',
    '人在岸上的观察者看来前进了多远？',
    { kind: 'relative_walk', mass: 60, boardMass: 180, direction: 'right', distance: 4, time: 4 },
  ),
  experiment(
    'free-wedge',
    '滑块与可动斜面',
    '质量 3 kg 的光滑斜面静置于光滑水平面，倾角 30°，斜边长 4 m。质量 1 kg 的物块从顶端静止释放，向右下滑，g=10 m/s²。',
    '物块到达底端时斜面移动多远？',
    { kind: 'free_wedge', mass: 1, boardMass: 3, direction: 'right', angleDeg: 30, length: 4 },
  ),
  experiment(
    'chain',
    '连续正碰 · 弹碰与粘连',
    '光滑水平面上，质量分别为 3 kg、1 kg、2 kg 的三个滑块 A、B、C 依次排开，相邻间距 2 m。A 向右以 4 m/s 撞上静止的 B，发生弹性碰撞，随后 B 与静止的 C 碰撞并粘连。',
    '对比改成两次弹性碰撞时的能量变化。',
    {
      kind: 'line_impacts',
      objects: [
        { id: 'A', mass: 3, x: -2, v: 4 },
        { id: 'B', mass: 1, x: 0, v: 0 },
        { id: 'C', mass: 2, x: 2, v: 0 },
      ],
      impacts: [
        { a: 'A', b: 'B', e: 1 },
        { a: 'B', b: 'C', e: 0 },
      ],
      alternateElastic: true,
    },
  ),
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
  {
    id: 'incline-baffle',
    label: '斜面 L 型挡板木板与滑块多次碰撞',
    problem: {
      title: '斜面木板挡板与滑块多次碰撞',
      text: '放置在足够长斜面（倾角 37°）上的 L 型木板 B 上表面光滑、下表面粗糙（μ=0.5），下端有一挡板。质量 1 kg 的滑块 A 置于 B 上表面，距挡板 L=3 m，B 质量 2 kg。撤去外力后 A 与挡板发生多次弹性碰撞，g = 10 m/s²。',
      conditions: [
        '斜面倾角 θ = 37°，g = 10 m/s²',
        'm_A = 1 kg，m_B = 2 kg，初始间距 L = 3 m',
        'B 上表面光滑，B 与斜面间 μ = 0.5',
      ],
      questions: ['求第 1 次碰撞后木板 B 的速率', '求第 2 次碰撞前最大间距与前 3 次碰撞摩擦生热'],
      uncertainties: [],
    },
    spec: makeInclineCollisionScene({
      kind: 'incline_collision',
      angleDeg: 37,
      facing: 'right',
      gravity: 10,
      massA: 1,
      massB: 2,
      gap: 3,
      velocityA: 0,
      velocityB: 0,
      frictionA: 0,
      frictionB: 0.5,
      onBoard: true,
      restitution: 1,
      maxImpacts: 3,
      representative: false,
    }),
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
