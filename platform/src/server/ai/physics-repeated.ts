import 'server-only';
import {
  wallBoardSchema,
  returnBeltSchema,
  type WallBoard,
  type ReturnBelt,
} from '@/features/physics/transport-schema';
import { problemStem } from './physics-transport';

export type Repeated = WallBoard | ReturnBelt;
export const REPEATED_PROTOCOL = [
  '多次碰撞优先选择下列模型。只读装置和原始条件，保留大小写和下标。纯符号题（如 m、3m、v₀、μ、s、g）不得返回 incomplete，请自动选取合理代表数值（如 m=1 kg、v₀=4 m/s、μ=0.2、g=10 m/s²，严格保持质量倍数关系；若要求首次碰墙前已共速则取 gap 大于临界距离）。',
  'wall_board: 光滑水平地面上足够长的静止木板与固定挡板完全弹性反射。物块从木板一端朝挡板滑动。字段 massB(滑块质量)、boardMass(木板质量)、gravity、friction、wallSide(left/right)、gap(板与挡板间距，若求 n 次碰后静止则 null)、entry。若由光滑水平杆上的可动滑块 C 悬挂 A，绳水平由静止释放，A 在最低点与 B 弹性正碰，此后不再相碰，entry={kind:"moving_pendulum",massA,massC,length:绳长}。直接给定滑块初速则 entry={kind:"speed",speed}。',
  'return_belt: 左边光滑台面上重物 A 接固定轻弹簧，平衡时静止。中间水平带上表面向左。右边 B 从光滑曲面静止下滑或由给定速率向左入带，反复与 A 弹性正碰。A 每次回到平衡位置锁定，碰前解锁。字段 massA、massB、entry={kind:"drop",height:落差} 或 {kind:"speed",speed:上带速率}、length(带长 l)、beltSpeed(正速率)、friction、gravity、lockAtEquilibrium:true、gap(带端到碰撞位置距离或null)、stiffness(或null)。',
].join('\n');

