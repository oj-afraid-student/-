import { mapQuantities, type DemoSymbol } from './symbols';

export function mathText(text: string) {
  return text
    .normalize('NFKC')
    .replace(/\\(?:mathrm|text|mathit|left|right|rm|quad|,|;|!)/g, '')
    .replace(/\\(?:d|t)?frac\s*{([^{}]+)}\s*{([^{}]+)}/g, '$1/$2')
    .replace(/\\mu/g, 'μ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\ell/g, 'l')
    .replace(/\\(?:cdot|times)|[×·]/g, '*')
    .replace(/[−－]/g, '-')
    .replace(/[\s_$\\{}“”"']/g, '')
    .replace(/千克|公斤/g, 'kg')
    .replace(/米每秒|米\/秒/g, 'm/s')
    .replace(/米/g, 'm');
}

// A symbolic input is a named independent quantity, not an arbitrary hole in
// the prompt. Resolve homogeneous multiples only; solvers determine unknowns.
const measures = [
  [/mass/i, 'kg', 1, /^[mM]\w*$/],
  [/gravity$/, 'm/s²', 10, /^g$/],
  [/speed|velocity|^v[xy]?$|^after[AB]$|^before[AB]$|^initialA$/i, 'm/s', 4, /^[vVuU]\w*$/],
  [/friction$/i, '', 0.25, /^μ\d*$/],
  [/angleDeg$/i, '°', 30, /^[θαβ]$/],
  [/energy$/i, 'J', 4, /^E\w*$/],
  [/stiffness$|^k$/, 'N/m', 40, /^k\d*$/],
  [
    /height|length|radius|drop|distance|compression|offset|gap|^bc$|^cd$|travelToLowest|^run$/i,
    'm',
    1,
    /^[HRrLlhdsxℓ]\w*$/,
  ],
  [/time$|^seconds$/i, 's', 1, /^[tT]\w*$/],
  [/force$/i, 'N', 5, /^F\w*$/],
] as const;

const scalar =
  /^([+-]?)(?:(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?\*?)?([a-zA-Zμθαβℓ][a-zA-Z0-9]{0,7})(?:\/(\d+(?:\.\d+)?))?$/;
function multiple(raw: string) {
  const m = scalar.exec(raw);
  if (!m) return null;
  const factor =
    ((m[1] === '-' ? -1 : 1) * Number(m[2] || 1)) / Number(m[3] || 1) / Number(m[5] || 1);
  return Number.isFinite(factor) && factor !== 0 ? { name: m[4], factor } : null;
}

export function resolveSymbols(model: unknown, source: string) {
  const text = mathText(source).split(/下列|以下说法|选项|[AＡ][.．、](?![BＢ])/)[0];
  const symbols = new Map<string, DemoSymbol>();
  const resolved = mapQuantities(model, (path, item) => {
    if (typeof item !== 'string' || !item || item.length > 48) return item;
    let field = path.split('.').at(-1)!;
    if (field === 'value' && model && typeof model === 'object') {
      if (path === 'release.value' && 'release' in model)
        field = String((model.release as { kind?: string })?.kind);
      if (path === 'incoming.value' && 'incoming' in model)
        field = String((model.incoming as { kind?: string })?.kind);
      if (path === 'outgoing.value' && 'outgoing' in model)
        field = String((model.outgoing as { kind?: string })?.kind);
    }
    const measure = measures.find(([re]) => re.test(field));
    if (!measure) return item;
    const [, unit, start, allowed] = measure;
    const read = multiple(mathText(item));
    if (!read) return item;
    let { name, factor } = read;
    const seen = new Set<string>();
    while (!seen.has(name)) {
      if (
        !allowed.test(name) ||
        !new RegExp('(?<![a-zA-Z])' + name + '(?![a-zA-Z0-9]|/s)').test(text)
      )
        return item;
      seen.add(name);
      // Keep actual readings, including zero, and aliases such as M = 3m.
      const assignment = text.match(
        new RegExp('(?<![a-zA-Z])' + name + '(?:=|取|为)([^,。；;、，()]{1,28})'),
      )?.[1];
      if (assignment) {
        const n = assignment.match(
          /^([+-]?\d+(?:\.\d+)?)(cm|mm|kg|g|m\/s(?:\^?2)?|m|N\/m|J|°|s|N)?(?![a-zA-Z0-9./])/,
        );
        const alias = multiple(assignment.match(/^[\d.a-zA-Zμθαβℓ*/]+/)?.[0] ?? '');
        if (alias && allowed.test(alias.name) && !(n && n[2] === unit)) {
          name = alias.name;
          factor *= alias.factor;
          continue;
        }
        if (n) {
          const u = n[2] ?? unit;
          if (unit === 'm' && (u === 'cm' || u === 'mm'))
            return (factor * +n[1]) / (u === 'cm' ? 100 : 1000);
          if (unit === 'kg' && u === 'g') return (factor * +n[1]) / 1000;
          if (u === unit || (unit === 'm/s²' && /^m\/s(?:\^?2)?$/.test(u))) return factor * +n[1];
        }
        // An unreadable assignment, fraction or unsupported relation must
        // not silently become an independent variable.
        if (/^[\da-zA-Zμθαβℓ+-]/.test(assignment)) return item;
      }
      if (symbols.size >= 10 && !symbols.has(name)) return item;
      const entry =
        symbols.get(name) ??
        ({
          name,
          unit,
          value: name === 'M' ? 2 : start,
          bindings: [],
        } as DemoSymbol);
      if (entry.unit !== unit || entry.bindings.length >= 48 || path.length > 96) return item;
      entry.bindings.push({ path, factor });
      symbols.set(name, entry);
      return factor * entry.value;
    }
    return item;
  });
  if (
    symbols.size &&
    resolved &&
    typeof resolved === 'object' &&
    'kind' in resolved &&
    [
      'line_impacts',
      'free_plank',
      'relative_walk',
      'free_wedge',
      'separation',
      'belt_motion',
      'vertical_spring_impact',
      'incline_spring_impact',
    ].includes(String(resolved.kind))
  )
    Object.assign(resolved, { representative: true });
  return { model: resolved, symbols: [...symbols.values()] };
}
