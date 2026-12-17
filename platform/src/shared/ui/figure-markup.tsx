'use client';
import { useEffect, useRef, useState } from 'react';
type Point = { x: number; y: number };
type Mark = { from: Point; to: Point; tool: string; label: string };
export function FigureMarkup({
  src,
  disabled,
  apply,
}: {
  src: string;
  disabled: boolean;
  apply: (image: string) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement>();
  const [tool, setTool] = useState('箭头');
  const [label, setLabel] = useState('');
  const [marks, setMarks] = useState<Mark[]>([]);
  const [draft, setDraft] = useState<Mark | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const img = new Image();
    img.onload = () => setImage(img);
    img.src = src;
    return () => {
      img.onload = null;
    };
  }, [src]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !image) return;
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(image, 0, 0);
    const u = Math.max(0.6, canvas.width / 500);
    ctx.strokeStyle = ctx.fillStyle = '#b52716';
    ctx.lineWidth = 2 * u;
    ctx.lineCap = 'round';
    for (const { from: a, to: b, tool: t, label: txt } of draft ? [...marks, draft] : marks) {
      if (t === '文字') {
        ctx.font = 'bold ' + 16 * u + 'px sans-serif';
        ctx.fillText(txt, a.x, a.y);
        continue;
      }
      ctx.setLineDash(t === '虚线' ? [6 * u, 4 * u] : []);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (t === '箭头') {
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        for (const d of [-0.48, 0.48]) {
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(b.x - 10 * u * Math.cos(angle + d), b.y - 10 * u * Math.sin(angle + d));
        }
      }
      ctx.stroke();
    }
  }, [image, marks, draft]);
  function at(e: React.PointerEvent<HTMLCanvasElement>) {
    const el = e.currentTarget,
      r = el.getBoundingClientRect();
    return {
      x: Math.min(el.width, Math.max(0, ((e.clientX - r.left) * el.width) / r.width)),
      y: Math.min(el.height, Math.max(0, ((e.clientY - r.top) * el.height) / r.height)),
    };
  }
  function save() {
    if (!ref.current) return;
    if (!marks.length) return apply(src);
    for (const q of [0.92, 0.8, 0.65, 0.5]) {
      const data = ref.current.toDataURL('image/jpeg', q);
      if (data.length <= 950000) return apply(data);
    }
    setError('标注图过大，请缩小配图范围。');
  }
  return (
    <fieldset disabled={disabled || !image}>
      <legend>核对配图 · 可选补画</legend>
      <p>拖动添加辅助线或方向箭头，选择文字后点击放置。红色标注将随配图保存，原照片不变。</p>
      <div className="row">
        {['箭头', '实线', '虚线', '文字'].map((t) => (
          <button
            type="button"
            key={t}
            className={tool === t ? 'btn primary' : 'btn'}
            aria-pressed={tool === t}
            onClick={() => setTool(t)}
          >
            {t}
          </button>
        ))}
        {tool === '文字' && (
          <input
            aria-label="标注内容"
            placeholder="如 F、v₀"
            maxLength={20}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        )}
      </div>
      <canvas
        ref={ref}
        aria-label="配图标注画布"
        style={{ width: '100%', height: 'auto', touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(e) => {
          if (disabled || !image || !e.isPrimary) return;
          setError('');
          if (tool === '文字' && !label.trim()) {
            setError('请先填写标注内容');
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          setDraft({ from: at(e), to: at(e), tool, label });
        }}
        onPointerMove={(e) => {
          if (e.isPrimary && draft) setDraft({ ...draft, to: at(e) });
        }}
        onPointerCancel={() => setDraft(null)}
        onPointerUp={(e) => {
          if (!draft || !e.isPrimary) return;
          const to = at(e);
          if (
            !disabled &&
            (tool === '文字' || Math.hypot(draft.from.x - to.x, draft.from.y - to.y) > 3)
          )
            setMarks([...marks, { ...draft, to }]);
          setDraft(null);
        }}
      />
      <div className="row">
        <button
          type="button"
          className="btn"
          disabled={!marks.length}
          onClick={() => setMarks(marks.slice(0, -1))}
        >
          撤销标注
        </button>
        <button type="button" className="btn" disabled={!marks.length} onClick={() => setMarks([])}>
          清空标注
        </button>
        <button type="button" className="btn primary" disabled={!!draft} onClick={save}>
          确认使用这张题图
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
