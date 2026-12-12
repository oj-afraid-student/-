import 'server-only';
import sharp from 'sharp';

type Axes = { x: number; y: number; width: number; height: number };

// Measure separate solid colour traces. Short dashed guides, text and axes do not span a segment.
function traceRatios(rgb: Buffer, w: number, axes: Axes) {
  const { x, y, width, height } = axes;
  const visited = new Set<number>(),
    segments = [];
  const hue = (i: number) => {
    const r = rgb[3 * i],
      g = rgb[3 * i + 1],
      b = rgb[3 * i + 2];
    const hi = Math.max(r, g, b),
      lo = Math.min(r, g, b);
    if (hi - lo < 54) return -1;
    return hi === r ? (g > b ? 0 : 5) : hi === g ? (b > r ? 2 : 1) : r > g ? 4 : 3;
  };
  for (let row = y; row <= y + height; row++)
    for (let col = x; col < x + width; col++) {
      const i = row * w + col,
        colour = hue(i);
      if (colour < 0 || visited.has(i)) continue;
      let l = col,
        r = col,
        top = row,
        bottom = row;
      const queue = [i];
      visited.add(i);
      for (let j = 0; j < queue.length; j++) {
        const px = queue[j] % w,
          py = Math.floor(queue[j] / w);
        l = Math.min(l, px);
        r = Math.max(r, px);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px + dx,
              ny = py + dy,
              n = ny * w + nx;
            if (
              nx < x ||
              nx >= x + width ||
              ny < y ||
              ny > y + height ||
              visited.has(n) ||
              hue(n) !== colour
            )
              continue;
            visited.add(n);
            queue.push(n);
          }
      }
      if (r - l > width * 0.085 && bottom - top > height * 0.065) {
        // Only descending, approximately straight lines qualify.
        const slope = (bottom - top) / (r - l);
        if (
          queue.every(
            (n) =>
              Math.abs(Math.floor(n / w) - top - ((n % w) - l) * slope) <
              Math.max(4, height * 0.025),
          )
        )
          segments.push({ l, r, top, bottom });
      }
    }
  const zero = y + height;
  const pre = segments.find(
    (line) => line.l - x < width * 0.035 && zero - line.bottom > height * 0.1,
  );
  if (!pre) return null;
  const post = segments
    .filter(
      (line) => Math.abs(line.l - pre.r) < width * 0.035 && zero - line.bottom < height * 0.035,
    )
    .sort((a, b) => a.top - b.top);
  if (post.length !== 2 || post[0].r <= post[1].r) return null;
  const scale = zero - pre.top;
  return {
    beforeA: (zero - pre.bottom) / scale,
    afterA: (zero - post[1].top) / scale,
    afterB: (zero - post[0].top) / scale,
    stopRatio: (post[0].r - x) / (pre.r - x),
  };
}

// Locate a horizontal axis extending right from the foot of a tall vertical axis.
// On unstructured photos retain the original rather than cropping by page position.
export async function graphDetail(photo: string) {
  const bytes = Buffer.from(photo.slice(photo.indexOf(',') + 1), 'base64');
  const input = sharp(bytes, { limitInputPixels: 24_000_000 })
    .rotate()
    .flatten({ background: '#fff' });
  const {
    data,
    info: { width: w, height: h },
  } = await input
    .clone()
    .resize({ width: 820, height: 820, fit: 'inside', withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let best: { x: number; y: number; width: number; height: number; score: number } | undefined;
  const at = (x: number, y: number) => data[y * w + x] < 158;
  for (let y = 1; y < h - 1; y++) {
    let start = 0;
    for (let x = 0; x < w; x++) {
      if (at(x, y) && x < w - 1) continue;
      const length = x - start;
      if (length > Math.max(35, w * 0.1)) {
        for (let col = start; col < Math.min(x, start + Math.ceil(length * 0.08) + 2); col++) {
          let top = y;
          while (top > 0 && at(col, top - 1)) top--;
          const height = y - top;
          if (height < Math.max(32, h * 0.09)) continue;
          const score = (x - col) * height;
          if (!best || score > best.score) best = { x: col, y: top, width: x - col, height, score };
        }
      }
      start = x + 1;
    }
  }
  if (!best) return null;
  const { x, y, width, height } = best;
  const left = Math.max(0, Math.floor(x - width * 0.32)),
    top = Math.max(0, Math.floor(y - height * 0.22));
  const right = Math.min(w, Math.ceil(x + width * 1.2)),
    bottom = Math.min(h, Math.ceil(y + height * 1.24));
  // Apply coordinates on the oriented original to preserve the printed digits.
  const { data: oriented, info } = await input.png().toBuffer({ resolveWithObject: true });
  const sx = info.width / w,
    sy = info.height / h;
  const crop = await sharp(oriented)
    .extract({
      left: Math.floor(left * sx),
      top: Math.floor(top * sy),
      width: Math.max(1, Math.floor((right - left) * sx)),
      height: Math.max(1, Math.floor((bottom - top) * sy)),
    })
    .resize({ width: 950, height: 950, fit: 'inside' })
    .jpeg({ quality: 90 })
    .toBuffer();
  const rgb = await input
    .clone()
    .resize(w, h, { fit: 'fill' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer();
  return {
    url: 'data:image/jpeg;base64,' + crop.toString('base64'),
    ratios: traceRatios(rgb, w, best),
  };
}
