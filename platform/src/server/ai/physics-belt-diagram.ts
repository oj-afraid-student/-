import 'server-only';
import sharp from 'sharp';

// The angle printed in the question is authoritative. The picture can still
// resolve which end is higher. Only trust an elongated, connected stroke with
// a plausible tilt. A diagram with conflicting strokes gives no orientation.
export async function readBeltTilt(
  photo: string,
  angle: number,
): Promise<'upRight' | 'upLeft' | undefined> {
  if (Math.abs(angle) < 10 || !photo.startsWith('data:image/')) return;
  const bytes = Buffer.from(photo.slice(photo.indexOf(',') + 1), 'base64');
  const pixels = await sharp(bytes, { limitInputPixels: 24_000_000 })
    .rotate()
    .flatten({ background: '#fff' })
    .resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true })
    .catch(() => null);
  if (!pixels) return;
  const {
    data,
    info: { width: w, height: h },
  } = pixels;
  const queue = new Int32Array(w * h);
  let upRight = 0,
    upLeft = 0;
  for (let first = 0; first < data.length; first++) {
    if (data[first] > 182) continue;
    let size = 1,
      sx = 0,
      sy = 0,
      sxy = 0,
      sxx = 0,
      syy = 0;
    queue[0] = first;
    data[first] = 255;
    for (let k = 0; k < size; k++) {
      const i = queue[k],
        x = i % w,
        y = Math.floor(i / w);
      sx += x;
      sy += y;
      sxy += x * y;
      sxx += x * x;
      syy += y * y;
      for (let row = Math.max(0, y - 1); row <= Math.min(h - 1, y + 1); row++)
        for (let col = Math.max(0, x - 1); col <= Math.min(w - 1, x + 1); col++) {
          const j = row * w + col;
          if (data[j] <= 182) {
            queue[size++] = j;
            data[j] = 255;
          }
        }
    }
    if (size < 60) continue;
    const xx = sxx - (sx * sx) / size,
      yy = syy - (sy * sy) / size,
      xy = sxy - (sx * sy) / size;
    const tilt = (Math.atan2(2 * xy, xx - yy) * 90) / Math.PI;
    const span = Math.sqrt((12 * (xx + yy)) / size);
    if (
      span < Math.max(70, 0.12 * w) ||
      Math.abs(tilt) < 10 ||
      Math.abs(Math.abs(angle) - Math.abs(tilt)) > 15 ||
      Math.abs(xy) < 0.7 * Math.sqrt(xx * yy)
    )
      continue;
    // Pixel y grows downwards.
    if (xy < 0) upRight = Math.max(upRight, span);
    else upLeft = Math.max(upLeft, span);
  }
  if (upRight > 1.5 * upLeft) return 'upRight';
  if (upLeft > 1.5 * upRight) return 'upLeft';
}
