import { z } from 'zod';
import type { PhysicsSceneSpec } from './scene-spec';

// A binding links occurrences of a symbol, including inside arrays. Paths
// only match existing numeric leaves. They are never used to assign keys.
export const symbolSchema = z.object({
  name: z.string().regex(/^[a-zA-Zμθαβℓ][a-zA-Z0-9]{0,7}$/),
  value: z.number().positive(),
  unit: z.string().max(12),
  bindings: z
    .array(
      z.object({
        path: z.string().min(1).max(96),
        factor: z.number().finite(),
      }),
    )
    .min(1)
    .max(48),
});
export type DemoSymbol = z.infer<typeof symbolSchema>;

export function mapQuantities(
  value: unknown,
  fn: (path: string, item: unknown) => unknown,
  path = '',
): unknown {
  if (Array.isArray(value)) return value.map((v, i) => mapQuantities(v, fn, path + '.' + i));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key,
        mapQuantities(v, fn, path ? path + '.' + key : key),
      ]),
    );
  return fn(path, value);
}

export function substituteSymbols(model: unknown, symbols: DemoSymbol[]) {
  const values = new Map<string, number>();
  for (const s of symbols) for (const b of s.bindings) values.set(b.path, s.value * b.factor);
  return mapQuantities(model, (path, v) => (typeof v === 'number' ? (values.get(path) ?? v) : v));
}

export function withSymbols(spec: PhysicsSceneSpec, symbols: DemoSymbol[]): PhysicsSceneSpec {
  if (!symbols.length || !spec.mechanism) return spec;
  const fields = new Map<string, unknown>();
  mapQuantities(spec.mechanism, (path, n) => fields.set(path, n));
  const valid = symbols.filter((s) =>
    s.bindings.every((b) => {
      const n = fields.get(b.path);
      return typeof n === 'number' && Math.abs(n - b.factor * s.value) < 1e-7;
    }),
  );
  if (!valid.length) return spec;
  const params = valid.map((s) => {
    const id = 'symbol.' + s.name;
    const limit = s.unit === '°' ? 75 : s.unit === 'm/s²' ? 30 : s.unit === '' ? 1 : Infinity;
    const min = s.value / 2,
      max = Math.max(s.value, Math.min(s.value * 2, limit));
    return {
      id,
      target: id,
      label: '演示值 ' + s.name,
      unit: s.unit,
      value: s.value,
      min,
      max,
      step: s.value / 20,
    };
  });
  // A single-field control would detach e.g. v from 2v. Keep independent
  // choices such as an unknown restitution or the number of repetitions.
  const independent = spec.parameters.filter(
    (p) =>
      (spec.mechanism?.kind === 'arc_transfer' ||
        spec.mechanism?.kind === 'flight_arc_impact' ||
        spec.mechanism?.kind === 'string_pendulum' ||
        ['count', 'e', 'massRatio', 'middleMass', 'cartMass'].includes(p.id)) &&
      !valid.some((s) => s.bindings.some((b) => b.path === p.id || b.path.endsWith('.' + p.id))),
  );
  return { ...spec, symbols: valid, parameters: [...params, ...independent].slice(0, 10) };
}
