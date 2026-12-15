import { readArcTransfer } from './physics-arc-transfer';
import { readFlightArcImpact } from './physics-flight-arc';
import { readPendulum } from './physics-pendulum';
import {
  FLIGHT_ARC_PROTOCOL,
  INCLINE_COLLISION_PROTOCOL,
  PENDULUM_PROTOCOL,
  TWO_BLOCKS_PLANK_PROTOCOL,
  buildFocusedMomentumPrompt,
  detectMomentumFamilies,
  normalizeModelPayload,
  normalizePrimitiveScene,
  readInclineCollision,
  readSpringBumperCart,
  readTwoBlocksPlank,
} from './physics-momentum-router';
import { resolveSymbols } from '@/features/physics/symbolic-plan';
import { withSymbols, substituteSymbols, type DemoSymbol } from '@/features/physics/symbols';
import {
  readSymbolic,
  hasSymbolicData,
  isArcPlank,
  SYMBOL_PROTOCOL,
  ARC_PLANK_PROTOCOL,
} from './physics-symbolic';
import { readRepeated, repeatedKind, REPEATED_PROTOCOL, type Repeated } from './physics-repeated';
import { localObservations, recognizePhysicsLocally } from './physics-local';
import { CART_ARC_PROTOCOL, isCartArc, readCartArc } from './physics-cart-arc';
import type { SpringCartArc } from '@/features/physics/transport-schema';
import { readBeltTilt } from './physics-belt-diagram';
import {
  checkTransport,
  needsBelt,
  readSpringBelt,
  symbolicBoat,
  needsMovingPlankReview,
  needsImpactReview,
  TRANSPORT_PROTOCOL,
} from './physics-transport';
import { authorPhysicsScene, type GeneratedScene } from './physics-author';
import { graphDetail } from './physics-graph-crop';
import { extractPhysicsDiagramCrop } from './physics-diagram-crop';
import { composeGeneralPhysicsScene } from './physics-general-composer';
import { ImpactInputError } from '@/features/physics/impact-models';
import 'server-only';
import { physicsSceneSchema, type PhysicsSceneSpec } from '@/features/physics/scene-spec';
import { z } from 'zod';
import { makeMechanismScene } from '@/features/physics/mechanisms';
import { mechanismSchema, type Mechanism } from '@/features/physics/mechanism-schema';
import { ApiError } from '@/server/http';
import type { StudyProblem } from '@/shared/study-contract';
import { MODEL_TIMEOUT_MS } from '@/shared/api/timeouts';
import { modelJson, type ModelContent } from './model';
import { logAi } from './trace';

const PHYSICS_SCENE_SYSTEM_PROMPT = `你是高中物理仿真建模助手。你的任务是根据题目文字和题图，严格使用系统预设的“模板物体”拼装一个可运行的物理仿真场景 JSON（禁止自由生成顶点或网格）。

可用模板物体 (bodies 数组中每项的 kind)：
1. "ball"：小球/钢球/篮球/子弹。字段：kind, id, label, mass(kg), radius(0.1~1.5), position:[x,y,0], velocity:[vx,vy,0], friction, restitution(0~1), color, fixed(false)
2. "block"：滑块/木块。字段：kind, id, label, mass(kg), size:[w,h,d], position:[x,y,0], velocity:[vx,vy,0], friction, restitution(0~1), color, fixed(false), onPlankId?(若在平板车上填平板车id)
3. "plank"：平板车/长木板/带挡板木板（L型或U型）。字段：kind, id, label, mass, length(2~14), thickness(0.35), depth(1.2), position:[x,0.18,0], velocity:[vx,0,0], groundFriction, topFriction, restitution, wheeled(true/false), baffle?("left"|"right"|"both"，端部立式挡板), baffleHeight?(默认0.62), baffleThickness?(默认0.18), color
4. "arc_track"：1/4圆弧槽/圆弧轨道。字段：kind, id, label, mass, radius(1~4), position:[x,0,0], velocity:[0,0,0], facing("left"|"right"), movable(true/false), friction, color
5. "incline"：固定斜面。字段：kind, id, label, angleDeg(10~60), length(2~10), position:[底端x,0,0], facing("left"|"right"), friction, color
6. "conveyor"：水平传送带。字段：kind, id, label, length(3~12), speed(m/s), position:[x,0,0], friction, color

可选连接件 (connectors)：
- {"kind":"spring","id":"S1","label":"轻弹簧","bodyA":"A","bodyB":"B","stiffness":40,"restLength":2.5,"initialCompression":1.0,"releaseTime":0.2}

可选瞬时事件 (events)：
- {"kind":"explosion","time":0.2,"bodyA":"A","bodyB":"B","impulse":6,"direction":[1,0,0],"label":"瞬时爆炸"}
- {"kind":"impulse","time":0.2,"bodyId":"A","impulse":[4,0,0],"label":"瞬时冲量"}

坐标约定：
- 地面位于 y = 0（ground.y = 0）。放在地面的 block 的 y = size[1]/2，ball 的 y = radius，plank 的 y = thickness/2，arc_track 与 incline 的 y = 0。
- 放置在 plank 上的 block 的 y = plank.position[1] + plank.thickness/2 + block.size[1]/2，且设置 onPlankId。
- 碰撞物初始间距控制在 1.5~6 m，确保在 duration(3~8s) 内发生题目描述的物理过程。
- 若题干只有符号（如 m、2m、v_0）没有具体数值，请取简洁的代表数值（如 m=1, 2m=2, v_0=4, g=10）并在 parameters 中提供可调滑块（target 支持 "body:<id>.mass", "body:<id>.vx", "body:<id>.y", "all.restitution", "ground.defaultFriction", "ground.restitution", "body:<plankId>.topFriction", "spring:<id>.stiffness", "event:0.impulse"）。

只输出合法 JSON 对象，符合以下顶层字段：
{
  "version": 1,
  "templateId": "elastic_collision|inelastic_collision|recoil_explosion|block_on_plank|spring_cart|movable_arc_track|incline_collision|free_fall_rebound|bullet_block|conveyor_belt|custom_scene",
  "title": "场景标题",
  "summary": "一句话物理过程说明",
  "gravity": 10,
  "duration": 5,
  "dt": 0.01,
  "ground": { "y": 0, "length": 24, "defaultFriction": 0, "restitution": 0.8, "frictionZones": [] },
  "walls": [],
  "bodies": [...],
  "connectors": [],
  "events": [],
  "parameters": [...],
  "conservationNotes": ["关于动量守恒或机械能的观察要点"]
}`;

// Some vision responses use "type" for the model discriminator. Limit the
// alias to this object. Nested fields and all physical checks stay unchanged.
function canonicalModel(raw: unknown) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    'kind' in raw ||
    !('type' in raw) ||
    typeof raw.type !== 'string'
  )
    return raw;
  const { type, ...rest } = raw;
  return { ...rest, kind: type };
}

const planSchema = z.object({
  text: z.string().trim().min(1).max(10000),
  model: z.preprocess(
    (value) => {
      const raw = canonicalModel(value);
      if (!raw || typeof raw !== 'object' || !('kind' in raw) || raw.kind !== 'collision_graph')
        return raw;
      const data = raw as Record<string, unknown>;
      const stop = z
        .discriminatedUnion('source', [
          z.object({ source: z.literal('extended_line') }),
          z.object({ source: z.literal('axis_label'), time: z.number().positive() }),
          z.object({ source: z.literal('tick_spacing'), intervals: z.number().positive() }),
        ])
        .safeParse(data.stopReading);
      if (!stop.success) return { ...data, stopB: undefined };
      const reading = stop.data;
      const t = Number(data.impactTime);
      const stopB =
        reading.source === 'axis_label'
          ? reading.time
          : reading.source === 'tick_spacing'
            ? t * reading.intervals
            : (t * Number(data.initialA)) / (Number(data.initialA) - Number(data.beforeA));
      return { ...data, stopB };
    },
    z.union([
      mechanismSchema,
      z.object({ kind: z.literal('other') }),
      z.object({ kind: z.literal('compose') }),
      z.object({ kind: z.literal('incomplete'), missing: z.string().min(1).max(300) }),
    ]),
  ),
});

