import type { Drawing } from '@/shared/physics-drawing';

const compact = (s: string) => s.normalize('NFKC').replace(/\s|[$\\{}_]/g, '');
const floor = /地面|水平面|斜面|地板|地基/;
const board = /木板|长板|平板(?!车)|滑板(?!车)|薄板/;
const vehicle = /车|带轮|装有轮/;
const cartKinds = new Set(['flatCart', 'stopCart']);
const boardKinds = new Set(['board', 'stopBoard']);

// Keep subscripts when binding P, P₁ and P₂. A moving board still has no wheels.
export function supportRules(source: string) {
  const t = compact(source);
  const hasBoard = board.test(t),
    hasVehicle = vehicle.test(t);
  const roles = new Map<string, string>();
  for (const [, noun, list] of t.matchAll(
    /(平板车|小车|货车|木板|长板|平板|薄板|滑板|水平面|地面|斜面|滑块|物块|物体)([A-Z]\d*(?:[和与、,][A-Z]\d*)*)/g,
  )) {
    for (const id of list.split(/[和与、,]/)) roles.set(id, noun);
  }
  const prompt = [
    '先逐一核对题干中的承载面和编号。每个承载面只画一次，在lines中填写name（如地面、木板P₁、小车C）及kind。禁止再用objects重复绘制。地面、光滑水平面及固定斜面必须用track，不加轮子。平板、长木板用board，运动、光滑或摩擦小都不能推断有轮。平板车才用flatCart。只有明确挡板才用stopBoard或stopCart。只有货车驾驶室使用truck。不要使用cart。',
    !hasVehicle ? '题干没有车，禁用flatCart、stopCart、truck、cart。' : '',
    hasBoard ? '保留每一块板的独立上表面，板厚6，板底与地面贴合。' : '',
    '题干编号对应关系' + JSON.stringify(Object.fromEntries(roles)),
  ].join('\n');
  function validate(d: Drawing) {
    for (const stage of d.stages) {
      const seen = new Set<string>();
      let boards = 0;
      for (const line of stage.lines) {
        const name = compact(line.name ?? '');
        const id = name.match(/[A-Z]\d*$/)?.[0];
        const noun = (id && roles.get(id)) || name;
        if (floor.test(noun) || floor.test(name)) {
          line.kind = 'track';
          delete line.motion;
          continue;
        }
        if (!name && line.kind && cartKinds.has(line.kind) && !hasVehicle)
          return '带轮图元缺少题干依据，请标明对应的板或地面。';
        if (!line.kind || (!cartKinds.has(line.kind) && !boardKinds.has(line.kind))) continue;
        if ((!hasVehicle && hasBoard) || board.test(noun)) {
          line.kind = /挡板/.test(t) && /stop/.test(line.kind) ? 'stopBoard' : 'board';
        } else if (!hasVehicle && cartKinds.has(line.kind))
          return '题中无车辆，请核对地面、轨道和物块。';
        else if (hasVehicle && vehicle.test(noun) && boardKinds.has(line.kind))
          line.kind = line.kind === 'stopBoard' ? 'stopCart' : 'flatCart';
        if (cartKinds.has(line.kind) && hasBoard && (!name || !vehicle.test(noun)))
          return '请分别标明木板和车的名称，禁止混用。';
        if (id && seen.has(id)) return '同一承载物重复绘制。';
        if (id) seen.add(id);
        if (boardKinds.has(line.kind)) boards++;
      }
      if (boards && /水平面|水平地面/.test(t) && !stage.lines.some((l) => l.kind === 'track'))
        return '缺少水平地面，请在板底绘制track。';
      if (hasBoard && !boards) return '缺少木板，请用board绘制板的上表面。';
      for (const o of stage.objects) {
        const n = compact(o.name),
          id = n.match(/[A-Z]\d*$/)?.[0];
        const noun = (id && roles.get(id)) || n;
        if (floor.test(noun) || board.test(noun) || (id && seen.has(id)))
          return '板、地面和已画出的承载物不能再放入objects。';
        if (o.shape === 'cart' || (o.shape === 'truck' && !/货车|卡车/.test(t)))
          return '车体类型错误，按题意改用lines中的板或车。';
      }
    }
  }
  return { prompt, validate };
}

// Snap small placement errors on horizontal supports in the 700 × 350 viewBox.
export function alignSupports(d: Drawing, source: string) {
  for (const stage of d.stages) {
    const horizontal = stage.lines.filter((l) => l.y === l.y2 && l.x2 > l.x);
    const supports = horizontal.filter(
      (l) => boardKinds.has(l.kind ?? '') || cartKinds.has(l.kind ?? ''),
    );
    const tracks = horizontal.filter((l) => l.kind === 'track');
    for (const l of supports) {
      const height = boardKinds.has(l.kind!) ? 6 : 12;
      const floor = tracks.find(
        (t) => t.x <= l.x && t.x2 >= l.x2 && Math.abs(t.y - l.y - height) <= 4,
      );
      if (floor && floor.y >= height) l.y = l.y2 = floor.y - height;
      const label = l.name?.normalize('NFKC').match(/[A-Z]\d*$/)?.[0];
      if (
        label &&
        (stage.marks?.length ?? 0) < 16 &&
        !stage.marks?.some((m) => m.text === label) &&
        l.y <= 95
      ) {
        (stage.marks ??= []).push({ text: label, x: (l.x + l.x2) / 2, y: l.y + 4.6 });
      }
    }
    for (const o of stage.objects) {
      if (o.tilt || !['block', 'ball'].includes(o.shape)) continue;
      const half = (o.shape === 'block' ? 25 : 24) / 7;
      const byDistance = [...supports].sort(
        (a, b) => Math.max(0, a.x - o.x, o.x - a.x2) - Math.max(0, b.x - o.x, o.x - b.x2),
      );
      const surface = byDistance.find(
        (l) =>
          o.y >= l.y - 2 * half - 4 &&
          o.y <= l.y + 4 &&
          o.x >= l.x - 6 &&
          o.x <= l.x2 + 6 &&
          l.x2 - l.x > half * 2,
      );
      if (surface && surface.y >= half * 2) {
        if ((o.x >= surface.x && o.x <= surface.x2) || /滑上|滑入|板上/.test(source)) {
          o.x = Math.max(surface.x + half, Math.min(surface.x2 - half, o.x));
          o.y = surface.y - half * 2;
        }
      }
    }
  }
  return d;
}
