import 'server-only';
import { beltSchema } from '@/features/physics/transport-schema';
import type { Mechanism } from '@/features/physics/mechanism-schema';
import { ImpactInputError } from '@/features/physics/impact-models';

// Extract observations, not the phase order or work that will follow from them.
export const TRANSPORT_PROTOCOL = `以下是带面输送、相对运动及释放分离模型。方向字段为 left/right。看清图上入口和运动箭头。题中 g 未给取10；仅涉及比值、符号推导、定性比较或质量不影响轨迹时，可用简单代表值，标 representative:true，在 text 内注明代表值，保持所有数值、比例、方向。其余 representative:false。
belt_motion：单个物体进入匀速水平或倾斜传送带/皮带。可先经固定端压缩弹簧释放、光滑水平导轨平滑进入，再从带端抛出；无需知道共速时刻、弹簧劲度、光滑段长或落点。字段 mass(无质量且只求运动可取1), gravity, shape(block/ball), direction(从入口到另一端的水平朝向，按图，右端上带向左取left), angleDeg(从入口到另一端，上坡正、下坡负，水平0), sinAngle(题目另给的正弦绝对值如0.6，没给null), length(带面长), beltSpeed(相对于入口指向远端的方向有符号！轮顺时针表示上表面向右，若入口在右，顺时针则负；逆时针反之), friction(动摩擦因数，根式换为数值保留8位), staticFriction(明确给出最大静摩擦因数时填，否则null), entry, landingDrop, representative。直接滑入用 entry={"kind":"speed","speed":上带初速大小，轻放取0}；弹簧与滑块不栓连，弹射用 entry={"kind":"spring","energy":原题弹性势能J,"compression":压缩量m,"stiffness":劲度系数,"run":弹簧原长处到带入口的水平距离}，未给字段一律null，势能已知无需其他值。landingDrop 不要求飞出取null；飞出给落差填出口到地面竖直落差；上坡顶端飞落到入口所在平面或地面高度未标时取"entry"；平抛高度未知取"preview"。多问以原始工况计算，改变势能或带速的追问用滑块探索。勿把倾斜带当固定斜面。圆弧粘连再上带用 arc_stick_belt。
free_plank：光滑地面上单个物块在水平板或平板车上相对滑动，无持续外力。支持板有初速、反向和短板滑离。字段 mass(滑块),boardMass(板),gravity,shape(block/ball),velocity(滑块对地初速，向右正),boardVelocity(板对地初速，向右正),length(板长或null表示足够长),offset(物块起点距板左端距离，从一端上板填null),friction(板面动摩擦因数),commonTime(到第一次共速的已知时间)，未知填null；friction 与 commonTime 有一个即可。静止足够长且直接给出动摩擦或共速速度的板，或与其他阶段相接，用 motion_stages。纯符号 μ 或定性粗糙板可取0.3。若只问可能的速度图，图为选项而非给定读数，保留题干方向并选一组代表值演示。
relative_walk：人船模型，水平无外力，由静止出发走到另一处并停止。字段 mass(人),boardMass(船质量，待求填null),distance(人相对船的距离),direction(人行走方向),recoilDistance(已知船后退距离，待求填null),time(时长或null)。若题中是符号 m,L,d，不能把字母写到数字字段中，应以 mass:60,distance:5,recoilDistance:1,boardMass:null,direction:right,representative:true 作代表演示。
free_wedge：光滑水平面上自由移动的光滑斜面，物体从顶端静止释放。字段 mass,boardMass(斜面质量),gravity,shape,direction(下滑方向),angleDeg(正),length(斜面斜边长)。
separation：光滑水平面两物体原来共速或静止，弹簧释放后分离或互推反冲，无后续外力。字段 massA(左),massB(右),initialSpeed(共同初速度，向右正),spring(是否由压缩弹簧弹开),release={"kind":"energy","value":释放能量J}。若只给分离速率差用 relativeSpeed，单个物体冲量大小用 impulse，给左或右物体分离后对地速度用 velocityA 或 velocityB（向右正）。只问比值时可取能量1J代表值。两物体相碰压缩弹簧再分离用 spring_bumper，永久连接不用 separation。`;

export function needsMovingPlankReview(kind: string | undefined, text: string) {
  if (kind === 'free_plank') return false;
  return (
    /木板|平板小?车|长板/.test(text) &&
    /光滑/.test(text) &&
    /方向相反|反向|向左.{0,30}向右|向右.{0,30}向左|最小长度|恰好.{0,6}滑离|长.{0,8}\d+(?:\.\d+)?\s*(?:米|m(?![/a-z]))|\d\s*(?:s|秒).{0,12}(?:共速|相对.{0,4}静止)/.test(
      text,
    ) &&
    !/碰撞|弹簧|斜面|平抛|圆弧|轨道|施加|拉力|推力|传送带/.test(text)
  );
}