const VERTICAL_SPRING_PROTOCOL =
  'vertical_spring_impact：轻弹簧下端固定在地面，上接原先静止的板，物块从板正上方自由落下，碰后粘连或明确共速下行，求至首次最低点。字段 plateMass, fallingMass, gravity, dropHeight(释放点到未碰钢板的高度 h), travelToLowest(碰后板到最低点下移量 x₀，未给填null), stiffness(仅明确给出k时填写，否则null), representative(是否用了符号代表数值)。无 angleDeg、无斜面。独立保留 h 与 x₀，x₀ 不是钢板原先的静压缩量。有 x₀ 或 k 任一即可求解。符号题中的明确符号量可用正的代表数值，例如 m=1、h=1、x₀=0.5、g=10（representative=true），保留给定比例和数值；不可凭空补全原题未给的物理条件。碰撞时长只用于分析冲量，不从选项读取碰后速度或力。';

const SPRING_IMPACT_PROTOCOL = `${VERTICAL_SPRING_PROTOCOL}
incline_spring_impact：光滑固定斜面上，弹簧底端固定、另一端连接原先静止的下方物块 A，上方自由物块 B 沿坡撞 A，发生完全非弹性碰撞。明确“不粘连”也是此模型，碰后用接触力判定，不能因没有永久粘住而拒绝。字段 massA,massB,gravity,angleDeg(正数),uphill(斜面升高方向 left/right),compression(A 静止时弹簧压缩量),stiffness(仅给出数值 k 时填写，其余null，程序由平衡条件求得),release(若 B 从弹簧原长位置出发用 {"from":"natural_length"}；给出到 A 的沿坡距离则 {"from":"gap","distance":数值}),initialDownSpeed(释放取0),contact(不粘连取unbonded，粘在一起取bonded)，representative(用了符号代表值为true)。只有 k 数值已知时 compression 可为null。不把选择项用作数值条件。纯符号题 m、ℓ、θ、g 可用 1 kg、1 m、30°、10 m/s²，保留所有比例；不要将未知 k 也替为1。先核对是否为光滑、A 连着底端弹簧且原先平衡、碰后共速。若这些条件不成立，不套用此机制。
spring_bumper：光滑水平直线上两物块 A（左）、B（右）通过轻弹簧相互压缩再分离，弹簧另一端不固定在墙上。字段 massA,massB,velocityA,velocityB(向右为正，B 向左运动取负),stiffness(未给取null),cart(若分离后其中一物块继续滑上轨道一侧的光滑地面小车/长木板，填 {"side":"left"或"right","mass":小车质量,"length":车长,"friction":动摩擦因数,"gravity":10}，无小车填null)。最大弹性势能、分离速度及上小车后的相对滑动均由程序精确求解。普通瞬时正碰仍使用 line_impacts。`;

const LINE_IMPACT_PROTOCOL = `line_impacts：两到五个质点在光滑水平直线上按顺序正碰、粘连、与右挡板反弹。字段 shape（题中是小球取ball，滑块或小车取block）,objects=[{id,mass,x,v}]（id 用 A、B、C 等短英文字母，按位置从左到右，x为初始位置米，向右v为正，相向速度有负号），impacts=[{a,b,e}]（每次碰撞一项，右挡板用b="wall"，弹碰1、粘连0、碰撞类型未定用null供滑动探索），wallX=右挡板坐标或null，alternateElastic=题目是否另问“若均为弹性碰撞”。不能把备选答案填成已知。在仅给质量比时用对应系数的 kg 代表值；未给间距只作演示可依次间隔2m，并在 text 中注明。若已知某次碰后速度，请在对应 impacts 项加 afterA、afterB（分别对应该项的 a、b，向右正，停下填0）；若已知单个物体所受冲量大小或动量改变量，填 impulseMagnitude。题目末问若也明确给冲量（如 given the magnitude of the impulse），同样按代表值把这个约束写入 impulseMagnitude，碰后速度给了就不能丢掉。字母速度 2u、3u 等保持比例并根据图示确定正负。只给确知量，未知留null，未给恢复系数必须填 e:null，由程序反推。题干只给动量时用动量除以质量得到初速，若初动能为E可用代表速率保持比例。三球连续弹碰求中间球最优质量也用 line_impacts，两次 e 都为1，未定的中间质量先取首球质量。 光滑直线碰撞、结合、粘扣粘连优先用本协议。运动单位 cm/s 换成 m/s。已给动量变化量 Δp 就是冲量，务必填 impulseMagnitude=|Δp|。相向运动、碰后分开都属于碰撞。粘连后的整体如 AB 与 C 碰撞，应引用原物体 B 与 C，程序自动合并质量，禁止新增 AB。速度图有摩擦减速用 collision_graph。`;

const GENERAL_DEMO_VALUE_RULE =
  '通用演示取值原则：题干中的纯符号量（如 m、M、v₀、L、R、μ、θ、g）或定性描述（如「足够长」「足够大」「一定初速度」「适当间距」等未给具体数字的量）不算缺少条件，请由你直接选取一组物理上自洽、严格保持题给比例的合理演示数值填入对应字段（如质量 1~4 kg、初速 2~6 m/s、足够长轨道/木板/小车 4~8 m、摩擦因数 0.1~0.3、g=10），不要因此返回 incomplete。';

