'use client';

import {
  usesVerticalTelemetry,
  type PhysicsSceneSpec,
  type SimulationFrame,
  type SimulationEventLog,
} from './scene-spec';

const W = 320;
const H = 132;
const PAD = { left: 36, right: 12, top: 14, bottom: 22 };

function mapX(t: number, maxT: number): number {
  const innerW = W - PAD.left - PAD.right;
  return PAD.left + (maxT > 0 ? (t / maxT) * innerW : 0);
}

function mapY(val: number, minV: number, maxV: number): number {
  const innerH = H - PAD.top - PAD.bottom;
  const span = Math.max(1e-3, maxV - minV);
  return PAD.top + innerH - ((val - minV) / span) * innerH;
}

export function PhysicsCharts({
  spec,
  frames,
  events,
  currentTime,
  onSeek,
}: {
  spec: PhysicsSceneSpec;
  frames: SimulationFrame[];
  events: SimulationEventLog[];
  currentTime: number;
  onSeek: (t: number) => void;
}) {
  if (frames.length < 2) return null;

  const vertical = usesVerticalTelemetry(spec);
  const momentum = (f: SimulationFrame) => (vertical ? f.totalMomentumY : f.totalMomentumX);
  const maxT = frames[frames.length - 1].t || spec.duration;
  const stride = Math.max(1, Math.floor(frames.length / 120));
  const boundaries = new Set(events.flatMap((e) => [e.t, e.beforeT, e.afterT]));
  const sampled = frames.filter(
    (f, idx) => boundaries.has(f.t) || idx % stride === 0 || idx === frames.length - 1,
  );
  const contact = spec.mechanism?.kind === 'vertical_impact' ? events[0] : null;
  const from = mapX(contact?.beforeT ?? 0, maxT),
    to = mapX(contact?.afterT ?? 0, maxT);
  const unknownContact =
    to - from > 1 ? (
      <g>
        <rect
          x={from}
          y={PAD.top}
          width={to - from}
          height={H - PAD.top - PAD.bottom}
          fill="#e3eded"
        />
        <title>接触期间只给出总冲量，瞬时运动未测定。</title>
        {to - from > 25 && (
          <text x={(from + to) / 2} y={PAD.top + 12} textAnchor="middle" fontSize="9">
            接触
          </text>
        )}
      </g>
    ) : null;

  const dynamicBodies = spec.bodies.filter(
    (b) =>
      !(b.kind === 'arc_track' && !b.movable) &&
      (b.kind !== 'incline' || spec.mechanism?.kind === 'free_wedge') &&
      b.kind !== 'conveyor' &&
      !('fixed' in b && b.fixed),
  );

  // Velocity range
  let vMin = -1;
  let vMax = 1;
  for (const f of sampled) {
    for (const b of dynamicBodies) {
      const s = f.bodies[b.id];
      if (!s) continue;
      const val = vertical ? s.vel[1] : s.vel[0];
      if (val < vMin) vMin = val;
      if (val > vMax) vMax = val;
    }
  }
  const vPad = Math.max(0.5, (vMax - vMin) * 0.12);
  vMin -= vPad;
  vMax += vPad;

  // Momentum & Kinetic Energy range
  const pMin = Math.min(0, ...sampled.map((f) => momentum(f)));
  const pMax = Math.max(1, ...sampled.map((f) => momentum(f)));
  const keMax = Math.max(1, ...sampled.map((f) => f.totalKe));
  const mMin = Math.min(pMin, 0);
  const mMax = Math.max(pMax, keMax) * 1.12;

  const force = spec.mechanism?.kind === 'force_graph' ? spec.mechanism.knots : null;
  const fMin = force ? Math.min(0, ...force.map((k) => k[1])) : 0;
  const fMax = force ? Math.max(0, ...force.map((k) => k[1])) : 1;
  const cursorX = mapX(currentTime, maxT);

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const frac = Math.max(0, Math.min(1, (relX - PAD.left) / (W - PAD.left - PAD.right)));
    onSeek(frac * maxT);
  }

  return (
    <div className="physics-charts">
      {force && (
        <div className="physics-chart-card">
          <strong>题图中的合力 F（N）与时间 t（s）</strong>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="physics-chart-svg"
            onClick={handleClick}
            aria-label="题目给定的力与时间图像"
          >
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={mapY(0, fMin, fMax)}
              y2={mapY(0, fMin, fMax)}
              stroke="#94a3b8"
            />
            <polyline
              fill="none"
              stroke="#b24775"
              strokeWidth="2"
              points={force.map(([t, v]) => `${mapX(t, maxT)},${mapY(v, fMin, fMax)}`).join(' ')}
            />
            {force.map(([t, v]) => (
              <circle key={t} cx={mapX(t, maxT)} cy={mapY(v, fMin, fMax)} r="3" fill="#b24775">
                <title>
                  {t} s，{v} N
                </title>
              </circle>
            ))}
            <line
              x1={cursorX}
              x2={cursorX}
              y1={PAD.top}
              y2={H - PAD.bottom}
              stroke="#475569"
              strokeDasharray="3 3"
            />
            <text x="4" y={PAD.top + 6} fontSize="10">
              {fMax}
            </text>
            <text x="4" y={H - PAD.bottom} fontSize="10">
              {fMin}
            </text>
            <text x={W - 36} y={H - 5} fontSize="10">
              {maxT} s
            </text>
          </svg>
        </div>
      )}
      <div className="physics-chart-card">
        <div className="physics-chart-head">
          <strong>{vertical ? '竖直速度 v_y - t 曲线' : '水平速度 v_x - t 曲线'}</strong>
          <span className="physics-chart-legend">
            {dynamicBodies.map((b) => (
              <span key={b.id} className="physics-legend-item">
                <i style={{ background: b.color }} />
                {b.label}
              </span>
            ))}
          </span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="physics-chart-svg" onClick={handleClick}>
          <line
            x1={PAD.left}
            y1={mapY(0, vMin, vMax)}
            x2={W - PAD.right}
            y2={mapY(0, vMin, vMax)}
            stroke="#cbd5e1"
            strokeDasharray="3 3"
          />
          <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={H - PAD.bottom} stroke="#94a3b8" />
          <line
            x1={PAD.left}
            y1={H - PAD.bottom}
            x2={W - PAD.right}
            y2={H - PAD.bottom}
            stroke="#94a3b8"
          />
          {dynamicBodies.map((b) => {
            const pts = sampled
              .filter((f) => f.bodies[b.id])
              .map((f) => {
                const s = f.bodies[b.id];
                const v = s ? (vertical ? s.vel[1] : s.vel[0]) : 0;
                return `${mapX(f.t, maxT).toFixed(1)},${mapY(v, vMin, vMax).toFixed(1)}`;
              })
              .join(' ');
            return (
              <polyline key={b.id} fill="none" stroke={b.color} strokeWidth="2" points={pts} />
            );
          })}
          {unknownContact}
          <line
            x1={cursorX}
            y1={PAD.top}
            x2={cursorX}
            y2={H - PAD.bottom}
            stroke="#0f172a"
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />
          <text x={4} y={PAD.top + 8} fontSize="9" fill="#64748b">
            {vMax.toFixed(1)}
          </text>
          <text x={4} y={H - PAD.bottom} fontSize="9" fill="#64748b">
            {vMin.toFixed(1)}
          </text>
          <text x={W - 36} y={H - 5} fontSize="9" fill="#64748b">
            {maxT.toFixed(1)}s
          </text>
        </svg>
      </div>

      <div className="physics-chart-card">
        <div className="physics-chart-head">
          <strong>系统总动量 P{vertical ? 'ᵧ' : 'ₓ'} 与总动能 Eₖ</strong>
          <span className="physics-chart-legend">
            <span className="physics-legend-item">
              <i style={{ background: '#0ea5a4' }} />P{vertical ? 'ᵧ' : 'ₓ'}
            </span>
            <span className="physics-legend-item">
              <i style={{ background: '#f59e0b' }} />
              E_k
            </span>
          </span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="physics-chart-svg" onClick={handleClick}>
          <line
            x1={PAD.left}
            y1={mapY(0, mMin, mMax)}
            x2={W - PAD.right}
            y2={mapY(0, mMin, mMax)}
            stroke="#cbd5e1"
            strokeDasharray="3 3"
          />
          <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={H - PAD.bottom} stroke="#94a3b8" />
          <line
            x1={PAD.left}
            y1={H - PAD.bottom}
            x2={W - PAD.right}
            y2={H - PAD.bottom}
            stroke="#94a3b8"
          />
          <polyline
            fill="none"
            stroke="#0ea5a4"
            strokeWidth="2.2"
            points={sampled
              .map(
                (f) => `${mapX(f.t, maxT).toFixed(1)},${mapY(momentum(f), mMin, mMax).toFixed(1)}`,
              )
              .join(' ')}
          />
          <polyline
            fill="none"
            stroke="#f59e0b"
            strokeWidth="2"
            points={sampled
              .map((f) => `${mapX(f.t, maxT).toFixed(1)},${mapY(f.totalKe, mMin, mMax).toFixed(1)}`)
              .join(' ')}
          />
          {unknownContact}
          <line
            x1={cursorX}
            y1={PAD.top}
            x2={cursorX}
            y2={H - PAD.bottom}
            stroke="#0f172a"
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />
          <text x={4} y={PAD.top + 8} fontSize="9" fill="#64748b">
            {mMax.toFixed(1)}
          </text>
          <text x={4} y={H - PAD.bottom} fontSize="9" fill="#64748b">
            {mMin.toFixed(1)}
          </text>
          <text x={W - 36} y={H - 5} fontSize="9" fill="#64748b">
            {maxT.toFixed(1)}s
          </text>
        </svg>
      </div>
    </div>
  );
}
