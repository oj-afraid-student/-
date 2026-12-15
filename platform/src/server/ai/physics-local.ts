import 'server-only';
import { englishLine, symbolicLine } from './physics-line-readings';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { mechanismSchema, type Mechanism } from '@/features/physics/mechanism-schema';
import { readRepeated } from './physics-repeated';
import { isCartArc, readCartArc } from './physics-cart-arc';
import { readBeltTilt } from './physics-belt-diagram';
import { needsBelt, problemStem, readSpringBelt, symbolicBoat } from './physics-transport';

// Only pixels go to the optional OCR worker. Do not forward model credentials
// or use any uploaded filename or recognized text as an executable argument.
let running = 0;
export async function recognizePhysicsLocally(photo: string) {
  const python =
    process.env.ZHIXU_PHYSICS_OCR_PYTHON ||
    join(process.cwd(), '.local', 'physics-ocr', 'bin', 'python');
  if (running >= 2 || !existsSync(python) || !/^data:image\/(jpeg|png|webp);base64,/.test(photo))
    return '';
  running++;
  try {
    const input = Buffer.from(photo.slice(photo.indexOf(',') + 1), 'base64');
    const image = await sharp(input, { limitInputPixels: 24_000_000 })
      .rotate()
      .resize(1800, 1800, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' })
      .png()
      .toBuffer();
    if (image.length > 8_000_000) return '';
    const result = await new Promise<string>((resolve) => {
      const child = execFile(
        python,
        ['-I', join(process.cwd(), 'scripts', 'physics-ocr.py')],
        {
          env: { NODE_ENV: process.env.NODE_ENV, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '2' },
          encoding: 'utf8',
          timeout: 15000,
          maxBuffer: 64000,
        },
        (err, output) => resolve(err ? '' : output.trim()),
      );
      child.stdin?.on('error', () => resolve(''));
      child.stdin?.end(image);
    });
    // Limit the l/1 correction to OCR of explicit mass assignments. Never
    // rewrite symbolic expressions entered by the student.
    return isCartArc(result)
      ? result.replace(/(?<=m[A-Za-z_]?\s*=\s*)[lI](?=\s*kg)/g, '1')
      : result;
  } catch {
    return '';
  } finally {
    running--;
  }
}

function extract(s: string, pattern: RegExp) {
  const match = s.match(pattern);
  return match ? Number(match[1]) : undefined;
}
function parse(data: unknown) {
  const result = mechanismSchema.safeParse(data);
  return result.success ? result.data : null;
}

// Read only complete, unambiguous sets of observations. Answers, alternatives,
// and isolated diagram labels must not supply missing dimensions or speeds.
export async function localObservations(text: string, photo?: string): Promise<Mechanism | null> {
  const s = problemStem(
    text
      .normalize('NFKC')
      .replace(/[\s_]/g, '')
      .replace(/(倾角|夹角)0=/g, '$1θ=')
      .replace(/(摩擦(?:因数|系数)(?:为)?)[uμ]=/g, '$1μ=')
      .replace(/(变化量为)一(?=\d)/g, '$1-')
      .replace(/g-(?=\d)/g, 'g=')
      .replace(/(g[取=]\d+(?:\.\d+)?m\/s)(?![2^])/g, '$1^2'),
  );
  const repeat = readRepeated(text);
  if (repeat) return repeat;
  const cartArc = readCartArc(text);
  if (cartArc) return cartArc;
  const spring = readSpringBelt(s);
  if (spring) return spring;
  if (/斜面|弧形|圆弧|电场|拉力|外力作用|变力|第二次|再与|改为|反弹|绳断后/.test(s)) return null;
  const boat = symbolicBoat(s);
  if (boat) return boat;
  const gravity = extract(s, /g(?:取|=)(\d+(?:\.\d+)?)/) ?? 10;
  const friction = extract(
    s,
    /摩擦(?:因数|系数)(?:处处相同[,，]均)?(?:为)?(?:μ=)?(\d+(?:\.\d+)?)(?![\d/])/,
  );
  const length = extract(s, /(?:长度?|相距|距离)(?:为|是)?L?=?(\d+(?:\.\d+)?)m(?![a-z/])/);
  const masses = [...s.matchAll(/(\d+(?:\.\d+)?)kg(?![·⋅m])/gi)].map((v) => +v[1]);
  const speeds = [...s.matchAll(/([+-]?\d+(?:\.\d+)?)m\/s(?![2^])/g)].map((v) => +v[1]);
  if (needsBelt(s)) {
    if (
      !length ||
      friction == null ||
      masses.length > 1 ||
      /弹簧|抛出|飞出|落地|落点|滑离后|碰撞|两个物体/.test(s)
    )
      return null;
    const angle = extract(s, /(?:倾角|夹角)(?:为)?θ?=?(\d+(?:\.\d+)?)°/);
    const released = /轻放|无初速|由静止|从静止/.test(s);
    const diagram = s.match(/图示带轮从左到右为(AB|BA)[,，](水平|右高|左高)/);
    const entry = s.match(/[从自]([AB])端/);
    const movesRight = diagram && entry ? diagram[1][0] === entry[1] : null;
    const rises =
      movesRight != null && diagram && diagram[2] !== '水平'
        ? (diagram[2] === '右高') === movesRight
        : null;
    const uphill = rises === true || /(?:下端|底端).{0,15}(?:放|滑上|滑入)|沿.{0,3}上坡/.test(s);
    const downhill =
      rises === false || /(?:上端|顶端).{0,15}(?:放|释放|滑下|无初速)|沿.{0,3}下坡/.test(s);
    if (angle == null && !/水平(?:方向的?)?(?:传送带|皮带)|(?:传送带|皮带)水平/.test(s))
      return null;
    if (angle && uphill === downhill) return null;
    const right = /顺时针|(?:传送带|皮带|上表面).{0,5}向右运动/.test(s);
    const left = /逆时针|(?:传送带|皮带|上表面).{0,5}向左运动/.test(s);
    if (right === left || speeds.some((v) => v < 0)) return null;
    if (speeds.length !== (released ? 1 : 2)) return null;
    const beltSpeed = released
      ? speeds[0]
      : extract(s, /(?:传送带|皮带|带速)[^。]{0,15}?(?<![\d.])(\d+(?:\.\d+)?)m\/s/);
    if (!beltSpeed || !speeds.includes(beltSpeed)) return null;
    const tilt = photo && angle ? await readBeltTilt(photo, angle) : undefined;
    const fromRight = movesRight === false || /(?:在|从|自)(?:传送带|皮带)?右端/.test(s);
    const fromLeft = movesRight === true || /(?:在|从|自)(?:传送带|皮带)?左端/.test(s);
    if (fromRight === fromLeft && !tilt && !(released && !angle)) return null;
    const toRight =
      fromLeft !== fromRight ? fromLeft : tilt ? (tilt === 'upRight') === uphill : right;
    const speed = released ? 0 : speeds[1 - speeds.indexOf(beltSpeed)];
    return parse({
      kind: 'belt_motion',
      mass: masses[0] ?? 1,
      gravity,
      length,
      friction,
      representative: !masses.length,
      angleDeg: angle && downhill ? -angle : (angle ?? 0),
      direction: toRight ? 'right' : 'left',
      beltSpeed: toRight === right ? beltSpeed : -beltSpeed,
      sinAngle: extract(s, /sin\d+°=(0\.\d+)/i),
      entry: { kind: 'speed', speed },
    });
  }
  const line = englishLine(s) ?? symbolicLine(s);
  if (line) return line;
  if (!/光滑水平|水平面光滑|地面光滑/.test(s)) return null;
  if (
    /木板|平板小?车/.test(s) &&
    !masses.length &&
    !speeds.length &&
    /足够长|没有滑离/.test(s) &&
    /粗糙|动摩擦因数为μ/.test(s) &&
    !/碰撞|弹簧/.test(s) &&
    /向左/.test(s) &&
    /向右/.test(s) &&
    /[左右]端/.test(s)
  ) {
    const sign = /右端/.test(s) ? -1 : 1;
    const ratio = extract(s, /M=(\d+(?:\.\d+)?)m/);
    if (!ratio && /质量/.test(s)) return null;
    return parse({
      kind: 'free_plank',
      mass: 1,
      boardMass: ratio ?? 1,
      representative: true,
      gravity,
      friction: friction ?? 0.3,
      velocity: sign,
      boardVelocity: -sign,
      length,
    });
  }
  if (
    /木板|平板小?车/.test(s) &&
    /静止/.test(s) &&
    speeds.length === 1 &&
    masses.length === 2 &&
    length
  ) {
    const commonTime = extract(
      s,
      /(?:滑移|滑行|滑动|经过|历时)(\d+(?:\.\d+)?)(?:秒|s)后?(?:达到共速|相对(?:小车|板|木板)?静止)/,
    );
    if (!commonTime && friction == null) return null;
    if (!/滑上静止|静止的.{0,16}(?:木板|平板小?车)/.test(s)) return null;
    const boardFirst = s.search(/木板|平板小?车/) < s.search(/物块|滑块|木块/);
    return parse({
      kind: 'free_plank',
      gravity,
      length,
      friction,
      commonTime,
      mass: masses[boardFirst ? 1 : 0],
      boardMass: masses[boardFirst ? 0 : 1],
      velocity: /向左|从右端/.test(s) ? -Math.abs(speeds[0]) : speeds[0],
      boardVelocity: 0,
    });
  }
  if (/弹簧/.test(s)) {
    const ratio = s.match(/质量分别为(\d*)m(?:和|、)(\d*)m(?![a-z/])/);
    const energy = extract(s, /弹性势能.{0,6}?(\d+(?:\.\d+)?)J/);
    if (
      !/压缩/.test(s) ||
      !/静止/.test(s) ||
      !/分离|脱离|弹开/.test(s) ||
      speeds.length ||
      /碰撞/.test(s)
    )
      return null;
    if (
      !(ratio || masses.length === 2) ||
      (!energy && !ratio) ||
      (!energy && /弹性势能.{0,8}\d/.test(s))
    )
      return null;
    return parse({
      kind: 'separation',
      spring: true,
      massA: ratio ? Number(ratio[1] || 1) : masses[0],
      massB: ratio ? Number(ratio[2] || 1) : masses[1],
      initialSpeed: 0,
      representative: !!ratio,
      release: { kind: 'energy', value: energy ?? 1 },
    });
  }
  if (!/正碰|碰撞|相撞/.test(s) || /弹簧|木板|第三|墙|同时|反复|碰后速度|碰后.{0,10}静止/.test(s))
    return null;
  const sameP = extract(s, /动量均为(\d+(?:\.\d+)?)kg[·⋅]?m\/s/);
  const impulse = extract(
    s,
    /(?:动量变化量|冲量)(?:为|=)[+−-]?(\d+(?:\.\d+)?)(?:kg[·⋅]?m\/s|N·?s)/,
  );
  if (/动量变化量|冲量/.test(s) && impulse == null) return null;
  const elastic = /(?<!非)弹性(?:正碰|碰撞)/.test(s);
  const sticky = /完全非弹性|粘连|黏连|粘在一起/.test(s);
  if (elastic && sticky) return null;
  const e = elastic ? 1 : sticky ? 0 : null;
  const restitution = extract(s, /恢复系数(?:为|e=)(\d+(?:\.\d+)?)/);
  const objects = [];
  let representative = false;
  if (masses.length === 2 && /mA=/.test(s) && /mB=/.test(s)) {
    for (const [i, id] of ['A', 'B'].entries()) {
      const mass = extract(s, new RegExp('m' + id + '=([0-9.]+)kg'));
      if (!mass) return null;
      const v =
        sameP != null ? sameP / mass : extract(s, new RegExp('[vV]' + id + '=([+-]?[0-9.]+)m/s'));
      if (v == null || /相向|向左/.test(s)) return null;
      objects.push({ id, x: i * 2, v, mass });
    }
  } else if (
    /静止/.test(s) &&
    !masses.length &&
    !speeds.length &&
    !impulse &&
    !/向左|冲量|末速度|[0-9]J|[0-9]g|[0-9]cm/.test(s)
  ) {
    // A ratio problem with a stationary target. Preserve both coefficients,
    // taking m and the incoming speed as the units.
    const coefficients = [...s.matchAll(/质量为(\d*)m(?![a-z/])/g)].map((v) => Number(v[1] || 1));
    if (coefficients.length !== 2 || s.indexOf('静止') < s.indexOf('质量为')) return null;
    representative = true;
    objects.push(
      { id: 'A', x: 0, v: 1, mass: coefficients[0] },
      { id: 'B', x: 2, v: 0, mass: coefficients[1] },
    );
  } else return null;
  if (objects[0].v <= objects[1].v) return null;
  return parse({
    kind: 'line_impacts',
    representative,
    shape: /球/.test(s) ? 'ball' : 'block',
    objects,
    impacts: [{ a: 'A', b: 'B', e: restitution ?? e, impulseMagnitude: impulse }],
  });
}