const PLAN_PROMPT = `从物理题原图和用户文字读取已知条件，挑选下列可复用模型。只输出 JSON {"text":"可供学生核对的题干及图上读数，保留问题","model":{...}}。用户明确修改的数据优先。选项是待判断的命题，绝不能当成已知。使用 SI 单位，符号量按下述约定填写。${GENERAL_DEMO_VALUE_RULE} 可用协议如下，按完整题干匹配，包括单位转换与矢量正负号：
${SYMBOL_PROTOCOL}
${ARC_PLANK_PROTOCOL}
${REPEATED_PROTOCOL}
${CART_ARC_PROTOCOL}
${TWO_BLOCKS_PLANK_PROTOCOL}
${INCLINE_COLLISION_PROTOCOL}
${FLIGHT_ARC_PROTOCOL}
${PENDULUM_PROTOCOL}
arc_transfer 适用于光滑水平面上初静止且可平移的光滑四分之一圆弧体 C。B 直接滑上它，或 A 先与静止 B 弹性正碰。允许固定端弹簧释放入射球。字段为 massA（不碰撞则 null）、massB、arcMass（C 的质量）、radius、gravity、direction（入弧方向 right 或 left）、spring（布尔）和 entry。恰好到弧顶与 C 相对静止用 entry={"kind":"top"}，已知相对上升高度用 {"kind":"rise","height":高度}，给入射球碰前速率用 {"kind":"speed","speed":速率}，给弹簧储能用 {"kind":"energy","energy":储能}。只取一种已知条件，保留质量倍数、半径与重力加速度的符号，初速或储能可由相对静止条件反求。无需木板长度、摩擦因数或支点。
${LINE_IMPACT_PROTOCOL}
${SPRING_IMPACT_PROTOCOL}
straight_flight：自由抛体（含斜抛、同高落地、竖直上抛），或固定水平/倾斜直轨单段或多段运动、可在末端沿切线飞出。mass,gravity,speed(初速大小),direction(left/right),angleDeg(运动直线或抛出方向相对水平，有符号，向下为负),segments=[{length:该段沿轨距离,friction:动摩擦因数,appliedForce:沿运动方向外加力，逆向为负，不含重力及摩擦}]，单独抛体用空数组。shape 取原题的ball或block。landingDrop 为飞出点到落点的竖直落差，同高为0；只有轨道运动则null。只适用于已知这些数据，且直轨各段共线的过程。涉及圆弧请选 motion_stages。
motion_stages：可组合的运动阶段。适用独立平抛、固定圆弧下滑至最低点、在静止且足够长的木板上滑到共速（地面光滑），或这些阶段依次相接。若出现“平抛沿切线入固定圆弧”“圆弧底端滑上木板”优先组合；逐阶段对照全题，不能删掉阶段，不能拿木板当传送带。输出 shape(小球ball、物块block),mass(运动物体kg),gravity,stages 数组。按题中先后只选实际出现的阶段：
{"kind":"horizontal_flight","speed":水平抛出速率,"direction":"left或right，按图箭头","drop":给定落差或null}
{"kind":"fixed_arc","radius":实际半径,"entryElevationDeg":入口半径相对水平的仰角（半圆最高点入口取90，与圆心等高取0，低于圆心取负）,"exitDirection":"最低点运动向left或right","entrySpeed":直接给定或null,"criticalTop":半圆最高点恰好通过/压力为零时填true否则false,"smooth":轨道本身被说明光滑才true，不要把地面光滑当作轨道光滑,"kineticFriction":圆弧段明确给出的动摩擦因数或null,"frictionWork":给定总功或null,"bottomSpeed":已知或null}
{"kind":"sliding_plank","mass":板质量,"direction":"物块上板向left或right","entrySpeed":给定的上板物块速率或null,"finalCommonSpeed":给定的最终共速或自由木板在此过程中达到的最大速率，否则null,"kineticFriction":已知板面动摩擦因数或null,"impact":若圆弧底端先与另一静止滑块碰撞后再由被撞滑块滑上木板，填{"targetMass":被撞滑块质量,"restitution":弹性碰撞1或非弹性0}，否则null}
待求量一律填null，程序会通过连接条件反推。若给木板最终共速，轨道摩擦功、弧底速度和板面摩擦因数都可留null，不能因此返回incomplete。右上入口与左上入口关于竖直方向镜像，均可沿切线入轨。先从最低点出口接在哪一侧读取 exitDirection。入口若高于圆心，入轨切线水平分量与出轨方向相反；若低于圆心，两者同向。逐段与原图箭头核对后再填写，禁止把全程统一写成同一方向。不适用于轨道自身移动、滑出短板、轨道中途脱离等机制。
vertical_impact：单个物体竖直撞地、反弹或缓冲停止。字段 mass(kg，克除以1000),gravity(未给取10并注明),incoming,outgoing,contactTime(秒，未给填null),bufferFraction(仅在题目另外比较加缓冲层后停止且限力为原支持力某比例时填分数，其余null)。incoming/outgoing 各用 {"kind":"height","value":从静止下落/反弹的高度} 或 {"kind":"speed","value":给出的速率大小}，停下用speed=0。速率只填写非负大小。只给碰前碰后速度而未给接触时间时，同样可求动量变化，contactTime填null即可。优先传题中原始量，不代算。比较题以原工况为主，不可混用两种工况。
rod_fall：光滑地面上底球自由滑动，两球由定长轻杆相连，上球从竖直平衡向左下摆并弹性触地。字段 upperMass,lowerMass,length,gravity。仅符号量可取基准 m=1 kg、L=1 m、g=10，严格保持系数与质量比，并在 text 中说明。
force_graph：水平合力随时间分段线性变化。字段 mass,initialSpeed,knots。knots 是 [[秒,牛],...]，包含原点、各拐点与末点。向下的纵坐标有负号，注意时间轴交点。
collision_graph：水平面上 A 匀减速撞上静止的 B，之后分别匀减速直至停止。字段 massB,impactTime,initialA,beforeA,afterA,afterB,stopReading。beforeA 是碰撞竖虚线与 A 碰前实线的交点纵坐标，区别于 t=0 的 initialA。只沿 B 碰后实线追踪到横轴，不能取 A 的停止点。如果 A 碰前斜线的虚线延长线也落到 B 的终点，则 stopReading={"source":"extended_line"}，优先使用此几何关系，程序自行求时间，不要自己估算。只有横轴明确标有 B 停止时间数字才用 {"source":"axis_label","time":数值}；其余可用明确的轴距比例 {"source":"tick_spacing","intervals":原点到B终点长度除以原点到碰撞点长度}。请在 text 中记录读数和对应线段，勿写推算值。勿把虚线当实际运动或把选项的摩擦系数当已知。
arc_stick_belt：从光滑固定四分之一圆弧顶端静止下滑，底端撞上静止物体并粘连，水平带向右，到右端恰好共速再飞出。字段 radius,length（带长）,beltSpeed,massA,massB,gravity。
${TRANSPORT_PROTOCOL}
model.kind 必须取对应英文名；如确实属于其中一类但缺数据或读不清，返回 {"kind":"incomplete","missing":"请补充的具体读数"}。只要现有模型无法表达完整题意（含多弹簧拓扑、非恒力、由事件触发的受力变化、需要自定受力的碰撞前后过程等），但条件足以建模，返回 {"kind":"compose"} 进入自由编写流程：可以自行组织物体、弹簧拓扑、分段外力（时间和状态的数学表达式）、阶段切换条件、正碰与粘连。禁止为匹配预设而删减条件。只有通用受力方案也难以描述的轨道几何如圆弧、斜面、木板、传送带需用装置拼装时返回 {"kind":"other"}。`;

// A physically possible graph can still contain a misread ordinate. Verify the readings independently.
async function verifyCollisionGraph(
  first: z.infer<typeof planSchema> | null,
  content: ModelContent,
  photo: string,
) {
  const readings = first ? [first] : [];
  const crop = await graphDetail(photo).catch(() => null);
  const evidence: ModelContent =
    crop && Array.isArray(content)
      ? [
          ...content,
          { type: 'text', text: '第二张为自动截取的局部，请与原图对照定位曲线和坐标。' },
          { type: 'image_url', image_url: { url: crop.url } },
        ]
      : content;

  if (crop?.ratios) {
    const scaleRead = z.object({
      text: z.string().min(1).max(8000),
      massB: z.number().positive(),
      impactTime: z.number().positive(),
      initialA: z.number().positive(),
      ordinateLabels: z
        .array(
          z
            .union([
              z.number(),
              z
                .string()
                .regex(/^\d+(?:\.\d+)?$/)
                .transform(Number),
            ])
            .pipe(z.number().nonnegative()),
        )
        .min(2)
        .max(30),
      stopReading: z.union([
        z.object({ source: z.literal('extended_line') }),
        z.object({ source: z.literal('axis_label'), time: z.number().positive() }),
        z.object({ source: z.literal('tick_spacing'), intervals: z.number().positive() }),
      ]),
    });
    const result = scaleRead.safeParse(
      await modelJson(
        '从原题和图像局部只读取坐标标定，不计算质量、摩擦力、其他速度或解题。只输出 JSON：{"text":"忠实转录原题文字和问题，不推算","massB":题干已知的B质量kg,"impactTime":碰撞时刻秒,"initialA":第一条实线在纵轴上的速度,"ordinateLabels":[纵轴旁全部印刷速度刻度值，包括0],"stopReading":{"source":"extended_line"}}。仅当B的停止点确与碰前实线的虚线延长线落点相同才用extended_line；明确标注时用{"source":"axis_label","time":停止时刻}，否则用{"source":"tick_spacing","intervals":B停止时间与碰撞时间之比}。',
        evidence,
        1000,
        { timeoutMs: 23000, disableThinking: true },
      ),
    );
    if (result.success) {
      const observed = result.data;
      const model = {
        kind: 'collision_graph',
        massB: observed.massB,
        initialA: observed.initialA,
        impactTime: observed.impactTime,
        stopReading: observed.stopReading,
      } as Record<string, unknown>;
      for (const key of ['beforeA', 'afterA', 'afterB'] as const) {
        const estimate = crop.ratios[key] * observed.initialA;
        const candidates = [...new Set(observed.ordinateLabels)].filter(
          (v) => Math.abs(v - estimate) < 0.035 * observed.initialA,
        );
        if (candidates.length === 1) model[key] = candidates[0];
      }
      // The pre-impact line and B stop at the same intercept exactly when these two ratios agree.
      const predictedIntercept = observed.initialA / (observed.initialA - Number(model.beforeA));
      if (
        Math.abs(predictedIntercept - crop.ratios.stopRatio) <
        Math.max(0.03, 0.015 * crop.ratios.stopRatio)
      )
        model.stopReading = { source: 'extended_line' };
      const measured = planSchema.safeParse({ text: observed.text, model });
      if (
        measured.success &&
        measured.data.model.kind === 'collision_graph' &&
        Math.abs(measured.data.model.stopB / observed.impactTime - crop.ratios.stopRatio) <
          0.08 * crop.ratios.stopRatio
      )
        return measured.data;
    }
  }
  const instructions = [
    '先逐项读坐标：第一条实线左端 initialA、右端 beforeA；碰撞竖线处，标 B 实线的左端 afterB、标 A 实线的左端 afterA。沿实线水平对照纵轴刻度。不要读选项。',
    '按线段反向复核：从 B 和 A 各自的停止点向左追踪到碰撞时刻，再从碰前实线右端追踪到初始时刻。区分纵轴刻度、虚线和实线。',
  ];
  if (!first)
    instructions.push(
      '逐个列出实线的两端坐标，以碰撞竖线左侧的线为碰前，右侧为碰后。只在核对实线标记后填写相应物体。',
    );
  for (const method of instructions) {
    const raw = await modelJson(
      '你独立核对高中物理速度时间图，只输出合法 JSON。' +
        method +
        '返回 {"text":"题干与核对读数","model":{"kind":"collision_graph","massB":数值,"impactTime":数值,"initialA":数值,"beforeA":数值,"afterA":数值,"afterB":数值,"stopReading":对象}}。stopReading 优先记录证据：B 停止点与碰前斜线延长线落点重合用 {"source":"extended_line"}，横轴明确写出停止时刻时用 {"source":"axis_label","time":数值}，否则按刻度间距比用 {"source":"tick_spacing","intervals":原点至B终点距离/原点至碰撞时刻距离}。尊重用户明确更正的数值。',
      evidence,
      1200,
      { timeoutMs: 23000, disableThinking: true },
    );
    const result = planSchema.safeParse(raw);
    if (!result.success || result.data.model.kind !== 'collision_graph') continue;
    const current = result.data.model;
    const fields = [
      'initialA',
      'beforeA',
      'afterA',
      'afterB',
      'impactTime',
      'stopB',
      'massB',
    ] as const;
    for (const previous of readings) {
      const model = previous.model;
      if (
        model.kind === 'collision_graph' &&
        fields.every((k) => Math.abs(model[k] - current[k]) < 1e-5)
      )
        return previous;
    }
    readings.push(result.data);
  }
  throw new ApiError(
    'MODEL_OUTPUT',
    422,
    '碰撞速度图的两次读数不一致，请补充碰撞前后 A、B 的速度和 B 的停止时刻。',
  );
}

