// Refine approximate model bounds on high-contrast scans only. Never cut through
// a continuous baseline or axis to make the suggested rectangle smaller.
export function fitFigure(data: Uint8ClampedArray, w: number, h: number, box: readonly number[]) {
  const [x, y, right, bottom] = box;
  let l = Math.floor((x * w) / 1000),
    t = Math.floor((y * h) / 1000),
    r = Math.ceil((right * w) / 1000),
    b = Math.ceil((bottom * h) / 1000);
  const original = { l, t, r, b };
  const ink = (i: number, j: number) => data[4 * (j * w + i) + 1] < 180;
  const row = (j: number) => {
    let count = 0;
    for (let i = l; i < r; i++) if (ink(i, j)) count++;
    return count;
  };
  const pad = Math.max(2, Math.round(h * 0.005));
  // Find a clean separator close to the proposed top and bottom.
  function gap(start: number, limit: number, step: number) {
    let run = 0;
    for (let j = start; j >= 0 && j < h && Math.abs(j - start) <= limit; j += step) {
      run = row(j) <= 1 ? run + 1 : 0;
      if (run >= pad) return j - Math.trunc((step * run) / 2);
    }
    return null;
  }
  const limit = Math.min(Math.ceil(h * 0.1), Math.floor((b - t) / 3));
  const topGap = gap(t, limit, 1) ?? gap(t, limit, -1);
  const bottomGap = gap(b - 1, limit, 1);
  if (topGap === null || bottomGap === null || bottomGap - topGap < (b - t) * 0.65) return original;
  t = topGap;
  b = bottomGap;
  const col = (i: number) => {
    for (let j = t; j < b; j++) if (ink(i, j)) return true;
    return false;
  };
  function extend(start: number, step: number) {
    let run = 0;
    for (let i = start; i >= 0 && i < w && Math.abs(i - start) < w * 0.25; i += step) {
      run = col(i) ? 0 : run + 1;
      if (run >= Math.max(4, w * 0.015)) return i;
    }
    return start;
  }
  l = extend(l, -1);
  r = extend(r - 1, 1) + 1;
  return { l, t, r, b };
}
