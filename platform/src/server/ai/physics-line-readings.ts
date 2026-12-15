import 'server-only';
import { lineImpactSchema } from '@/features/physics/impact-schema';

function line(data: unknown) {
  const parsed = lineImpactSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

// Read symbolic mass coefficients before selecting representative units.
// Never take the target quantity from the multiple-choice alternatives.
export function symbolicLine(s: string) {
  if (
    !/碰撞|正碰|相撞|碰后/.test(s) ||
    !/静止/.test(s) ||
    /弹簧|传送带|木板|斜面|摩擦|冲量|外力|[0-9](?:kg|g|cm|m\/s|J)|碰撞后.{0,6}静止/.test(s)
  )
    return null;
  const three = /三个|三球|[、,]C静止|A[、,]B[、,]C/.test(s);
  const shape = /球/.test(s) ? 'ball' : 'block';
  if (three && /同一直线/.test(s) && /A.{0,8}向B/.test(s) && /光滑/.test(s)) {
    const equal = /质量均为m|质量相同|等质量/.test(s);
    function coefficient(label: string) {
      const v = s.match(new RegExp('m' + label + '=(\\d*(?:\\.\\d+)?)m(?![a-z/])', 'i'));
      return equal ? 1 : v ? Number(v[1] || 1) : null;
    }
    const first = coefficient('A'),
      last = coefficient('C');
    const stick = /A[与、,和]B碰后(?:粘|黏)/.test(s);
    const elastic = /弹性球|均.{0,3}弹性碰撞/.test(s);
    if (!first || !last || (!elastic && !(stick && /AB与C.{0,4}弹性碰撞/.test(s)))) return null;
    const mid =
      coefficient('B') ?? (elastic && /最大|最优/.test(s) ? Math.sqrt(first * last) : null);
    if (!mid) return null;
    return line({
      kind: 'line_impacts',
      representative: true,
      shape,
      objects: [first, mid, last].map((mass, i) => ({
        id: 'ABC'[i],
        mass,
        x: 2 * i,
        v: i === 0 ? 1 : 0,
      })),
      impacts: [
        { a: 'A', b: 'B', e: stick ? 0 : 1 },
        { a: 'B', b: 'C', e: 1 },
      ],
    });
  }
  if (three || !/正碰|弹性碰撞/.test(s) || /非弹性|向左|速度大小为\d|恢复系数/.test(s)) return null;
  const masses = [...s.matchAll(/质量为(\d*(?:\.\d+)?)m(?![a-z/])/g)].map((m) => Number(m[1] || 1));
  const unknownRatio =
    !masses.length &&
    !/质量|m[AB]=/.test(s) &&
    /运动的球?A|A向/.test(s) &&
    /静止的球?B/.test(s) &&
    /弹性碰撞/.test(s);
  if (!unknownRatio && (masses.length !== 2 || !/质量为.*A.*静止.*B/.test(s))) return null;
  const incoming = s.match(/速度(?:为|大小为)?(\d*(?:\.\d+)?)v/);
  return line({
    kind: 'line_impacts',
    representative: true,
    shape,
    exploreMassRatio: unknownRatio,
    objects: [
      { id: 'A', x: 0, v: Number(incoming?.[1] || 1), mass: masses[0] ?? 1 },
      { id: 'B', x: 2, v: 0, mass: masses[1] ?? 1 },
    ],
    impacts: [{ a: 'A', b: 'B', e: /弹性(?:正碰|碰撞)/.test(s) ? 1 : null }],
  });
}

// Textbook straight-line data also appears as "3u and u", "2m and
// 3m", or signed SI observations. Resolve the direction independently.
export function englishLine(s: string) {
  if (
    !/collision|collides/i.test(s) ||
    !/particles?|spheres?/i.test(s) ||
    /threeparticles|spring|friction|wall|inclined/i.test(s)
  )
    return null;
  const ids =
    s.match(/(?:sphere|particle)s?([A-Z])and([A-Z])/)?.slice(1) ??
    [...s.matchAll(/(?:sphere|particle)([A-Z])(?=of|moving|is|,)/g)].map((m) => m[1]);
  const [a, b] = ids.length >= 2 ? ids : ['A', 'B'];
  const text = s
    .toLowerCase()
    .replace(/[−–]/g, '-')
    .replace(/ms\^?-1|m\/s/g, 'm/s');
  const opposite = /towardseachother|oppositedirections/.test(text);
  const same = /samedirection/.test(text);
  if (opposite === same || a === b) return null;
  const pair = text.match(/masses(\d*(?:\.\d+)?)(kg|m)and(\d*(?:\.\d+)?)\2/);
  const scale = (v: string) => Number(v || 1);
  const masses = pair
    ? [scale(pair[1]), scale(pair[3])]
    : [...text.matchAll(/mass(\d*(?:\.\d+)?)(?:kg|m)(?=is|and|moving|are|,|on)/g)].map((m) =>
        scale(m[1]),
      );
  if (/identicalparticles/.test(text) && masses.length === 1) masses.push(masses[0]);
  if (
    text.includes('massof' + b.toLowerCase() + 'istwicethatof' + a.toLowerCase()) &&
    !masses.length
  )
    masses.push(1, 2);
  const speeds = text.match(
    /(?:speeds|velocities)(?:of)?(\d*(?:\.\d+)?)(u|m\/s)and(\d*(?:\.\d+)?)\2/,
  );
  const values = speeds
    ? [scale(speeds[1]), scale(speeds[3])]
    : [...text.matchAll(/speed(\d*(?:\.\d+)?)(?:m\/s|u)/g)].map((m) => scale(m[1]));
  if (/eachparticle/.test(text) && values.length === 1) values.push(values[0]);
  if (masses.length !== 2 || values.length < 2 || values.length > 3) return null;
  const v = values[0],
    w = opposite ? -values[1] : values[1];
  if (!(v > w && v > 0)) return null;
  const afterB = text.includes(b.toLowerCase() + 'isbroughttorest') ? 0 : undefined;
  const afterA =
    values.length === 3 &&
    text.includes('afterthecollision,' + a.toLowerCase() + 'continuesinthesamedirection')
      ? values[2]
      : undefined;
  if (values.length === 3 && afterA == null) return null;
  const impulse = text.match(/magnitudeoftheimpulse.{0,30}?(?:is|=)(\d*(?:\.\d+)?)mu/);
  const coefficient = text.match(
    /coefficientofrestitution(?:between[a-z]+)?is(0(?:\.\d+)?|1)(?![\d./])/,
  );
  const fraction = text.match(/coefficientofrestitutionis(\d+)\/([1-9]\d*)(?![\d/])/);
  const e = fraction
    ? Number(fraction[1]) / Number(fraction[2])
    : coefficient
      ? Number(coefficient[1])
      : null;
  if (
    e == null &&
    afterA == null &&
    afterB == null &&
    !impulse &&
    !/coefficientofrestitution(?:between[a-z]+)?ise[.,]|bothparticlesarereversed/.test(text)
  )
    return null;
  return line({
    kind: 'line_impacts',
    shape: 'ball',
    representative: !text.includes('kg') || !text.includes('m/s'),
    objects: [
      { id: a, x: 0, mass: masses[0], v },
      { id: b, x: 2, mass: masses[1], v: w },
    ],
    impacts: [
      { a, b, e, afterA, afterB, impulseMagnitude: impulse ? scale(impulse[1]) : undefined },
    ],
  });
}