// A second, short reading is only needed for a photo whose two-body
// collision would otherwise be left to a free restitution slider.
async function reviewUnderdeterminedImpact(
  model: Extract<Mechanism, { kind: 'line_impacts' }>,
  content: ModelContent,
) {
  const [hit] = model.impacts;
  if (
    model.objects.length !== 2 ||
    model.impacts.length !== 1 ||
    hit.b === 'wall' ||
    hit.e != null ||
    hit.afterA != null ||
    hit.afterB != null ||
    hit.impulseMagnitude != null
  )
    return;
  const prompt =
    '只复核原图碰撞题的已知量。通读题干及各小问，尤其是最后一问的附加条件。选项、要求证明的结论和待求量一律忽略。不要解题。若原文明确给出其中一物体碰撞前后动量变化量、碰撞冲量大小、或已知的碰后速度（含停止），逐字引用该短语并转换为下列数值；否则用空字符串和 null。只输出 JSON {"evidence":"原文短语","impulseMagnitude":非负数或null,"afterA":碰后有符号速度或null,"afterB":碰后有符号速度或null}。向右为正。A、B 分别指 ' +
    hit.a +
    '、' +
    hit.b +
    '。符号量使用与这些初态相同的比例 ' +
    JSON.stringify(model.objects);
  const number = z.number().nullish();
  const result = z
    .object({
      evidence: z.string().trim().max(250),
      impulseMagnitude: number,
      afterA: number,
      afterB: number,
    })
    .safeParse(
      await modelJson(prompt, content, 500, { timeoutMs: MODEL_TIMEOUT_MS, disableThinking: true }),
    );
  if (!result.success) return;
  const { evidence, impulseMagnitude, afterA, afterB } = result.data;
  if (!evidence || /选项|[A-D][.、]|下列|求证|show that/i.test(evidence)) return;
  if (
    impulseMagnitude != null &&
    impulseMagnitude > 0 &&
    /动量(?:的)?变化|冲量|Δp|impulse/i.test(evidence)
  )
    hit.impulseMagnitude = impulseMagnitude;
  if (/碰后|碰撞后|停止|静止|after|rest|stops/i.test(evidence)) {
    if (afterA != null) hit.afterA = afterA;
    if (afterB != null) hit.afterB = afterB;
  }
}

function buildObservedScene(model: Mechanism, description: string, tilt?: 'upLeft' | 'upRight') {
  checkTransport(model, description, tilt);
  // Keep the same stage representation for a single stationary long board
  // as for one reached via a track. A finite or moving board needs its own solver.
  if (
    model.kind === 'free_plank' &&
    model.boardVelocity === 0 &&
    model.length == null &&
    model.offset == null &&
    model.friction &&
    model.commonTime == null &&
    model.velocity !== 0 &&
    !model.representative &&
    /足够长|很长/.test(description)
  ) {
    model = {
      kind: 'motion_stages',
      shape: model.shape,
      mass: model.mass,
      gravity: model.gravity,
      stages: [
        {
          kind: 'sliding_plank',
          mass: model.boardMass,
          direction: model.velocity > 0 ? 'right' : 'left',
          entrySpeed: Math.abs(model.velocity),
          finalCommonSpeed: null,
          kineticFriction: model.friction,
        },
      ],
    };
  }
  if (model.kind === 'incline_spring_impact') {
    if (/不(?:粘|黏)(?:连|在一起)/.test(description)) model = { ...model, contact: 'unbonded' };
    // Keep the release point linked to the equilibrium compression for symbolic problems.
    if (
      model.release.from === 'gap' &&
      /(?:从|自)(?:弹簧(?:的)?)?原长(?:度)?(?:位置|处)(?:由|从)?(?:静止)?(?:释放|下滑|出发)/.test(
        description,
      )
    )
      model = { ...model, release: { from: 'natural_length' } };
  }
  if (model.kind === 'motion_stages' || model.kind === 'straight_flight') {
    const block = /物块|滑块|木块|方块|小块/.test(description);
    const ball = /小球|钢球|弹球|圆球|球体/.test(description);
    if (block !== ball) model.shape = block ? 'block' : 'ball';
  }
  if (model.kind === 'motion_stages') {
    const required = [
      [/平抛|水平抛出/, 'horizontal_flight'],
      [/圆弧轨道|沿圆弧/, 'fixed_arc'],
      [/滑上(?:长)?木板|木板获得的最大速度/, 'sliding_plank'],
    ] as const;
    for (const [mentioned, kind] of required)
      if (mentioned.test(description) && !model.stages.some((s) => s.kind === kind))
        throw new ImpactInputError('已识别题干中的运动阶段没有全部进入计算，请逐段核对。');
  }
  return makeMechanismScene(model);
}

// Recover literal observations if the planner rejects a problem while attempting to solve it.
// The constraint solver alone decides whether the measured directions, speeds and forces fit.
async function extractMotionObservations(content: ModelContent) {
  const prompt = `你是物理题数据录入员。逐字抄录，不推理切线方向、可行性、摩擦功或速度，也不要解题。若题目只涉及平抛、固定圆弧下滑、光滑地面上长木板三个过程的一个或几个，输出 JSON：
{"text":"题干和原图中能直接看出的方向","model":{"kind":"motion_stages","mass":物体质量,"gravity":重力加速度,"shape":"block或ball","stages":[]}}。
按原文顺序把实际出现的阶段填进 stages。字段只录直接给出的数，未知填 null。
抛出：{"kind":"horizontal_flight","speed":水平初速度大小,"direction":"按抛出箭头填right或left","drop":A到入口的落差或null}。
固定圆弧：{"kind":"fixed_arc","radius":半径,"entryElevationDeg":入口半径比水平方向高的度数（低于取负）,"exitDirection":"按底端速度或木板所在侧填left或right","smooth":明说轨道光滑才为true,"entrySpeed":null,"bottomSpeed":null,"frictionWork":null,"kineticFriction":null}，若题目直接给了对应值，替换相应null。
木板：{"kind":"sliding_plank","mass":板质量,"direction":"滑上板时向left或right","entrySpeed":给定则填否则null,"finalCommonSpeed":给定共速或板的最大速率否则null,"kineticFriction":给定则填否则null}。
其他机制、未说明或无法从原图辨认的必需方向、质量、半径、角度，请返回 {"unavailable":"原因"}；不得省略过程或补造数值。`;
  return planSchema.safeParse(
    await modelJson(prompt, content, 2000, { timeoutMs: MODEL_TIMEOUT_MS, disableThinking: true }),
  );
}

function bindScene(result: GeneratedScene, symbols: DemoSymbol[]): GeneratedScene {
  const spec = withSymbols(result.spec, symbols);
  if (!spec.symbols?.length) return result;
  return {
    ...result,
    spec,
    verification: '已识别符号题。实验参数中的演示值可调，原题给出的比例保持不变。',
  };
}

