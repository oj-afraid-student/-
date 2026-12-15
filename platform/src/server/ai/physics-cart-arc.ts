import 'server-only';
import { springCartArcSchema } from '@/features/physics/transport-schema';
import { problemStem } from './physics-transport';

export const CART_ARC_PROTOCOL =
  'spring_cart_arc：光滑固定水平轨道上静止的 A、B 夹着未拴接的压缩轻弹簧，释放后同时运动。A 滑上光滑地面上原本静止的等高小车（有限长或足够长），B 沿光滑半圆内轨恰好通过最高点。优先使用这个组合，不要拆成 separation、motion_stages 或 compose。字段 massA、massB、gravity、radius（半圆半径）、length（车长，若小车足够长则填足以共速的合理长度）、friction（A 与车）、arcSide（B 运动方向 right 或 left）、topCondition 固定为 critical_contact。车质量给定填 cartMass；给区间则填 massRange:[下限,上限] 且 cartMass 填 null。只读取原始条件，速度、弹性势能及临界车质量交给程序推导。圆管、拴接弹簧或有额外作用的题目不适用。';

function normalized(text: string) {
  return problemStem(
    text
      .normalize('NFKC')
      .replace(/\\(?:mathrm|text|mathit|left|right|rm|quad|,|;|!)/g, '')
      .replace(/\\le(?:q(?:slant)?)?|<=|⩽/g, '≤')
      .replace(/\\mu/g, 'μ')
      .replace(/[\s_$\\{}()]/g, ''),
  );
}

function matches(s: string) {
  return (
    /弹簧/.test(s) &&
    /A[^。]{0,24}(?:小车|平板车)|(?:小车|平板车)[^。]{0,16}A/.test(s) &&
    /B[^。]{0,36}(?:最高点|顶点)/.test(s) &&
    /半圆|圆弧/.test(s) &&
    /(?:恰好|恰能|刚好|刚能|恰可).{0,22}(?:最高点|顶点)/.test(s) &&
    !/管道|圆管|圆形管|初速度不为零|共同初速度|外力作用|粗糙(?:的)?(?:圆弧|轨道|半圆|地面)|碰撞|传送带|斜面|恒力|可动圆弧|B向[左右]滑上(?:小车|平板车)|A.{0,5}冲上圆弧/.test(
      s,
    ) &&
    !/(?:拴接|栓接|两端固定|两端分别与)/.test(s.replace(/(?:未|不|没有)(?:被)?[拴栓]接/g, ''))
  );
}

export function isCartArc(text: string) {
  return matches(normalized(text));
}

// Local recognition deliberately needs the givens, including which block
// takes each path. Never treat an answer, diagram dimension or default cart
// mass as an observed condition.
export function readCartArc(text: string) {
  const s = normalized(text);
  if (!matches(s) || !/光滑/.test(s) || !/半圆/.test(s) || !/剪断|切断|释放|弹开|分开/.test(s))
    return null;
  const right = /B(?:向|往|沿水平向)右|A(?:向|往|沿水平向)左|轨道左侧/.test(s);
  const left = /B(?:向|往|沿水平向)左|A(?:向|往|沿水平向)右|轨道右侧/.test(s);
  if (right === left) return null;
  const num = (pattern: RegExp) => {
    const match = s.match(pattern);
    return match ? Number(match[1]) : undefined;
  };
  const pair = s.match(
    /质量分别(?:为|是)?[^千克=,。\d.]{0,6}=?(\d+(?:\.\d+)?)(?:kg|千克)[、,和与][^千克=。\d.]{0,5}=?(\d+(?:\.\d+)?)(?:kg|千克)的(?:物块|滑块|木块)A[、,和与]B/i,
  );
  const massA =
    num(/mA(?:=|为)(\d+(?:\.\d+)?)(?:kg|千克)/i) ?? (pair ? Number(pair[1]) : undefined);
  const massB =
    num(/mB(?:=|为)(\d+(?:\.\d+)?)(?:kg|千克)/i) ?? (pair ? Number(pair[2]) : undefined);
  const radius = num(/(?:半径(?:为)?R?|R)(?:=|为)?(\d+(?:\.\d+)?)(?:m(?![a-z/])|米)/i);
  let length = num(/(?:长(?:度)?(?:为)?L?|L)(?:=|为)?(\d+(?:\.\d+)?)(?:m(?![a-z/])|米)/i);
  const friction = num(/(?:摩擦(?:因数|系数)(?:为)?[μu]?|μ)(?:=|为)?(\d+(?:\.\d+)?)(?![\d./])/);
  // A blurred subscript B often becomes g (mg=1kg). It is not gravity.
  const gravity = num(/(?<![a-zA-Z])g(?:取|为|=)(\d+(?:\.\d+)?)(?![\d.]|kg|千克)/);
  const interval = s.match(/(\d+(?:\.\d+)?)(?:kg|千克)?≤M≤(\d+(?:\.\d+)?)(?:kg|千克)/i);
  const massRange = interval ? [Number(interval[1]), Number(interval[2])] : null;
  const cartMass = interval
    ? undefined
    : num(/(?:M(?:=|为)|(?:小车|平板车)(?:的)?质量(?:为|是))(\d+(?:\.\d+)?)(?:kg|千克)/);
  if ((cartMass == null && !massRange) || gravity == null) return null;
  if (length == null && /足够长|不会滑离|不滑离|没有滑离/.test(s)) {
    length = 6;
  }
  const result = springCartArcSchema.safeParse({
    kind: 'spring_cart_arc',
    massA,
    massB,
    gravity,
    radius,
    length,
    friction,
    cartMass,
    massRange,
    arcSide: right ? 'right' : 'left',
    topCondition: 'critical_contact',
  });
  return result.success ? result.data : null;
}
