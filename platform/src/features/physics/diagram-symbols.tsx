import { bodies, links, type Body, type Link, type Drawing } from '@/shared/physics-drawing';

const colors = [
  '#1264ad',
  '#ba4c18',
  '#00786b',
  '#8443ad',
  '#a32f57',
  '#47589b',
  '#875519',
  '#266771',
];
const angles = {
  right: 0,
  left: 180,
  up: -90,
  down: 90,
  upRight: -45,
  upLeft: -135,
  downLeft: 135,
  downRight: 45,
  none: 0,
};
const vehicle = (shape: Body) => shape === 'cart' || shape === 'truck';

function Wheel({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 48)`}>
      <circle r="15" fill="#233952" />
      <circle r="8" fill="#f4f8fb" />
      <circle r="4" fill="currentColor" />
    </g>
  );
}

export function BodySymbol({ shape }: { shape: Body }) {
  switch (shape) {
    case 'ball':
      return (
        <>
          <circle r="23" fill="currentColor" stroke="#173850" strokeWidth="2" />
          <path
            d="M-14 -6 Q-11 -14 -4 -15"
            stroke="white"
            opacity=".8"
            strokeWidth="5"
            strokeLinecap="round"
            fill="none"
          />
        </>
      );
    case 'point':
      return <circle r="7" fill="currentColor" />;
    case 'block':
      return (
        <>
          <rect x="-24" y="-24" width="48" height="48" rx="4" stroke="currentColor" fill="white" />
          <rect
            x="-24"
            y="-24"
            width="48"
            height="48"
            rx="4"
            fill="currentColor"
            fillOpacity=".18"
            stroke="currentColor"
            strokeWidth="3"
          />
          <path d="M-16 16H16" stroke="currentColor" strokeWidth="3" />
        </>
      );
    case 'pulley':
      return (
        <g stroke="currentColor" strokeWidth="3" fill="white">
          <circle r="23" />
          <circle r="18" />
          <path d="M-18 0H18M0 -18V18" />
          <circle r="5" />
        </g>
      );
    case 'truck':
    case 'cart':
      return (
        <>
          {shape === 'truck' && (
            <>
              <path d="M210 37V-30H254L280 6V37Z" fill="currentColor" />
              <path d="M223 -21H249L266 3H223Z" fill="#e2f5fc" />
              <Wheel x={247} />
            </>
          )}
          <Wheel x={-145} />
          <Wheel x={145} />
          <path
            d="M-210 -32V35H210V-32"
            stroke="currentColor"
            strokeWidth="7"
            fill="none"
            strokeLinejoin="round"
          />
        </>
      );
  }
}

export function LinkSymbol({ kind, length: w }: { kind: Link; length: number }) {
  if (w <= 0) return null;
  const n = Math.max(3, Math.min(14, Math.round(w / 16)));
  switch (kind) {
    case 'board':
    case 'stopBoard':
    case 'flatCart':
    case 'stopCart': {
      const car = kind === 'flatCart' || kind === 'stopCart';
      const stop = kind === 'stopBoard' || kind === 'stopCart';
      return (
        <g color="#27576b">
          {car &&
            [0.2, 0.8].map((k) => (
              <g key={k} transform={`translate(${w * k} 30)`}>
                <circle r="12" fill="#203548" />
                <circle r="6" fill="#fff" />
              </g>
            ))}
          <path
            d={stop ? `M0 0H${w - 14}V-65H${w}V21H0Z` : `M0 0H${w}V21H0Z`}
            fill="#c3e2ea"
            stroke="currentColor"
            strokeLinejoin="round"
            strokeWidth="2.5"
          />
        </g>
      );
    }
    case 'belt':
      return (
        <g stroke="#335267" strokeWidth="3" fill="#e4eef5">
          <rect y="0" x="0" width={w} height="40" rx="20" />
          <path d={`M0 0H${w}`} />
          {[20, w - 20].map((x) => (
            <g key={x}>
              <circle cx={x} cy="20" r="16" fill="#fff" />
              <circle cx={x} cy="20" r="3" />
            </g>
          ))}
        </g>
      );
    case 'arc':
      return (
        <path
          d={`M0 0A${w / 2} ${w / 2} 0 0 0 ${w} 0`}
          fill="none"
          stroke="#415a72"
          strokeWidth="6"
        />
      );
    case 'spring': {
      const lead = Math.min(w * 0.14, 18),
        amp = Math.min(11, w * 0.21);
      const points = Array.from({ length: n * 2 }, (_, i) =>
        [lead + ((i + 0.5) * (w - 2 * lead)) / (2 * n), i % 2 ? amp : -amp].join(','),
      );
      return (
        <polyline
          points={`0,0 ${lead},0 ${points.join(' ')} ${w - lead},0 ${w},0`}
          stroke="#087b71"
          strokeWidth={Math.min(3.5, w / 14)}
          strokeLinejoin="round"
          fill="none"
        />
      );
    }
    case 'track':
    case 'wall':
      return (
        <g stroke="#52657a">
          <path d={`M0 0H${w}`} strokeWidth="4" />
          {Array.from({ length: Math.floor(w / 14) }, (_, i) => (
            <path key={i} d={`M${i * 14 + 10} 2l-7 8`} strokeWidth="2" opacity=".65" />
          ))}
        </g>
      );
    case 'rope':
      return <path d={`M0 0H${w}`} stroke="#956023" strokeWidth="3" />;
    case 'rod':
      return <path d={`M0 0H${w}`} stroke="#415a72" strokeWidth="8" strokeLinecap="round" />;
    case 'line':
      return <path d={`M0 0H${w}`} stroke="#74869a" strokeWidth="2.5" strokeDasharray="8 5" />;
  }
}

export function SymbolGuide() {
  return (
    <details style={{ marginBlock: 14 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>查看标准图元</summary>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(88px,1fr))',
          gap: 8,
          marginTop: 10,
        }}
      >
        {Object.entries({ ...bodies, ...links }).map(([key, label]) => (
          <div
            key={key}
            style={{
              background: '#f4f8fb',
              textAlign: 'center',
              borderRadius: 8,
              padding: 6,
              fontSize: 14,
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="-54 -28 108 56"
              style={{ display: 'block', width: '100%', height: 48, color: colors[0] }}
            >
              {key === 'arc' ? (
                <g transform="translate(-10 24) rotate(-90)">
                  <LinkSymbol kind="arc" length={48} />
                </g>
              ) : key === 'belt' ||
                key === 'flatCart' ||
                key === 'stopCart' ||
                key === 'stopBoard' ? (
                <g transform={`translate(-40 ${key.startsWith('stop') ? 6 : -10}) scale(.47)`}>
                  <LinkSymbol kind={key} length={170} />
                </g>
              ) : key in bodies ? (
                <g transform={vehicle(key as Body) ? 'translate(0 -3) scale(.19)' : 'scale(.86)'}>
                  <BodySymbol shape={key as Body} />
                </g>
              ) : (
                <g transform={key === 'wall' ? 'translate(0 -24) rotate(90)' : 'translate(-43 0)'}>
                  <LinkSymbol kind={key as Link} length={key === 'wall' ? 48 : 86} />
                </g>
              )}
            </svg>
            {label}
          </div>
        ))}
      </div>
    </details>
  );
}

type Stage = Drawing['stages'][number];
export function StageSymbols({
  stage,
  names,
  show,
}: {
  stage: Stage;
  names: string[];
  show: boolean;
}) {
  const pend = stage.pendulum;
  const items = stage.objects
    .map((o) => {
      const car = vehicle(o.shape);
      const x = Math.max(
        car ? 216 : 32,
        Math.min(o.shape === 'truck' ? 413 : car ? 484 : 668, o.x * 7),
      );
      const y = Math.max(car ? 42 : 30, Math.min(car ? 281 : 320, o.y * 3.5));
      return { ...o, car, x, y, color: colors[names.indexOf(o.name) % colors.length] };
    })
    .sort((a, b) => Number(b.car) - Number(a.car));
  // Place arrow and label together, outside the physical links between bodies.
  const occupied = items
    .filter((o) => !o.car)
    .map((o) => ({
      x: o.x,
      y: o.y,
      w: o.shape === 'point' ? 10 : 27,
      h: o.shape === 'point' ? 10 : 27,
    }));
  for (const m of stage.marks ?? [])
    occupied.push({ x: m.x * 7, y: m.y * 3.5 - 6, w: m.text.length * 10, h: 12 });
  const labels = items.map((o) => {
    const arrow = show && o.direction !== 'none';
    const width = Math.min(130, Math.max(20, o.name.length * 21));
    const w = width / 2 + (arrow ? 23 : 4);
    let x = Math.min(694 - w, Math.max(w + 6, o.x));
    if (pend && o.shape === 'ball') return { o, x: o.x - w - 33, y: o.y, arrow, width };
    for (const wall of stage.lines) {
      if (
        wall.kind !== 'wall' ||
        wall.x !== wall.x2 ||
        o.y < Math.min(wall.y, wall.y2) * 3.5 ||
        o.y > Math.max(wall.y, wall.y2) * 3.5
      )
        continue;
      const edge = wall.x * 7;
      if (Math.abs(edge - x) < w + 5)
        x = Math.max(w + 6, Math.min(694 - w, edge + (x < edge ? -1 : 1) * (w + 5)));
    }
    const offsets = o.tilt
      ? [-65, -95, 68]
      : o.car
        ? [86, -75, -114, 49]
        : [-49, -90, 50, 91, -131, 132, -172, 173];
    const free = (y: number) =>
      y >= 21 &&
      y <= 329 &&
      !occupied.some((b) => Math.abs(x - b.x) < w + b.w && Math.abs(y - b.y) < 20 + b.h);
    let y = offsets
      .slice(0, 2)
      .map((d) => o.y + d)
      .find(free);
    if (y === undefined && !o.car) {
      const centered = x;
      for (const candidate of [o.x - w - 36, o.x + w + 36]) {
        if (candidate - w < 6 || candidate + w > 694) continue;
        x = candidate;
        if (free(o.y)) {
          y = o.y;
          break;
        }
      }
      if (y === undefined) x = centered;
    }
    y ??= offsets.map((d) => o.y + d).find(free) ?? Math.max(21, o.y - 50);
    occupied.push({ x, y, w, h: 20 });
    return { o, x, y, arrow, width };
  });
  return (
    <>
      {pend && <SwingGuide pend={pend} />}
      {stage.lines.map((l, i) => {
        const dx = (l.x2 - l.x) * 7,
          dy = (l.y2 - l.y) * 3.5;
        return (
          <g
            key={i}
            transform={`translate(${l.x * 7} ${l.y * 3.5}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`}
          >
            {l.kind ? (
              <>
                <LinkSymbol kind={l.kind} length={Math.hypot(dx, dy)} />
                {show && (l.kind === 'flatCart' || l.kind === 'board') && l.motion && (
                  <path
                    transform={`translate(${Math.hypot(dx, dy) / 2 + Math.min(46, Math.hypot(dx, dy) / 4)} 10) scale(${l.motion === 'left' ? -1 : 1} 1)`}
                    d="M-21 0H21M12 -7L21 0L12 7"
                    fill="none"
                    stroke="#27576b"
                    strokeWidth="4"
                  />
                )}
                {pend?.release && l.kind === 'flatCart' && (
                  <path
                    transform={`translate(${dx + 39} 0)`}
                    d="M0 0V42M-6 0H6M-6 42H6"
                    fill="none"
                    stroke="#52657a"
                    strokeWidth="2"
                  />
                )}
                {show && l.kind === 'belt' && l.motion && Math.hypot(dx, dy) > 115 && (
                  <path
                    transform={`translate(${Math.hypot(dx, dy) / 2} 20) scale(${l.motion === 'right' ? 1 : -1} 1)`}
                    d="M-30 0h60m-10 -7l10 7 -10 7"
                    fill="none"
                    stroke="#176b6a"
                    strokeWidth="3"
                  />
                )}
              </>
            ) : (
              <path d={`M0 0H${Math.hypot(dx, dy)}`} stroke="#64748b" strokeWidth="4" />
            )}
          </g>
        );
      })}
      {stage.marks?.map((m, i) => (
        <text
          key={i}
          x={m.x * 7}
          y={m.y * 3.5}
          fill="#19384d"
          fontSize={m.text.length > 1 ? 16 : 18}
          fontWeight="bold"
          textAnchor="middle"
        >
          {m.text}
        </text>
      ))}
      {items.map((o, i) => (
        <g key={i} transform={`translate(${o.x} ${o.y}) rotate(${o.tilt ?? 0})`} color={o.color}>
          <BodySymbol shape={o.shape} />
        </g>
      ))}
      {labels.map(({ o, x, y, arrow, width }, i) => (
        <g key={i} transform={`translate(${x} ${y})`} fill={o.color}>
          <text
            x={arrow ? -20 : 0}
            textAnchor="middle"
            y="7"
            fontSize="20"
            fontWeight="bold"
            stroke="white"
            strokeWidth="4"
            paintOrder="stroke"
            textLength={o.name.length > 6 ? width : undefined}
            lengthAdjust="spacingAndGlyphs"
          >
            {o.name}
          </text>
          {arrow && (
            <path
              transform={`translate(${width / 2} 0) rotate(${angles[o.direction] + (o.tilt ?? 0)})`}
              d="M-14 0H14M6 -7L14 0L6 7"
              fill="none"
              stroke={o.color}
              strokeWidth="4"
              strokeLinecap="round"
            />
          )}
        </g>
      ))}
    </>
  );
}

function SwingGuide({ pend }: { pend: NonNullable<Stage['pendulum']> }) {
  const a = (pend.degrees * Math.PI) / 180,
    r = pend.radius * 3.5;
  const point = (radius: number) => `${-radius * Math.sin(a)} ${radius * Math.cos(a)}`;
  return (
    <g transform={`translate(${pend.x * 7} ${pend.y * 3.5})`}>
      <path
        d="M-28 -8H28M-25 -8l9 -10M-10 -8l9 -10M5 -8l9 -10M20 -8l9 -10"
        stroke="#25445c"
        strokeWidth="3"
      />
      <circle r="7" fill="#25445c" />
      {pend.release && (
        <>
          <path
            d={`M0 0V${r}A${r} ${r} 0 0 1 ${point(r)}`}
            stroke="#72859a"
            strokeWidth="2.5"
            strokeDasharray="7 6"
            fill="none"
          />
          <path d={`M0 53A53 53 0 0 1 ${point(53)}`} fill="none" stroke="#087b71" strokeWidth="3" />
          <text
            x={-90 * Math.sin(a / 2)}
            y={90 * Math.cos(a / 2) + 6}
            textAnchor="middle"
            fontSize="20"
            fontWeight="bold"
            fill="#087b71"
            stroke="white"
            paintOrder="stroke"
            strokeWidth="3"
          >
            {pend.degrees}°
          </text>
        </>
      )}
    </g>
  );
}