// A representative speed can be too small to clear a segment, or too
// large to fit a board. Try another scale only for declared free symbols.
// Measured data and the terminal conditions always go through the same solver.
function chooseExample(
  model: Mechanism,
  symbols: DemoSymbol[],
  description: string,
  tilt?: 'upLeft' | 'upRight',
) {
  if (!symbols.length) return { spec: buildObservedScene(model, description, tilt), symbols };
  try {
    return { spec: buildObservedScene(structuredClone(model), description, tilt), symbols };
  } catch (error) {
    if (!(error instanceof ImpactInputError || error instanceof z.ZodError)) throw error;
    for (const [unit, factor] of [
      ['m/s', 2],
      ['m/s', 0.5],
      ['m/s', 4],
      ['m', 2],
      ['m', 0.5],
      ['J', 4],
      ['J', 0.25],
    ] as const) {
      if (!symbols.some((s) => s.unit === unit)) continue;
      const adjusted = symbols.map((s) =>
        s.unit === unit ? { ...s, value: s.value * factor } : s,
      );
      const parsed = mechanismSchema.safeParse(substituteSymbols(model, adjusted));
      if (!parsed.success) continue;
      try {
        return { spec: buildObservedScene(parsed.data, description, tilt), symbols: adjusted };
      } catch (reason) {
        if (!(reason instanceof ImpactInputError || reason instanceof z.ZodError)) throw reason;
      }
    }
    throw error;
  }
}

function constraintScene(text: string, corrections: string): GeneratedScene | null {
  const input =
    readArcTransfer(text, corrections) ??
    readFlightArcImpact(text, corrections) ??
    readPendulum(text, corrections) ??
    readSpringBumperCart(text, corrections) ??
    readTwoBlocksPlank(text, corrections) ??
    readInclineCollision(text, corrections);
  if (!input) return null;
  const { model } = input;
  let spec: PhysicsSceneSpec;
  try {
    spec = makeMechanismScene(model);
  } catch (error) {
    if (!(error instanceof ImpactInputError || error instanceof z.ZodError)) throw error;
    // A failed match must not suppress the other transcription and planning paths.
    logAi('physics-scene.constraint_unresolved', { kind: model.kind });
    return null;
  }
  const verification =
    model.kind === 'arc_transfer'
      ? '按圆弧体可水平移动计算，已联立相对运动和水平动量守恒。'
      : model.kind === 'flight_arc_impact'
        ? '已由两条平抛轨迹和恰好过顶条件反推碰撞前的质量与速度。'
        : model.kind === 'spring_bumper'
          ? '已联立弹簧压缩分离与物块滑上小车的水平动量守恒过程。'
          : model.kind === 'two_blocks_plank'
            ? '已建立双滑块与带挡板长木板的分阶段共速与动量守恒模型。'
            : model.kind === 'incline_collision'
              ? '已沿斜面建立倾斜坐标与多次碰撞动力学模型。'
              : model.hit
                ? '已按固定悬点和轻绳约束计算摆动，碰撞按题设处理。'
                : '已按固定悬点和绳长计算单摆运动。';
  logAi('physics-scene.constraints', {
    kind: model.kind,
    assumptions: 'assumptions' in model ? model.assumptions.length : 0,
  });
  return bindScene(
    { spec, source: 'template', recognizedText: text, verification: spec.preview ?? verification },
    input.symbols,
  );
}

function symbolicScene(text: string): GeneratedScene | null {
  const input = readSymbolic(text);
  if (!input) return null;
  try {
    const { spec, symbols } = chooseExample(input.model, input.symbols, text);
    logAi('physics-scene.symbolic', { kind: input.model.kind, count: input.symbols.length });
    return bindScene(
      { spec, source: 'template', recognizedText: text, verification: '已按题目边界条件计算。' },
      symbols,
    );
  } catch (error) {
    if (error instanceof ImpactInputError)
      throw new ApiError('VALIDATION_ERROR', 422, error.message);
    if (error instanceof z.ZodError) return null;
    throw error;
  }
}

function repeatedScene(
  model: Repeated,
  recognizedText: string,
  source: GeneratedScene['source'],
): GeneratedScene {
  try {
    const spec = makeMechanismScene(model);
    logAi('physics-scene.repeated', { kind: model.kind, source });
    return {
      spec,
      recognizedText,
      source,
      verification:
        model.kind === 'wall_board'
          ? '已按相对滑动、触壁和共速的先后顺序计算木板运动。'
          : '已按传送带相对速度、碰撞与平衡位置锁定条件计算往返运动。',
    };
  } catch (reason) {
    if (reason instanceof ImpactInputError)
      throw new ApiError('VALIDATION_ERROR', 422, reason.message);
    if (reason instanceof z.ZodError)
      throw new ApiError('VALIDATION_ERROR', 422, '请核对物体质量、装置长度和速度的数值与单位。');
    throw reason;
  }
}

function cartArcScene(
  model: SpringCartArc,
  recognizedText: string,
  source: GeneratedScene['source'],
): GeneratedScene {
  try {
    const spec = makeMechanismScene(model);
    logAi('physics-scene.cart_arc', { source });
    return {
      spec,
      recognizedText,
      source,
      verification: '已分别计算 A 滑上小车和 B 沿半圆上行的运动，最高点按恰好保持接触处理。',
    };
  } catch (reason) {
    if (reason instanceof ImpactInputError)
      throw new ApiError('VALIDATION_ERROR', 422, reason.message);
    if (reason instanceof z.ZodError)
      throw new ApiError(
        'VALIDATION_ERROR',
        422,
        '请核对两物块质量、车长与圆轨道半径的数值和单位。',
      );
    throw reason;
  }
}

// mergeDiagramReview copies a verified observation into conditions, diagram
// and supplements. The last copy isn't an instruction to override the first.
// Preserve independent edits and corrections, including in mixed requests.
function physicsInput(problem: StudyProblem): StudyProblem {
  if (!problem.supplements?.length) return problem;
  const supplements = problem.supplements.filter(
    (note) =>
      !problem.conditions.includes(note.text) ||
      !problem.diagram?.some(
        (d) => d.source !== 'uncertain' && d.claim === note.text && d.evidence === note.evidence,
      ),
  );
  return { ...problem, supplements };
}

function correctionText(problem: StudyProblem) {
  return (
    problem.supplements
      ?.map((s) => s.text)
      .reverse()
      .join('。') ?? ''
  );
}

export async function generatePhysicsScene(
  submitted: StudyProblem,
  photo?: string,
): Promise<GeneratedScene> {
  const problem = physicsInput(submitted);
  // Several recovery paths can request OCR. A request may decode its own photo once.
  let pending: Promise<string> | undefined;
  const localText = () =>
    (pending ??= photo ? recognizePhysicsLocally(photo) : Promise.resolve(''));
  try {
    return await planScene(problem, localText, photo);
  } catch (error) {
    // Study tasks can carry a long but incomplete caption. If the planner
    // fails, the photo can still provide the apparatus and its data.
    if (
      photo &&
      error instanceof ApiError &&
      [
        'MODEL_OUTPUT',
        'VALIDATION_ERROR',
        'MODEL_CONFIG',
        'MODEL_UPSTREAM',
        'MODEL_RATE_LIMIT',
        'MODEL_TIMEOUT',
      ].includes(error.code)
    ) {
      const ocr = await localText();
      if (ocr) {
        const evidence = [problem.text, ...problem.conditions, ...problem.questions, ocr]
          .filter(Boolean)
          .join('。');
        const recovered = constraintScene(evidence, correctionText(problem));
        if (recovered) return recovered;
      }
    }
    // A photo-only submission can lose the apparatus even before a valid
    // transcription exists. Recover only if all required readings are present.
    if (
      photo &&
      !problem.supplements?.length &&
      !problem.text.trim() &&
      !problem.conditions.length &&
      error instanceof ApiError &&
      ['MODEL_OUTPUT', 'VALIDATION_ERROR'].includes(error.code)
    ) {
      const text = await localText();
      const model = readCartArc(text);
      if (model) return cartArcScene(model, text, 'template');
    }
    // A provider outage should not disable readable textbook exercises.
    // Do not bypass corrections or replace a physical inconsistency with a preset.
    if (!(error instanceof ApiError) || problem.supplements?.length) throw error;
    const invalidOutput = error.code === 'MODEL_OUTPUT';
    if (
      !invalidOutput &&
      !['MODEL_CONFIG', 'MODEL_UPSTREAM', 'MODEL_RATE_LIMIT', 'MODEL_TIMEOUT'].includes(error.code)
    )
      throw error;
    const known = [problem.text, ...problem.conditions].filter(Boolean).join('。').trim();
    const text = known || (await localText());
    const restored = text && symbolicScene(text);
    if (restored) return restored;
    const local = text && (await localObservations(text, photo));
    if (!local) throw error;
    try {
      return {
        spec: buildObservedScene(local, text),
        recognizedText: text,
        source: 'template',
        verification:
          (invalidOutput ? '在线方案不完整。已按' : '在线模型不可用。已按') +
          (known ? '题干' : '本地图片识别结果') +
          '生成，请核对读数与方向。',
      };
    } catch (reason) {
      if (reason instanceof ImpactInputError)
        throw new ApiError('VALIDATION_ERROR', 422, reason.message);
      if (reason instanceof z.ZodError) throw error;
      throw reason;
    }
  }
}