export function needsImpactReview(kind: string | undefined, text: string) {
  if (kind && !['other', 'incomplete', 'force_program', 'compose', 'separation'].includes(kind))
    return false;
  return (
    /碰撞|正碰|相撞|碰后|撞向|粘连|相碰|黏连|colli(?:de|sion)/i.test(text) &&
    !/弹簧|爆炸|释放|弹开|反冲|斜面|轨道弧|圆弧|木板|传送带|抛出|竖直|下落|落地|速度.{0,5}图|墙|摩擦力|拉力|推力|撤去|施加|外力作用|非恒力|变力|F\s*=|加速度随/.test(
      text,
    )
  );
}

// For a purely symbolic displacement experiment only the ratio d/L is known.
// Never apply the illustrative values to a measured length, mass or time.
export function symbolicBoat(text: string): Mechanism | null {
  const body = text.replace(/[\s$\\_{}]/g, '');
  if (
    !/船尾|船头/.test(body) ||
    !/质量.{0,4}m/.test(body) ||
    !/船长.{0,4}L/.test(body) ||
    !/后退.{0,8}d/.test(body) ||
    /两人|两位|跳|向左|\d+(?:[.]\d+)?(?:kg|千克|米|m\b|秒|s\b)/i.test(body)
  )
    return null;
  return {
    kind: 'relative_walk',
    mass: 60,
    boardMass: null,
    distance: 5,
    recoilDistance: 1,
    direction: 'right',
    representative: true,
  };
}

export function needsBelt(text: string) {
  return (
    /传送带|传输带|运输带|输送带|皮带|conveyor/i.test(text) &&
    !/圆弧|弧形|碰撞|相碰|碰后|断电|两条|两段传送带|变速|突然停/.test(text)
  );
}

export function problemStem(text: string) {
  // Do not split the literal pair A、B or A.B in the problem itself.
  return text.split(/下列|以下说法|选项|[AＡ][.．、](?![BＢ])/)[0];
}