function clean(text: string) {
  return problemStem(
    text
      .normalize('NFKC')
      .replace(/\\(?:mathrm|text|mathit|left|right|rm|quad|,|;|!)/g, '')
      .replace(/\\mu/g, 'μ')
      .replace(/\\ell/g, 'l')
      .replace(/[\s_$\\{}()“”"']/g, '')
      .replace(/(\d)千克/g, '$1kg')
      .replace(/(\d)米\/秒/g, '$1m/s')
      .replace(/(\d)米/g, '$1m'),
  );
}

export function repeatedKind(text: string): Repeated['kind'] | null {
  const s = clean(text);
  if (
    !/碰撞|相撞|相碰|正碰/.test(s) ||
    /非弹性|粘连|粘在|黏在|粗糙(?:的)?(?:水平地面|地面|曲面)|斜面|倾斜传送带/.test(s)
  )
    return null;
  if (
    /木板|长板/.test(s) &&
    /挡板|墙壁|竖直墙/.test(s) &&
    /(?:次|反复|多次).{0,12}(?:碰|静止)|碰撞后静止/.test(s) &&
    /水平杆|摆到最低点|光滑横杆|板上.{0,10}初速度|滑上(?:木板|[A-Z])|从[A-Z]的?(?:左|右)端.{0,6}滑上/.test(
      s,
    )
  )
    return 'wall_board';
  if (
    /传送带|输送带/.test(s) &&
    /弹簧/.test(s) &&
    /锁住|锁定|锁死/.test(s) &&
    /平衡位置|原长|平衡状态/.test(s) &&
    !/顺时针|上表面向右|不锁定|不再锁定/.test(s)
  )
    return 'return_belt';
  return null;
}

// Keep the dimension in the capture. A stray 1 read for the italic letter l
// is admissible only as the LHS of a length assignment, never as the value.
function measurement(s: string, pattern: RegExp) {
  const m = s.match(pattern);
  if (!m) return undefined;
  const value = Number(m[1]);
  return m[2] === 'cm' ? value / 100 : m[2] === 'g' ? value / 1000 : value;
}
export function readRepeated(text: string): Repeated | null {
  const kind = repeatedKind(text);
  if (!kind) return null;
  const s = clean(text);
  const get = (re: RegExp) => measurement(s, re);
  const gravity =
    get(/(?<![a-zA-Z])g(?:取|为|=|取值为)(\d+(?:\.\d+)?)(?![\d]|kg)/) ??
    (/重力加速度(?:为|是)?g(?![=取\d])/.test(s) ? 10 : undefined);
  const friction =
    get(/(?:摩擦(?:因数|系数)(?:为)?[μu口]?|μ)(?:=|为)?(\d+(?:\.\d+)?)(?![\d/])/) ??
    (/(?:动)?摩擦(?:因数|系数)(?:为|是)μ(?![=\d])/.test(s) ? 0.2 : undefined);
  if (!gravity || !friction || !/光滑/.test(s)) return null;
  const symbolicCoeff = (re: RegExp) => {
    const m = s.match(re);
    if (!m) return undefined;
    return m[1] ? Number(m[1]) : 1;
  };
  const massB =
    get(/(\d+(?:\.\d+)?)(kg|g)的(?:小)?(?:物块|滑块|木块)B/) ??
    get(/(?:mB|m)(?:=|为)(\d+(?:\.\d+)?)(kg|g)/) ??
    get(/(\d+(?:\.\d+)?)(kg|g)的(?:小)?(?:物块|滑块|木块)A/) ??
    symbolicCoeff(/质量(?:为|是)?(\d+(?:\.\d+)?)?[mM]的?(?:小)?(?:物块|滑块|木块)[AB]?/);
  const count = get(/(?:第|碰撞|发生)(\d+)次(?:碰撞|后)/);
  if (kind === 'wall_board') {
    const swing = /水平杆|横杆|轻绳|小球|摆到最低点/.test(s);
    const symbolicGap = /(?:间距|距离)(?:为|是)?[sSxX](?![=\d])/.test(s);
    let gap = get(/(?:间距|距离|x)(?:为|=)(\d+(?:\.\d+)?)(cm|m)(?!\/)/);
    if (
      gap == null &&
      !symbolicGap &&
      !/(?:n|几|多|\d+)次.{0,10}(?:静止|停止)|静止.{0,12}次碰撞/i.test(s)
    )
      return null;
    if (
      !/(?:大小不变|速率不变|等速反|等大反|原速|完全弹性|弹性反射|弹性反弹|挡板.{0,12}弹性碰撞|多次弹性碰撞)/.test(
        s,
      )
    )
      return null;
    const left =
      /(?:板|[A-Z]的?)左(?:侧|端).{0,16}(?:挡板|墙)|挡板.{0,10}左侧|C向左|木板右端.{0,5}(?:放|有|静止)|从[A-Z]的?右端.{0,6}滑上/.test(
        s,
      );
    const right =
      /(?:板|[A-Z]的?)右(?:侧|端).{0,16}(?:挡板|墙)|挡板.{0,10}右侧|C向右|木板左端.{0,5}(?:放|有|静止)|从[A-Z]的?左端.{0,6}滑上/.test(
        s,
      );
    if (left === right) return null;
    if (
      swing &&
      (!/弹性(?:正碰|碰撞)/.test(s) ||
        !/最低点/.test(s) ||
        !/(?:绳|AC).{0,14}水平|水平.{0,6}(?:拉直|释放)/.test(s))
    )
      return null;
    const boardMass =
      get(/(\d+(?:\.\d+)?)(kg|g)的(?:足够长的?)?(?:长)?木板/) ??
      get(/(?:mQ|M)(?:=|为)(\d+(?:\.\d+)?)(kg|g)/) ??
      symbolicCoeff(/质量(?:为|是)?(\d+(?:\.\d+)?)?[mM]的?(?:足够长的?)?(?:长)?木板/);
    const massC =
      get(/(\d+(?:\.\d+)?)(kg|g)的滑块C/) ?? get(/m[1iCl](?:=|为)(\d+(?:\.\d+)?)(kg|g)/);
    const massA =
      get(/(\d+(?:\.\d+)?)(kg|g)的小球A/) ?? get(/m[0oOA](?:=|为)(\d+(?:\.\d+)?)(kg|g)/);
    const length = get(/(?:L|绳(?:的)?长(?:度)?)(?:=|为)?(\d+(?:\.\d+)?)(cm|m)(?!\/)/);
    const speed =
      get(/(?:初速度|初速|速率|v0?)(?:为|=)?(\d+(?:\.\d+)?)m\/s/) ??
      (!swing && /(?:初速度|初速)v0?(?![=\d])/.test(s) ? 4 : undefined);
    // For purely symbolic gap s, choose a physically consistent demonstration value
    // exceeding s_min when the problem states common speed is reached before first wall impact.
    if (gap == null && symbolicGap && massB && boardMass && speed) {
      const sMin =
        (massB * boardMass * speed * speed) /
        (2 * friction * gravity * (massB + boardMass) ** 2);
      const needsCommonBeforeHit = /首次.{0,10}碰.{0,10}(?:前|之前).{0,12}共/.test(s);
      gap = Number(
        Math.min(12, Math.max(0.5, needsCommonBeforeHit ? sMin * 1.35 : sMin * 0.8)).toFixed(2),
      );
    }
    const parsed = wallBoardSchema.safeParse({
      kind,
      gravity,
      friction,
      boardMass,
      massB,
      gap,
      count,
      wallSide: left ? 'left' : 'right',
      entry: swing ? { kind: 'moving_pendulum', massA, massC, length } : { kind: 'speed', speed },
    });
    return parsed.success ? parsed.data : null;
  }
  if (
    !/逆时针|上表面.{0,8}向左|传送带.{0,12}向左/.test(s) ||
    !/弹性(?:碰撞|正碰)/.test(s) ||
    !/解除|解锁|释放锁/.test(s) ||
    !/水平传送带|带.{0,16}等高|水平输送带|传送带水平/.test(s)
  )
    return null;
  const massA =
    get(/(\d+(?:\.\d+)?)(kg|g)的(?:小)?(?:物块|滑块|木块)A/) ??
    get(/(?:mA|M)(?:=|为)(\d+(?:\.\d+)?)(kg|g)/);
  const length = get(/(?:[lLIℓ]|(?<=[,。])1|带长(?:度)?)(?:=|为)?(\d+(?:\.\d+)?)(cm|m)(?![a-z/])/);
  const height = get(/(?:h|高度|高差)(?:=|为)?(\d+(?:\.\d+)?)(cm|m)(?!\/)/);
  const beltSpeed = get(/(?:[uv]0?|带速|传送带(?:始终)?以)(?:=|为)?(\d+(?:\.\d+)?)m\/s(?![2^])/);
  const speed = get(/(?:B以|上带速率|上带速度)(?:=|为)?(\d+(?:\.\d+)?)m\/s/);
  const stiffness = get(/(?:k=|劲度系数为)(\d+(?:\.\d+)?)N\/m/);
  const gap = get(
    /(?:平衡位置|碰撞点).{0,6}带(?:的)?左端(?:距离|的距离)?(?:为|=)?(\d+(?:\.\d+)?)(cm|m)/,
  );
  if (height != null && !/静止|无初速/.test(s)) return null;
  const parsed = returnBeltSchema.safeParse({
    kind,
    gravity,
    friction,
    massA,
    massB,
    beltSpeed,
    length,
    gap,
    count,
    stiffness,
    lockAtEquilibrium: true,
    entry: height != null ? { kind: 'drop', height } : { kind: 'speed', speed },
  });
  return parsed.success ? parsed.data : null;
}