async function planScene(
  problem: StudyProblem,
  localText: () => Promise<string>,
  photo?: string,
): Promise<GeneratedScene> {
  const userText = JSON.stringify({
    title: problem.title,
    text: problem.text,
    conditions: problem.conditions,
    questions: problem.questions,
    diagram: problem.diagram,
    supplements: problem.supplements,
  });
  const diagramCrop = photo ? await extractPhysicsDiagramCrop(photo).catch(() => null) : null;
  if (diagramCrop) {
    logAi('physics-scene.diagram_crop', {
      width: diagramCrop.width,
      height: diagramCrop.height,
      coverage: diagramCrop.coverage,
    });
  }
  const content: ModelContent = photo
    ? [
        { type: 'text', text: userText },
        { type: 'image_url', image_url: { url: photo } },
        ...(diagramCrop
          ? [
              {
                type: 'text' as const,
                text: '第二张图是从用户上传题图中自动裁切放大的二维物理装置示意图。请先对照该二维图确认装置几何结构（半圆/圆弧轨道、弹射器/弹簧、单摆、平台、木板/小车及运动方向），再选择对应的结构化物理模型，切勿忽略圆弧/半圆轨道。',
              },
              { type: 'image_url' as const, image_url: { url: diagramCrop.url } },
            ]
          : []),
      ]
    : userText;

  const known = [problem.text, ...problem.conditions].filter(Boolean).join('。');
  const evidence = [known, ...problem.questions].filter(Boolean).join('。');
  const allowLocal = !problem.supplements?.length;
  // Recover the apparatus before generic plans can discard a trajectory or treat an anchor as a body.
  const corrections = correctionText(problem);
  const author = async (reason: string) => {
    // Give a complete authored plan priority, but keep a labelled demonstration
    // if its own transcription was readable and the force program fails.
    let demonstration: GeneratedScene | undefined;
    const authored = await authorPhysicsScene(content, reason, (transcript) => {
      const recovered = constraintScene([evidence, transcript].join('。'), corrections);
      if (recovered?.spec.preview) {
        demonstration = recovered;
        return null;
      }
      return recovered;
    });
    return 'missing' in authored && demonstration ? { result: demonstration } : authored;
  };
  const constrained = constraintScene(evidence, corrections);
  if (constrained && !constrained.spec.preview) return constrained;
  if (
    photo &&
    (constrained ||
      known.trim().length < 10 ||
      /轻绳|单摆|摆球|细线|圆弧体|四分之一圆弧|弧面体|平台.{0,10}飞出/.test(known))
  ) {
    const ocr = await localText();
    const recovered = ocr && constraintScene([evidence, ocr].join('。'), corrections);
    if (recovered) return recovered;
  }
  if (constrained) return constrained;
  const symbolic = allowLocal && symbolicScene(evidence);
  if (symbolic) return symbolic;
  let reviewArc = isArcPlank(evidence);
  const repeated = allowLocal && readRepeated(evidence);
  if (repeated) return repeatedScene(repeated, problem.text || evidence, 'template');
  let reviewRepeat = repeatedKind(evidence);
  const possibleRepeat =
    (/挡板/.test(known) && /木板/.test(known)) ||
    (/传送带/.test(known) && /弹簧/.test(known) && /碰撞/.test(known));
  if (photo && allowLocal && (reviewArc || reviewRepeat || possibleRepeat || !known.trim())) {
    const ocr = await localText();
    const bySymbols = ocr && symbolicScene(evidence + ' ' + ocr);
    if (bySymbols) return bySymbols;
    reviewArc ||= isArcPlank(ocr);
    const observed = ocr && readRepeated(evidence + ' ' + ocr);
    if (observed) return repeatedScene(observed, problem.text || ocr, 'template');
    reviewRepeat ??= repeatedKind(ocr);
  }
  const cartArc = !problem.supplements?.length && readCartArc(evidence);
  if (cartArc) return cartArcScene(cartArc, problem.text || evidence, 'template');
  // A transfer from the study page can omit a measurement in the photo.
  // Keep the supplied text first and never override an explicit correction.
  if (photo && !problem.supplements?.length && isCartArc(evidence)) {
    const ocr = await localText();
    const recovered = ocr && readCartArc(evidence + ' ' + ocr);
    if (recovered) return cartArcScene(recovered, ocr, 'template');
  }
  const local = !problem.supplements?.length && readSpringBelt(known);
  if (local && !photo) {
    try {
      return {
        spec: buildObservedScene(local, known),
        source: 'template',
        verification: '已从题干读取弹簧、导轨与传送带参数。',
        recognizedText: problem.text,
      };
    } catch (reason) {
      if (!(reason instanceof ImpactInputError || reason instanceof z.ZodError)) throw reason;
    }
  }
  let reviewCartArc = false;
  const readRepeatPrompt =
    '只读取题干、问题与图中明确的装置参数。用 JSON {"text":"完整题干和问题","model":{...}}。缺条件返回 incomplete，不得用简化装置省掉反弹、折返或锁定。\n' +
    SYMBOL_PROTOCOL +
    '\n' +
    REPEATED_PROTOCOL;
  const readArcPrompt =
    '核对原图上切点、粗糙区、弹簧自由端、粘连和返回条件。输出 JSON {"text":"题干和小问","model":{"kind":"arc_plank_spring",...}}，若条件不符返回 model.kind 为 incomplete 并填写 missing。\n' +
    SYMBOL_PROTOCOL +
    '\n' +
    ARC_PLANK_PROTOCOL;
  let prompt = reviewArc ? readArcPrompt : reviewRepeat ? readRepeatPrompt : PLAN_PROMPT;
  let correction = '';
  let studentError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await modelJson(prompt + correction, content, 2000, {
      timeoutMs: MODEL_TIMEOUT_MS,
      disableThinking: true,
    });
    const transcription = z.object({ text: z.string() }).safeParse(raw);
    const transcribed = transcription.success ? transcription.data.text : '';
    const combined = [evidence, transcribed].join('。');
    const fromText = transcribed && constraintScene(combined, corrections);
    if (fromText) return fromText;
    const corrected = [corrections, combined].join('。');
    const input = resolveSymbols(
      raw && typeof raw === 'object' && 'model' in raw
        ? normalizeModelPayload(canonicalModel(raw.model))
        : null,
      corrected,
    );
    const parsed = planSchema.safeParse({ text: transcribed, model: input.model });
    const apparatus = [known, transcribed].join(' ');
    const kind = parsed.success ? parsed.data.model.kind : undefined;
    // The transcription can be complete even when the proposed model was rejected.
    const recoveredSymbols =
      allowLocal && transcribed && symbolicScene(evidence.trim() ? combined : transcribed);
    if (recoveredSymbols) return recoveredSymbols;
    if (reviewArc || isArcPlank(combined) || kind === 'arc_plank_spring') {
      if (
        parsed.success &&
        parsed.data.model.kind === 'arc_plank_spring' &&
        isArcPlank(combined) &&
        /第二次|第\s*2\s*次|再次|返回/.test(combined)
      ) {
        try {
          const spec = makeMechanismScene(parsed.data.model);
          return bindScene(
            {
              spec,
              recognizedText: transcribed,
              source: 'ai',
              verification: '已复核粘连、压缩和返回条件。',
            },
            input.symbols,
          );
        } catch (reason) {
          if (reason instanceof ImpactInputError)
            throw new ApiError('VALIDATION_ERROR', 422, reason.message);
          if (!(reason instanceof z.ZodError)) throw reason;
        }
      }
      const validation = mechanismSchema.safeParse(input.model);
      const fields = validation.success
        ? ''
        : validation.error.issues
            .slice(0, 5)
            .map((issue) => issue.path.join('.'))
            .join(', ');
      logAi('physics-scene.arc_plank_review', {
        attempt: attempt + 1,
        fields,
        parsed: parsed.success,
      });
      if (!attempt) {
        reviewArc = true;
        prompt = readArcPrompt;
        correction = fields ? '\n请按原图重新核对并补齐模型字段 ' + fields : '';
        continue;
      }
      throw new ApiError(
        'VALIDATION_ERROR',
        422,
        '请核对圆弧木板的质量关系、下落高度、光滑与粗糙区间，以及第二次到达 C 的条件。可以直接用字母表示。',
      );
    }
    if (attempt === 0 && hasSymbolicData(combined) && kind === 'incomplete') {
      correction =
        '\n请复核哪些量以符号给出，保留可独立选取的字母，不要要求提供这些量的具体数值。' +
        SYMBOL_PROTOCOL;
      continue;
    }
    const repeatedType = repeatedKind(combined) ?? reviewRepeat;
    if (repeatedType || kind === 'wall_board' || kind === 'return_belt') {
      const observed = allowLocal && readRepeated(combined);
      if (observed) return repeatedScene(observed, problem.text || transcribed, 'template');
      if (parsed.success) {
        const m = parsed.data.model;
        if ((m.kind === 'wall_board' || m.kind === 'return_belt') && m.kind === repeatedType) {
          const missingPendulum =
            m.kind === 'wall_board' &&
            m.entry.kind !== 'moving_pendulum' &&
            /轻绳|最低点/.test(combined);
          const missingCurve =
            m.kind === 'return_belt' && m.entry.kind !== 'drop' && /曲面/.test(combined);
          if (!missingPendulum && !missingCurve)
            return bindScene(repeatedScene(m, transcribed, 'ai'), input.symbols);
        }
      }
      if (attempt === 0) {
        reviewRepeat = repeatedType;
        prompt = readRepeatPrompt;
        correction = '';
        continue;
      }
      throw new ApiError(
        'VALIDATION_ERROR',
        422,
        repeatedType === 'wall_board'
          ? '请核对摆球和滑块的质量、绳长、木板与物块的质量、摩擦因数及挡板的反弹条件。'
          : '请核对 A、B 的质量、落差、带长、带速、转向、摩擦因数及弹簧锁定条件。',
      );
    }
    if (reviewCartArc || isCartArc(combined) || kind === 'spring_cart_arc') {
      const observed = !problem.supplements?.length && readCartArc(combined);
      if (observed) return cartArcScene(observed, problem.text || transcribed, 'template');
      if (parsed.success && parsed.data.model.kind === 'spring_cart_arc') {
        const m = parsed.data.model;
        const needsRange =
          !problem.supplements?.length && /[≤⩽]|<=|\\le|质量.{0,4}范围/.test(combined);
        if ((m.massRange || (m.cartMass != null && !needsRange)) && isCartArc(combined)) {
          return bindScene(cartArcScene(m, transcribed, 'ai'), input.symbols);
        }
      }
      if (attempt === 0) {
        reviewCartArc = true;
        prompt =
          '核对题图中的弹簧、A 和 B 的去向、小车质量范围与轨道条件。只按原题输出 JSON {"text":"完整题干与问题","model":{...}}。缺条件给出 incomplete。\n' +
          CART_ARC_PROTOCOL;
        correction = '';
        continue;
      }
      throw new ApiError(
        'VALIDATION_ERROR',
        422,
        '请核对 A、B 的质量、半圆半径、车长、动摩擦因数和小车质量或范围，并确认 B 恰好通过半圆内轨最高点。',
      );
    }
    if (!problem.supplements?.length && needsImpactReview(kind, apparatus) && attempt === 0) {
      prompt =
        '核对原图与题意中的直线碰撞，只录入明示量。输出 JSON {"text":"题干、问题、图上读数","model":{...}}。不含选项，缺必需数据时返回 model.kind 为 incomplete 并填 missing。\n' +
        LINE_IMPACT_PROTOCOL;
      continue;
    }
    if (attempt === 0 && !problem.supplements?.length && needsMovingPlankReview(kind, apparatus)) {
      prompt =
        '核对板和物块各自对地的初速，按原题输出 JSON {"text":"题干与读数","model":{...}}。若不属于下列模型，返回 model.kind 为 compose。\n' +
        TRANSPORT_PROTOCOL;
      continue;
    }
    const boat = !problem.supplements?.length && symbolicBoat(apparatus);
    if (boat) {
      const spec = makeMechanismScene(boat);
      return {
        spec,
        source: 'template',
        recognizedText: problem.text || (transcription.success ? transcription.data.text : ''),
        verification: '符号题以一组示例数值演示，质量关系见物理规律。',
      };
    }
    const compositeBelt =
      needsBelt(apparatus) && /小车|平板车|长木板|木板|挡板/.test(apparatus);
    if (compositeBelt) {
      const composed = await composeGeneralPhysicsScene(
        content,
        problem.text || transcribed || apparatus,
      );
      if (composed) return composed;
    }
    if (
      needsBelt(apparatus) &&
      !compositeBelt &&
      (!parsed.success || parsed.data.model.kind !== 'belt_motion')
    ) {
      // Retry a rejected or incomplete plan as a measurement task. Do not
      // substitute a static wedge or unbounded horizontal belt.
      const recovered = !problem.supplements?.length && (local || readSpringBelt(apparatus));
      if (recovered) {
        try {
          return {
            spec: buildObservedScene(recovered, apparatus),
            source: 'template',
            verification: '已从识别文字复原传送带装置。',
            recognizedText: problem.text || (transcription.success ? transcription.data.text : ''),
          };
        } catch (reason) {
          if (!(reason instanceof ImpactInputError || reason instanceof z.ZodError)) throw reason;
        }
      }
      if (attempt === 0) {
        correction =
          '请重新看图，重点核对入口位置、带轮方向和弹簧。若为单物体恒速传送带，只抄录 belt_motion 的原始读数，不要预判能否共速、能否离带。不可简化成水平面或静止斜坡。';
        continue;
      }
      if (!parsed.success || parsed.data.model.kind !== 'compose')
        throw new ApiError(
          'VALIDATION_ERROR',
          422,
          '请核对传送带长度、倾角、上表面运动方向、带速、动摩擦因数及上带初速或弹性势能。当前支持单物体和匀速带。',
        );
    }
    if (
      /弹簧/.test(apparatus) &&
      /(?:钢板|托盘|平板|托板)/.test(apparatus) &&
      /(?:自由落|自由下落|正上方)/.test(apparatus) &&
      /(?:粘|黏|一起向下|共同向下)/.test(apparatus) &&
      /最低点/.test(apparatus) &&
      (!parsed.success ||
        !['vertical_spring_impact', 'incomplete'].includes(parsed.data.model.kind))
    ) {
      logAi('physics-scene.apparatus_mismatch', {
        attempt: attempt + 1,
        expected: 'vertical_spring_impact',
      });
      if (attempt > 0) break;
      correction =
        '\n请依原图核对弹簧底座和板的位置。该竖直装置优先核对以下模型，切勿用斜面代替。' +
        VERTICAL_SPRING_PROTOCOL;
      continue;
    }
    const graphPhoto =
      photo &&
      z.object({ model: z.object({ kind: z.literal('collision_graph') }) }).safeParse(raw).success;
    if (graphPhoto) {
      const verified = await verifyCollisionGraph(
        parsed.success ? parsed.data : null,
        content,
        photo,
      );
      if (verified.model.kind === 'collision_graph') {
        return {
          spec: makeMechanismScene(verified.model),
          source: 'ai',
          verification: '已复核碰撞前后的速度读数。',
          recognizedText: verified.text,
        };
      }
    }
    if (!parsed.success) {
      studentError = '模型生成的参数未通过检查，暂时无法还原题目中的装置。';
      logAi('physics-scene.invalid_plan', {
        attempt: attempt + 1,
        issues: JSON.stringify(parsed.error.issues).slice(0, 1200),
      });
      const focused =
        attempt === 0
          ? buildFocusedMomentumPrompt(detectMomentumFamilies(combined), {
              symbol: SYMBOL_PROTOCOL,
              lineImpact: LINE_IMPACT_PROTOCOL,
              springImpact: SPRING_IMPACT_PROTOCOL,
              transport: TRANSPORT_PROTOCOL,
            })
          : null;
      if (focused) prompt = focused;
      correction =
        '\n请重读图并修正：' +
        z
          .prettifyError(
            raw &&
              typeof raw === 'object' &&
              'model' in raw &&
              raw.model &&
              typeof raw.model === 'object' &&
              'kind' in raw.model &&
              raw.model.kind !== 'other' &&
              raw.model.kind !== 'incomplete'
              ? (mechanismSchema.safeParse(raw.model).error ?? parsed.error)
              : parsed.error,
          )
          .slice(0, 500);
      continue;
    }
    studentError = '';
    let { model, text } = parsed.data;
    const evidenceText = [problem.text, text].join(' ');
    if (
      /斜面/.test(evidenceText) &&
      /弹簧/.test(evidenceText) &&
      /完全非弹性/.test(evidenceText) &&
      /(?:固定.{0,8}斜面(?:的)?底端|斜面(?:的)?底端.{0,8}固定)/.test(evidenceText) &&
      model.kind !== 'incline_spring_impact'
    ) {
      const read = planSchema.safeParse(
        await modelJson(
          '只抄录题干与图中的条件，用以下协议；不满足则返回 incomplete 并说明缺少的条件。输出 {"text":"题干","model":{...}}。\n' +
            SPRING_IMPACT_PROTOCOL,
          content,
          1800,
          { timeoutMs: MODEL_TIMEOUT_MS, disableThinking: true },
        ),
      );
      if (read.success && read.data.model.kind === 'incline_spring_impact') {
        model = read.data.model;
        text = read.data.text;
      } else if (model.kind !== 'incomplete') {
        correction = '\n请复核固定端、弹簧连接关系、沿坡运动及碰撞类型。不可省略弹簧或碰撞过程。';
        continue;
      }
    }
    if (model.kind === 'incomplete' && /轨道|圆弧|平抛|木板/.test([problem.text, text].join(' '))) {
      const observations = await extractMotionObservations(content);
      if (observations.success && observations.data.model.kind === 'motion_stages') {
        model = observations.data.model;
        text = observations.data.text;
      }
    }
    if (model.kind === 'incomplete') {
      if (attempt > 0) {
        const authored = await author(model.missing);
        if ('result' in authored) return authored.result;
        throw new ApiError('VALIDATION_ERROR', 422, authored.missing);
      }
      const focused = buildFocusedMomentumPrompt(detectMomentumFamilies(combined), {
        symbol: SYMBOL_PROTOCOL,
        lineImpact: LINE_IMPACT_PROTOCOL,
        springImpact: SPRING_IMPACT_PROTOCOL,
        transport: TRANSPORT_PROTOCOL,
      });
      if (focused) prompt = focused;
      correction =
        '\n请独立重读原题，提取每段明示的数据。对于纯符号量或「足够长 / 一定初速度 / 适当间距」等未定数值，请直接由你选取一组物理上自洽、保持题给比例的合理演示数值填入，不要返回 incomplete。方向请分别抄题或看图；可由边界条件反解的量交由程序判断。只有确实看不清物理过程时才返回 incomplete。';
      continue;
    }
    if (model.kind === 'compose' || model.kind === 'force_program') {
      const authored = await author('请依原始题意自行建模。');
      if ('result' in authored) return authored.result;
      throw new ApiError('MODEL_OUTPUT', 422, authored.missing);
    }
    if (model.kind === 'other') {
      const composed = await composeGeneralPhysicsScene(content, text || problem.text);
      if (composed) return composed;
      const evidence: ModelContent = photo
        ? [
            { type: 'text', text },
            { type: 'image_url', image_url: { url: photo } },
          ]
        : text;
      const primitiveScene = physicsSceneSchema
        .omit({ mechanism: true, symbols: true })
        .superRefine((spec, ctx) => {
          const ids = new Set(spec.bodies.map((body) => body.id));
          if (ids.size !== spec.bodies.length)
            ctx.addIssue({ code: 'custom', message: '物体编号重复' });
          // A primitive body list does not encode a tangent handoff or a change of support.
          if (
            spec.bodies.some((b) => b.kind === 'arc_track' && !b.movable) &&
            spec.bodies.some(
              (b) =>
                b.kind === 'plank' ||
                b.kind === 'conveyor' ||
                ((b.kind === 'ball' || b.kind === 'block') && b.velocity.some((v) => v !== 0)),
            )
          ) {
            ctx.addIssue({ code: 'custom', message: '固定圆弧与其他运动的交接需要分阶段模型。' });
          }
          for (const link of [...spec.connectors, ...spec.events]) {
            const refs = 'bodyA' in link ? [link.bodyA, link.bodyB] : [link.bodyId];
            if (refs.some((id) => !ids.has(id)) || new Set(refs).size !== refs.length)
              ctx.addIssue({ code: 'custom', message: '请检查连接件和事件引用的物体编号' });
          }
        });
      let guidance = '\n无法用已有物体和约束表达关键运动时返回 {"missing":"具体缺少的物理机制"}。';
      for (let i = 0; i < 2; i++) {
        const rawScene = await modelJson(PHYSICS_SCENE_SYSTEM_PROMPT + guidance, evidence, 3600, {
          timeoutMs: MODEL_TIMEOUT_MS,
          disableThinking: true,
        });
        const unsupported = z.object({ missing: z.string().min(1).max(300) }).safeParse(rawScene);
        if (unsupported.success) {
          const authored = await author(unsupported.data.missing);
          if ('result' in authored) return authored.result;
          throw new ApiError('VALIDATION_ERROR', 422, authored.missing);
        }
        const scene = primitiveScene.safeParse(normalizePrimitiveScene(rawScene));
        if (scene.success)
          return {
            spec: scene.data,
            source: 'ai',
            verification: '已按题目条件拼装场景。',
            recognizedText: text,
          };
        if (scene.error.issues.some((issue) => issue.message.includes('需要分阶段模型'))) {
          correction =
            '\n请重新按完整题目选择模型并逐段核对运动、方向和交接处。固定轨道与平抛或木板组合使用 motion_stages，若机制超出协议则用 incomplete 说明。';
          break;
        }
        guidance +=
          '\n请重新生成完整方案，修正以下字段：' +
          scene.error.issues
            .slice(0, 4)
            .map((issue) => issue.path.join('.') + ' ' + issue.message)
            .join('，');
      }
      if (correction.includes('交接处')) continue;
      correction = '现有装置未能组成可运行的场景。';
      break;
    }
    try {
      if (photo && !problem.supplements?.length && model.kind === 'line_impacts')
        await reviewUnderdeterminedImpact(model, content);
      const tilt =
        photo &&
        !problem.supplements?.length &&
        model.kind === 'belt_motion' &&
        model.entry.kind === 'speed'
          ? await readBeltTilt(photo, model.angleDeg)
          : undefined;
      const { spec, symbols } = chooseExample(
        model,
        input.symbols,
        ['belt_motion', 'free_plank', 'line_impacts'].includes(model.kind) &&
          !problem.supplements?.length
          ? apparatus
          : problem.text.trim() || text,
        tilt,
      );
      logAi('physics-scene.mechanism', { kind: model.kind, attempt: attempt + 1 });
      return bindScene(
        {
          spec,
          source: 'ai',
          verification: '已读取题目参数并生成对应的物理过程。',
          recognizedText: text,
        },
        symbols,
      );
    } catch (error) {
      if (error instanceof ImpactInputError) {
        logAi('physics-scene.inconsistent', {
          kind: model.kind,
          attempt: attempt + 1,
          reason: error.message,
        });
        if (
          attempt > 0 &&
          ['free_plank', 'relative_walk', 'free_wedge', 'separation', 'belt_motion'].includes(
            model.kind,
          )
        )
          throw new ApiError('VALIDATION_ERROR', 422, error.message);
        if (model.kind === 'motion_stages') {
          const observed = await extractMotionObservations(content);
          if (observed.success && observed.data.model.kind === 'motion_stages') {
            try {
              const spec = buildObservedScene(
                observed.data.model,
                problem.text.trim() || observed.data.text,
              );
              return {
                spec,
                source: 'ai',
                verification: '已复核运动方向及各段连接条件。',
                recognizedText: observed.data.text,
              };
            } catch (reason) {
              if (!(reason instanceof ImpactInputError) && !(reason instanceof z.ZodError))
                throw reason;
            }
          }
        }
        correction = '\n请重新核对原题。' + error.message;
        continue;
      }
      if (!(error instanceof z.ZodError)) throw error;
      correction = '\n按原题复核质量、单位、坐标和时间，导出的场景数值超出范围。';
    }
  }
  const authored = await author(correction || '原方案与装置不符，请独立重建。');
  if ('result' in authored) return authored.result;
  throw new ApiError(
    'MODEL_OUTPUT',
    422,
    authored.missing || studentError || '未能确定一致的运动过程。',
  );
}