export function checkTransport(model: Mechanism, text: string, tilt?: 'upLeft' | 'upRight') {
  const source = text.replace(/[\s$]/g, '');
  // Only a measurement in the problem statement constrains a collision.
  // Multiple-choice distractors frequently give incompatible impulses.
  const stem = problemStem(source);
  if (model.kind === 'line_impacts' && model.objects.length === 2) {
    const [a, b] = model.objects;
    if (
      /identical(?:particles|spheres|balls)|equalmasses|质量相同|质量相等|(?<!不)等质量|质量均为/i.test(
        stem,
      ) &&
      a.mass !== b.mass
    )
      throw new ImpactInputError('原题中两物体质量相同，请按相同质量填写，区分质量与速度的系数。');
    if (model.impacts.length === 1 && model.impacts[0].b !== 'wall') {
      const hit = model.impacts[0];
      const clean = stem
        .replace(/\\(?:mathrm|text|cdot|times)|[{}\\·⋅×]/g, '')
        .replace(/[−－]/g, '-');
      const observed = clean.match(
        /(?:动量(?:的)?变化量|冲量)(?:大小)?(?:为|是|=)[+-]?(\d+(?:\.\d+)?)(?:kgm\/s|Ns)/i,
      );
      if (observed && hit.impulseMagnitude == null) hit.impulseMagnitude = Number(observed[1]);
      // In symbolic questions impulse scales with both chosen units. Use the
      // first particle to recover the scales of m and u, without fixing either.
      const basis = clean.match(/mass(\d*(?:\.\d+)?)m(?:is)?movingwithspeed(\d*(?:\.\d+)?)u/i);
      const given = clean.match(
        /(?:magnitudeof(?:the)?impulse.{0,28}?(?:is|=)|冲量大小(?:为|=))(\d*(?:\.\d+)?)mu/i,
      );
      if (basis && given && a.v > 0 && Number(basis[1] || 1) > 0 && Number(basis[2] || 1) > 0) {
        hit.impulseMagnitude =
          (Number(given[1] || 1) * a.mass * Math.abs(a.v)) /
          (Number(basis[1] || 1) * Number(basis[2] || 1));
      }
      if (
        hit.e == null &&
        hit.impulseMagnitude == null &&
        hit.afterA == null &&
        hit.afterB == null &&
        /(?:动量(?:的)?变化量|冲量)(?:大小)?(?:为|是|=)[+-]?\d|given(?:that)?the(?:magnitudeof(?:the)?)?impulse/i.test(
          clean,
        )
      )
        throw new ImpactInputError(
          '原题已知动量变化量或冲量，请填写 impulseMagnitude 的大小，保留字母量之间的比例。',
        );
    }
  }
  if (model.kind === 'free_plank') {
    const delay = stem.match(
      /(?:滑移|滑行|滑动|经过|历时)(\d+(?:\.\d+)?)(?:秒|s)后?(?:达到共速|相对(?:小车|板|木板)?静止)/,
    );
    if (delay && model.commonTime == null && +delay[1] > 0 && +delay[1] <= 20)
      model.commonTime = +delay[1];
    if (/M=\d+m(?![a-z/])|动摩擦因数为μ[，。]/.test(source)) model.representative = true;
    // A sign error here swaps the leading and trailing edges.
    const rightEnd = /在(?:其|板的?|小车的?)?右端.{0,14}(?:物块|木块|滑块)/.test(source);
    const leftEnd = /在(?:其|板的?|小车的?)?左端.{0,14}(?:物块|木块|滑块)/.test(source);
    if (
      (rightEnd && model.velocity > model.boardVelocity) ||
      (leftEnd && model.velocity < model.boardVelocity)
    ) {
      model.velocity = -model.velocity;
      model.boardVelocity = -model.boardVelocity;
    }
    if (
      rightEnd ||
      leftEnd ||
      (model.offset != null &&
        model.length == null &&
        model.velocity < model.boardVelocity &&
        model.offset === 0)
    )
      model.offset = null;
  }
  if (model.kind !== 'belt_motion') return;
  // The exit endpoint is independent of the rotation of the rollers.
  const exitsAtTop =
    /(?:上端|顶端|最高点)(?:处)?(?:滑离|离开|飞出|滑出|抛出|离带)|(?:滑离|离开|飞离)(?:传送带|皮带)(?:的)?(?:顶端|上端)/.test(
      stem,
    );
  const flies = /(?:抛出|飞出|落地|落至地面|落到地面|落点)/.test(stem);
  const entersHigh =
    /(?:在|从|自)(?:传送带|皮带)?的?(?:上端|顶端|最高点).{0,16}(?:放|滑下|滑入|释放|无初速|静止)/.test(
      stem,
    );
  const entersLow =
    /(?:在|从|自)(?:传送带|皮带)?的?(?:下端|底端|最低点).{0,16}(?:放|滑上|滑入|释放|无初速|静止)/.test(
      stem,
    );
  if (exitsAtTop || entersLow) model.angleDeg = Math.abs(model.angleDeg);
  else if (entersHigh) model.angleDeg = -Math.abs(model.angleDeg);
  if (tilt && !/左端|右端|左上|右上|左下|右下/.test(stem))
    model.direction = (tilt === 'upRight') === model.angleDeg > 0 ? 'right' : 'left';
  if (model.entry.kind === 'spring') {
    const anchoredLeft = /左端固定|固定.{0,5}左端|导轨.{0,6}右端.{0,4}(?:与|接)/.test(stem);
    const anchoredRight = /右端固定|固定.{0,5}右端|导轨.{0,6}左端.{0,4}(?:与|接)/.test(stem);
    if (anchoredLeft !== anchoredRight) model.direction = anchoredLeft ? 'right' : 'left';
  }
  if (model.angleDeg === 0) {
    const fromRight = /(?:从|在|自)(?:传送带|皮带)?(?:的)?右端.{0,20}(?:滑上|滑入|放|物块)/.test(
      source,
    );
    const fromLeft = /(?:从|在|自)(?:传送带|皮带)?(?:的)?左端.{0,20}(?:滑上|滑入|放|物块)/.test(
      source,
    );
    if (fromRight !== fromLeft) model.direction = fromRight ? 'left' : 'right';
  }
  const right = /(?:传送带|皮带|带面|上表面).{0,6}向右(?:运动|匀速|传动)/.test(source);
  const left = /(?:传送带|皮带|带面|上表面).{0,6}向左(?:运动|匀速|传动)/.test(source);
  if (right !== left)
    model.beltSpeed =
      Math.abs(model.beltSpeed) * ((model.direction === 'right') === right ? 1 : -1);
  if (Math.abs(model.angleDeg) === 37 && /sin37.{0,6}0[.]6|cos37.{0,6}0[.]8/.test(source))
    model.sinAngle = 0.6;
  if (
    model.entry.kind === 'spring' &&
    /(?:√3|sqrt\{?3\}?)(?:\/2|\}?\{2\})/.test(source) &&
    Math.abs(model.friction - 0.866) < 0.001
  )
    model.friction = Math.sqrt(3) / 2;
  if (/弹簧|弹性势能/.test(text) && model.entry.kind !== 'spring')
    throw new ImpactInputError('请保留弹簧释放阶段，核对弹性势能。');
  if (model.landingDrop === 'preview' && !flies && !/平抛|斜抛|离带后|离开传送带后/.test(stem))
    model.landingDrop = null;
  if (flies && model.landingDrop == null) {
    if (/(?:高度|落差|距地|离地).{0,10}\d/.test(stem))
      throw new ImpactInputError('请保留离带后的抛体运动，核对落差。');
    model.landingDrop = model.angleDeg > 0 ? 'entry' : 'preview';
  }
  if (/倾斜|倾角|上坡|斜传送带/.test(text) && model.angleDeg === 0)
    throw new ImpactInputError('题目给出倾斜带面，请核对倾角。');
  if (/(?:逆时针|顺时针)/.test(text) && !(/逆时针/.test(text) && /顺时针/.test(text))) {
    const clockwise = /顺时针/.test(text);
    model.beltSpeed =
      Math.abs(model.beltSpeed) * ((model.direction === 'right') === clockwise ? 1 : -1);
  }
}

