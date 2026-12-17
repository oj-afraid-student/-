'use client';
import { useEffect, useState } from 'react';
import type { Truck } from './truck';
export function TruckView({ model: m }: { model: Truck }) {
  const [time, setTime] = useState(0),
    [play, setPlay] = useState(true),
    [speed, setSpeed] = useState(1);
  const finished = time >= m.end;
  useEffect(() => {
    if (!play || finished) return;
    const id = setInterval(() => setTime((t) => Math.min(m.end, t + 0.04 * speed)), 40);
    return () => clearInterval(id);
  }, [m, play, speed, finished]);
  const f = m.at(time),
    x = 94 + (470 * f.x) / m.length,
    w = (470 * m.thickness) / m.length;
  function seek(t: number) {
    setPlay(false);
    setTime(t);
  }
  return (
    <main
      style={{
        gridColumn: '2 / -1',
        background: '#f7fafc',
        color: '#173546',
        borderRadius: 16,
        padding: 20,
        minWidth: 0,
        alignSelf: 'start',
      }}
      className="truck-view"
    >
      <h2>货车与冰块 · 车厢参考系</h2>
      <p>沿坡向上为正，车头朝右。按题设的临界制动情况演示，碰撞时间忽略。</p>
      <svg
        viewBox="0 0 760 295"
        role="img"
        aria-label="冰块沿车厢滑动并在尾板反弹"
        style={{ width: '100%', background: '#102638', borderRadius: 14 }}
      >
        <text x="26" y="39" fill="#91eed9" fontSize="19">
          {time.toFixed(2)} s　{f.stage}
        </text>
        <g transform="rotate(-4 365 178)">
          <path d="M28 242H724" stroke="#7895a7" strokeWidth="4" />
          <path d="M90 112V190H568V112" fill="none" stroke="#acc6dc" strokeWidth="8" />
          <path d="M577 102H640L682 157V195H577Z" fill="#568dd6" />
          <path d="M592 113H631L661 153H592Z" fill="#cbebff" />
          {[162, 495, 628].map((i) => (
            <circle
              key={i}
              cx={i}
              cy={217}
              r={21}
              fill="#36566c"
              stroke="#c0d9ee"
              strokeWidth="6"
            />
          ))}
          <rect x={x} y="139" width={w} height="47" rx="3" fill="#62e6da" />
          <text x={x + w / 2} y="129" fill="white" textAnchor="middle">
            冰块
          </text>
          {Math.abs(f.v) > 0.001 && (
            <g transform={'translate(' + (x + w / 2) + ' 98) scale(' + Math.sign(f.v) + ' 1)'}>
              <path d="M0 0H50M40 -7L50 0L40 7" stroke="#ffce76" fill="none" strokeWidth="4" />
            </g>
          )}
          <text x="26" y="180" fill="#fff">
            尾板
          </text>
          <text x="280" y="272" fill="#fff">
            车厢长 {m.length} m
          </text>
        </g>
      </svg>
      <p>
        距尾板 {f.x.toFixed(2)} m　相对速度 {f.v.toFixed(2)} m/s　货车已行驶{' '}
        {(m.speed * time - (m.limit * Math.max(0, time - m.brake) ** 2) / 2).toFixed(2)} m
      </p>
      <input
        style={{ width: '100%' }}
        aria-label="实验时间轴"
        type="range"
        min={0}
        max={m.end}
        step="any"
        value={time}
        onChange={(e) => seek(+e.target.value)}
      />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button
          className="btn primary"
          onClick={() => {
            if (time >= m.end) {
              setTime(0);
              setPlay(true);
            } else setPlay(!play);
          }}
        >
          {time >= m.end ? '重播' : play ? '暂停' : '播放'}
        </button>
        {['滑脱', '尾板碰撞', '开始刹车', '回到前端'].map((l, i) => (
          <button className="btn" key={l} onClick={() => seek([0, m.hit, m.brake, m.end][i])}>
            {l}
          </button>
        ))}
        <select aria-label="播放倍速" value={speed} onChange={(e) => setSpeed(+e.target.value)}>
          {[0.25, 0.5, 1, 2].map((k) => (
            <option key={k} value={k}>
              {k}×
            </option>
          ))}
        </select>
      </div>
      <details>
        <summary>查看临界条件与计算结果</summary>碰撞发生在 {m.hit.toFixed(2)}{' '}
        s，开始制动时货车已行驶 {(m.speed * m.brake).toFixed(2)}{' '}
        m。令冰块到达前端时相对速度恰为零，得到最大制动加速度 {m.limit.toFixed(4)} m/s²。
      </details>
    </main>
  );
}
