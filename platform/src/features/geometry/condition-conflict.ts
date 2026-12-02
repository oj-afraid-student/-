/** Detect a positive edge length and an assertion that its two endpoints coincide. */
export function coincidentEdgeConflict(conditions: string[]): string | undefined {
  const point = "[A-Z](?:[0-9]+|['′])?";
  const edge = point + point;
  const normalized = conditions.map((text) =>
    text
      .replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080))
      .replace(/[\s${}_]/g, '')
      .replace(/＝/g, '='),
  );
  const lengths = new Map<string, number>();
  for (const row of normalized) {
    for (const match of row.matchAll(
      new RegExp('(?<![A-Za-z0-9])((?:' + edge + '=)+)([0-9]+(?:\\.[0-9]+)?)(?=$|[，,；;。])', 'g'),
    )) {
      if (!(Number(match[2]) > 0)) continue;
      for (const segment of match[1].slice(0, -1).split('=')) {
        const ends = segment.match(new RegExp(point, 'g'))!;
        lengths.set(ends.sort().join('/'), Number(match[2]));
      }
    }
  }
  for (const row of normalized) {
    for (const phrase of row.split(/[，,；;。]/)) {
      if (/投影|不重合|是否|若|假设|折叠后|翻折后/.test(phrase)) continue;
      const m = new RegExp(
        '(' + point + ')(?:与|和|、)(' + point + ')(?:两点)?(?:重合|为同一(?:个)?(?:顶)?点)',
      ).exec(phrase);
      if (!m) continue;
      const length = lengths.get([m[1], m[2]].sort().join('/'));
      if (length !== undefined)
        return (
          '条件中既有 ' +
          m[1] +
          m[2] +
          ' = ' +
          length +
          '，又有“' +
          m[1] +
          ' 与 ' +
          m[2] +
          ' 重合”。请对照原题核对；若只是图上看起来重合，请删除这条重合条件或注明“仅投影重合”。'
        );
    }
  }
}
