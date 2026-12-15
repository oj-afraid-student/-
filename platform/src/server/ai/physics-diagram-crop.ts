import 'server-only';
import sharp from 'sharp';

export interface DiagramCropResult {
  url: string;
  width: number;
  height: number;
  coverage: number;
}

/**
 * Automatically locate and crop the 2D physics schematic diagram inside a
 * photo/screenshot that mixes problem text with a 2D figure.
 *
 * Returns a high-contrast enlarged JPEG data URL of the 2D diagram so the VLM
 * can inspect arcs, tracks, springs, planks, arrows, and point labels clearly
 * instead of guessing geometry from text alone.
 * Returns null if the image is already a tight diagram or has no distinct figure.
 */
export async function extractPhysicsDiagramCrop(photo: string): Promise<DiagramCropResult | null> {
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(photo)) return null;
  const bytes = Buffer.from(photo.slice(photo.indexOf(',') + 1), 'base64');
  if (bytes.length < 200) return null;

  try {
    const base = sharp(bytes, { limitInputPixels: 24_000_000 })
      .rotate()
      .flatten({ background: '#ffffff' });
    const meta = await base.metadata();
    const origW = meta.width ?? 0;
    const origH = meta.height ?? 0;
    if (origW < 180 || origH < 180) return null;

    // Downsample to a fast analysis grid
    const {
      data,
      info: { width: w, height: h },
    } = await base
      .clone()
      .resize({ width: 520, height: 520, fit: 'inside', withoutEnlargement: true })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const isInk = (x: number, y: number) => data[y * w + x] < 205;

    // Measure horizontal row ink density & transition count.
    // Printed text lines are thin (<= 24px on a 520px grid) with many short
    // ink-white transitions; physics diagrams form taller contiguous bands
    // (>= 48px) with longer continuous strokes (tracks, ground lines, arcs).
    const rowInk = new Uint16Array(h);
    const rowMinX = new Int16Array(h).fill(w);
    const rowMaxX = new Int16Array(h).fill(-1);

    for (let y = 0; y < h; y++) {
      let count = 0;
      for (let x = 0; x < w; x++) {
        if (isInk(x, y)) {
          count++;
          if (x < rowMinX[y]) rowMinX[y] = x;
          if (x > rowMaxX[y]) rowMaxX[y] = x;
        }
      }
      rowInk[y] = count;
    }

    // Group rows into vertical bands allowing small internal gaps (<= 8px)
    const bands: Array<{
      top: number;
      bottom: number;
      minX: number;
      maxX: number;
      inkSum: number;
    }> = [];
    let y = 0;
    while (y < h) {
      if (rowInk[y] < 3) {
        y++;
        continue;
      }
      const top = y;
      let bottom = y;
      let minX = rowMinX[y];
      let maxX = rowMaxX[y];
      let inkSum = rowInk[y];
      let gap = 0;
      y++;
      while (y < h) {
        if (rowInk[y] >= 3) {
          bottom = y;
          if (rowMinX[y] < minX) minX = rowMinX[y];
          if (rowMaxX[y] > maxX) maxX = rowMaxX[y];
          inkSum += rowInk[y];
          gap = 0;
        } else {
          gap++;
          if (gap > 8) break;
        }
        y++;
      }
      bands.push({ top, bottom, minX, maxX, inkSum });
    }

    // Score bands: favor tall contiguous figure bands (height >= 15% of image)
    // that are not just a single full-width text paragraph.
    let best: (typeof bands)[number] | null = null;
    let bestScore = 0;
    for (const band of bands) {
      const bh = band.bottom - band.top + 1;
      const bw = band.maxX - band.minX + 1;
      if (bh < Math.max(46, h * 0.15) || bw < Math.max(55, w * 0.14)) continue;
      // Compute vertical continuity inside band: diagrams have long vertical/curved strokes,
      // whereas text paragraphs have alternating blank inter-line gaps.
      let continuousRows = 0;
      for (let ry = band.top; ry <= band.bottom; ry++) {
        if (rowInk[ry] >= 3) continuousRows++;
      }
      const fillRatio = continuousRows / bh;
      // Slightly prefer narrower-than-full-page centered/side figures over full-width text blocks
      const aspectBonus = bw < w * 0.88 ? 1.25 : 0.9;
      const score = bh * Math.sqrt(bw) * fillRatio * aspectBonus;
      if (score > bestScore) {
        bestScore = score;
        best = band;
      }
    }

    if (!best) return null;
    const bh = best.bottom - best.top + 1;
    const bw = best.maxX - best.minX + 1;
    const coverage = (bw * bh) / (w * h);
    // If the detected region already covers > 78% of the photo, cropping adds no zoom benefit
    if (coverage > 0.78) return null;

    // Map back to original image coordinates with generous padding for point labels
    const scaleX = origW / w;
    const scaleY = origH / h;
    const padX = Math.round(bw * scaleX * 0.08 + 14);
    const padY = Math.round(bh * scaleY * 0.1 + 14);
    const left = Math.max(0, Math.floor(best.minX * scaleX) - padX);
    const top = Math.max(0, Math.floor(best.top * scaleY) - padY);
    const right = Math.min(origW, Math.ceil((best.maxX + 1) * scaleX) + padX);
    const bottom = Math.min(origH, Math.ceil((best.bottom + 1) * scaleY) + padY);
    const cropW = right - left;
    const cropH = bottom - top;
    if (cropW < 80 || cropH < 80) return null;

    // Enlarge small diagrams so VLM reads point labels (E, F, G, O, R, a, b, c) crisply
    const targetW = Math.min(1100, Math.max(cropW, 720));
    const cropped = await base
      .clone()
      .extract({ left, top, width: cropW, height: cropH })
      .resize({ width: targetW, fit: 'inside' })
      .sharpen({ sigma: 0.9 })
      .jpeg({ quality: 88 })
      .toBuffer();

    return {
      url: 'data:image/jpeg;base64,' + cropped.toString('base64'),
      width: cropW,
      height: cropH,
      coverage: Number(coverage.toFixed(3)),
    };
  } catch {
    return null;
  }
}
