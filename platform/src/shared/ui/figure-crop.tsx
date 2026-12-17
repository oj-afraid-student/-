'use client';
import { fitFigure } from '../fit-figure';
import { useEffect, useRef, useState } from 'react';

type Point = { x: number; y: number };
import { figureBoxSchema, type FigureBox } from '../study-contract';
import { FigureMarkup } from './figure-markup';
type CropProps = {
  box?: FigureBox;
  region?: boolean;
  photo: string;
  disabled?: boolean;
  onApply: (photo: string) => void;
  onRestore: () => void;
};
export function FigureCrop(props: CropProps) {
  return <FigureCropEditor key={props.photo} {...props} />;
}
function FigureCropEditor({ photo, region, box, disabled = false, onApply, onRestore }: CropProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement | null>(null);
  const start = useRef<Point | null>(null);
  const [area, setArea] = useState<{ a: Point; b: Point } | null>(null);
  const [enhance, setEnhance] = useState(false);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    const img = new window.Image();
    img.onload = () => {
      if (!active || !canvas.current) return;
      image.current = img;
      const scale = Math.min(1, 900 / img.naturalWidth);
      canvas.current.width = Math.round(img.naturalWidth * scale);
      canvas.current.height = Math.round(img.naturalHeight * scale);
      canvas.current
        .getContext('2d')
        ?.drawImage(img, 0, 0, canvas.current.width, canvas.current.height);
      const bounds = figureBoxSchema.safeParse(box).data;
      const { width, height } = canvas.current;
      const ctx = canvas.current.getContext('2d');
      if (bounds && ctx) {
        const { l, t, r, b } = fitFigure(
          ctx.getImageData(0, 0, width, height).data,
          width,
          height,
          bounds,
        );
        setArea({
          a: { x: Math.max(0, l - 3), y: Math.max(0, t - 1) },
          b: { x: Math.min(width, r + 3), y: Math.min(height, b + 3) },
        });
      } else setArea(null);
      setPreview('');
      setReady(true);
    };
    img.onerror = () => {
      if (active) setError('原图无法读取，请重新上传。');
    };
    img.src = photo;
    return () => {
      active = false;
    };
  }, [photo, box]);
  useEffect(() => {
    const el = canvas.current,
      img = image.current;
    if (!el || !img || !ready) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, el.width, el.height);
    if (area) {
      ctx.strokeStyle = '#d66b00';
      ctx.lineWidth = 3;
      ctx.strokeRect(
        Math.min(area.a.x, area.b.x),
        Math.min(area.a.y, area.b.y),
        Math.abs(area.a.x - area.b.x),
        Math.abs(area.a.y - area.b.y),
      );
    }
  }, [area, ready]);
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(
          e.currentTarget.width,
          ((e.clientX - rect.left) * e.currentTarget.width) / rect.width,
        ),
      ),
      y: Math.max(
        0,
        Math.min(
          e.currentTarget.height,
          ((e.clientY - rect.top) * e.currentTarget.height) / rect.height,
        ),
      ),
    };
  }
  function crop() {
    const img = image.current,
      el = canvas.current;
    if (!img || !el || !area) return;
    setError('');
    const sx = img.naturalWidth / el.width,
      sy = img.naturalHeight / el.height;
    const x = Math.min(area.a.x, area.b.x) * sx,
      y = Math.min(area.a.y, area.b.y) * sy;
    const w = Math.abs(area.a.x - area.b.x) * sx,
      h = Math.abs(area.a.y - area.b.y) * sy;
    if (w < 20 || h < 20) {
      setError('选区过小，请框选完整题图。');
      return;
    }
    const out = document.createElement('canvas'),
      scale = Math.min(1, 1800 / Math.max(w, h));
    out.width = Math.max(1, Math.round(w * scale));
    out.height = Math.max(1, Math.round(h * scale));
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(img, x, y, w, h, 0, 0, out.width, out.height);
    if (enhance) {
      // A mild local sharpening pass; no generated strokes, letters or numbers.
      const data = ctx.getImageData(0, 0, out.width, out.height),
        original = new Uint8ClampedArray(data.data);
      for (let row = 1; row < out.height - 1; row++)
        for (let col = 1; col < out.width - 1; col++) {
          const i = (row * out.width + col) * 4;
          for (let c = 0; c < 3; c++) {
            const sharpened =
              original[i + c] * 1.8 -
              0.2 *
                (original[i - 4 + c] +
                  original[i + 4 + c] +
                  original[i - out.width * 4 + c] +
                  original[i + out.width * 4 + c]);
            data.data[i + c] = (sharpened - 128) * 1.06 + 128;
          }
        }
      ctx.putImageData(data, 0, 0);
    }
    for (const quality of [0.9, 0.75, 0.55]) {
      const url = out.toDataURL('image/jpeg', quality);
      if (url.length <= 950000) {
        setPreview(url);
        return;
      }
    }
    setError('题图过大，请缩小选区。');
  }
  return (
    <section className="panel">
      <h3>{region ? '选择识别范围' : '截取原题配图'}</h3>
      {region ? (
        <p>拖动框选完整题干、所有分问和配图。应用后清除旧识别结果。</p>
      ) : (
        <>
          {box && <p>橙框为 AI 建议的配图范围，可拖动重新框选。</p>}
          <p>在原照片上拖动框选题图，保留完整箭头、字母、数值和单位，无需重新画图。</p>
        </>
      )}
      <canvas
        ref={canvas}
        aria-label="拖动框选原题配图"
        style={{
          width: '100%',
          height: 'auto',
          touchAction: 'none',
          cursor: disabled ? 'default' : 'crosshair',
        }}
        onPointerDown={(e) => {
          if (disabled || !ready) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = point(e);
          setArea({ a: start.current, b: start.current });
          setPreview('');
        }}
        onPointerMove={(e) => {
          if (!start.current) return;
          setArea({ a: start.current, b: point(e) });
        }}
        onPointerUp={(e) => {
          if (start.current) setArea({ a: start.current, b: point(e) });
          start.current = null;
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
      />
      <label>
        <input
          type="checkbox"
          checked={enhance}
          disabled={disabled}
          onChange={(e) => {
            setEnhance(e.target.checked);
            setPreview('');
          }}
        />{' '}
        轻度清晰度增强（锐化与对比度）
      </label>
      <p className="field-hint">
        增强不能恢复原图中无法辨认的标注。请对照原照片核对；关键数字不清时应重新拍摄。
      </p>
      <div className="row">
        <button type="button" className="btn" disabled={disabled || !area} onClick={crop}>
          预览截取结果
        </button>
        <button
          type="button"
          className="btn"
          disabled={disabled}
          onClick={() => {
            setPreview('');
            setArea(null);
            onRestore();
          }}
        >
          恢复原照片
        </button>
      </div>
      {preview && !region && (
        <FigureMarkup key={preview} src={preview} disabled={disabled} apply={onApply} />
      )}
      {preview && region && (
        <>
          <p>请核对题图完整、标注清晰后应用：</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="截取后的原题图预览"
            style={{ maxWidth: '100%', height: 'auto' }}
          />
          <button
            type="button"
            className="btn primary"
            disabled={disabled}
            onClick={() => onApply(preview)}
          >
            使用选区识别
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