// Conservative text path for a fixed spring, smooth lead-in and uphill belt.
// Ambiguous, edited and multi-body cases still need the planner.
export function readSpringBelt(text: string) {
  if (
    !needsBelt(text) ||
    !/弹簧/.test(text) ||
    !/光滑/.test(text) ||
    !/左端固定|向右弹|向右上/.test(text) ||
    !/顶端|上端|向上|上坡/.test(text) ||
    /另一个|第二个|两个|同时|粗糙|补充|改为|反向|无摩擦传送带|外力|N\/m|静摩擦|压缩量/.test(text)
  )
    return null;
  const clean = text
    .normalize('NFKC')
    .replace(/[\s$\\_{}]/g, '')
    .replace(/(?:mathrm|text|left|right)/g, '')
    .replace(/circ/g, '°')
    .replace(/(?:d?frac)sqrt(\d)(\d)/g, '√$1/$2')
    .replace(/sqrt/g, '√')
    .replace(/(?:mu|动摩擦因数为|动摩擦系数为)/g, 'μ')
    .replace(/(?:theta|倾角为)/g, 'θ');
  const mass = clean.match(/(\d+(?:\.\d+)?)kg/i);
  const energy = clean.match(/(\d+(?:\.\d+)?)J/i);
  const length = clean.match(/(?:带长|长度|长|L)(?:为|度)?L?=?(\d+(?:\.\d+)?)m(?![a-z/])/);
  const angle = clean.match(/(?:θ|倾角)(?:为)?=?θ?=?(\d+(?:\.\d+)?)(?:°|\^°)/);
  const speed = clean.match(/(\d+(?:\.\d+)?)m\/s(?![²^2])/);
  const mu = clean.match(/μ(?:为)?μ?=?([√]?)(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?(?![√/.\d])/);
  const g = clean.match(/(?:重力加速度|g)(?:为)?g?(?:取|=)?(\d+(?:\.\d+)?)/);
  if (
    !mass ||
    !energy ||
    !length ||
    !angle ||
    !speed ||
    !mu ||
    !g ||
    !/(顺时针|向右|向上)/.test(clean) ||
    (clean.match(/\d+m(?![a-z/])/gi) ?? []).length !== 1 ||
    (clean.match(/\d+m\/s(?![²^2])/g) ?? []).length !== 1 ||
    /逆时针|(?:距离|长|高|落差|水平段).{0,6}\d+(?:\.\d+)?m[。，].*传送带长|(?:落差|离地|高度).{0,8}\d/.test(
      clean,
    )
  )
    return null;
  const result = beltSchema.safeParse({
    kind: 'belt_motion',
    mass: +mass[1],
    gravity: +g[1],
    direction: 'right',
    length: +length[1],
    angleDeg: +angle[1],
    beltSpeed: +speed[1],
    friction: (mu[1] ? Math.sqrt(+mu[2]) : +mu[2]) / Number(mu[3] ?? 1),
    entry: { kind: 'spring', energy: +energy[1] },
    landingDrop: /落地|落在|落至|落到|落点|抛出|飞出/.test(clean) ? 'entry' : null,
    sinAngle: clean.includes('sin37°=0.6') ? 0.6 : null,
  });
  return result.success ? result.data : null;
}
