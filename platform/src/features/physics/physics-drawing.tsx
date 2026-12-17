'use client';
import { useRef, useState, useEffect } from 'react';
import type { StudyProblem } from '@/shared/study-contract';
import type { Drawing } from '@/shared/physics-drawing';
import { request, errorMessage } from '@/shared/api/client';
import { SymbolGuide, StageSymbols } from './diagram-symbols';
export function PhysicsDrawing({
  problem,
  photo,
  apply,
}: {
  problem: StudyProblem;
  photo?: string;
  apply: (s: string) => void;
}) {
  const [drawing, setDrawing] = useState<Drawing>();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [show, setShow] = useState(true);
  const svg = useRef<SVGSVGElement>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function generate() {
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await request<Drawing>('/api/v1', '/ai/physics-drawing', {
        method: 'POST',
        body: { problem, photo },
        timeoutMs: 135000,
        signal: controller.signal,
      });
      setDrawing(result);
      setStep(0);
    } catch (e) {
      if (!controller.signal.aborted) setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const stage = drawing?.stages[step];
  const names = Array.from(new Set(drawing?.stages.flatMap((s) => s.objects.map((o) => o.name))));
  async function save() {
    if (!svg.current) return;
    const image = new window.Image();
    const copy = svg.current.cloneNode(true) as SVGSVGElement;
    copy.setAttribute('width', '1400');
    copy.setAttribute('height', '700');
    copy.removeAttribute('style');
    image.src =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(new XMLSerializer().serializeToString(copy));
    try {
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1400;
      canvas.height = 700;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error();
      ctx.drawImage(image, 0, 0);
      apply(canvas.toDataURL('image/jpeg', 0.92));
    } catch {
      setError('无法保存示意图，请重新绘制。');
    }
  }
  return (
    <section className="panel">
      <h3>AI 物理示意图</h3>
      <p>同一物体在各阶段保持同色。名称旁的箭头表示运动方向，长度不代表速率。</p>
      <SymbolGuide />
      <button type="button" className="btn primary" disabled={busy} onClick={generate}>
        {busy ? '正在绘制…' : drawing ? '重新绘制' : 'AI 绘制过程图'}
      </button>
      {error && <p role="alert">{error}</p>}
      {stage && drawing && (
        <>
          <div className="row" style={{ flexWrap: 'wrap', marginBlock: 12 }}>
            {drawing.stages.map((s, i) => (
              <button
                type="button"
                className={i === step ? 'btn primary' : 'btn'}
                key={i}
                aria-pressed={i === step}
                onClick={() => setStep(i)}
              >
                {i + 1} · {s.title}
              </button>
            ))}
          </div>
          <svg
            ref={svg}
            viewBox="0 0 700 350"
            style={{ width: '100%' }}
            role="img"
            aria-label={stage.title}
          >
            <rect width={700} height={350} fill="#f4f8fb" />
            <StageSymbols stage={stage} names={names} show={show} />
          </svg>
          <p>{stage.note}</p>
          <label>
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />{' '}
            显示运动方向
          </label>
          <p>示意图不按比例绘制，请对照原题核对。默认保留原图。</p>
          <button type="button" className="btn" onClick={save}>
            使用当前阶段作为复核配图
          </button>
        </>
      )}
    </section>
  );
}
