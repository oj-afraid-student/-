export function truckModel(raw: string) {
  const text = raw
    .normalize('NFKC')
    .replace(/[\s{}$\\_]/g, '')
    .replaceAll('theta', 'θ')
    .replaceAll('mu', 'μ')
    .replaceAll('≈', '=');
  if (
    !/车厢/.test(text) ||
    !/冰块/.test(text) ||
    !/尾/.test(text) ||
    !/(等速|等大|原速|速率不变)/.test(text) ||
    !/(反弹|弹回)/.test(text) ||
    !/(刹车|制动)/.test(text) ||
    !/(向上|上坡)/.test(text) ||
    !/恰/.test(text)
  )
    return null;
  const read = (re: RegExp) => Number(text.match(re)?.[1]);
  const length = read(/(?:L=|车厢长(?:度)?(?:为)?)([\d.]+)m/),
    thickness = read(/(?:d=|厚度(?:为)?)([\d.]+)m/),
    mu = read(/(?:μ=|动摩擦因数(?:为)?)(\d+(?:\.\d+)?)/),
    g = read(/g=([\d.]+)m/),
    delay = read(/(?:t0=|反应时间(?:为)?)([\d.]+)s/),
    speed = read(/([\d.]+)km\/h/) / 3.6 || read(/v0=([\d.]+)m\/s/);
  const slope = read(/坡度(?:为)?([\d.]+)%/) / 100;
  const sin = read(/sinθ=([\d.]+)/) || slope,
    cos = read(/cosθ=([\d.]+)/) || (slope <= 0.1 ? 1 : NaN);
  const distance = length - thickness,
    down = g * (sin - mu * cos),
    up = g * (sin + mu * cos);
  if (
    ![distance, thickness, speed, down, up, g, sin, cos].every(
      (v) => Number.isFinite(v) && v > 0,
    ) ||
    !(delay >= 0 && mu >= 0 && sin <= 1 && cos <= 1)
  )
    return null;
  const hit = Math.sqrt((2 * distance) / down),
    bounce = hit * down,
    brake = hit + delay;
  const v = bounce - up * delay,
    offset = bounce * delay - (up * delay ** 2) / 2,
    remaining = distance - offset;
  if (v <= 0 || remaining <= 0) return null;
  const limit = up - (v * v) / (2 * remaining),
    end = brake + (2 * remaining) / v;
  if (!(limit > 0 && limit * (end - brake) <= speed)) return null;
  return {
    distance,
    length,
    thickness,
    hit,
    brake,
    end,
    limit,
    speed,
    at(t: number) {
      const u = Math.min(end, Math.max(0, t));
      if (u < hit)
        return {
          x: distance - (down * u * u) / 2,
          v: u === 0 ? 0 : -down * u,
          stage: u === 0 ? '滑脱瞬间 · 相对静止' : '冰块相对车厢向后滑动',
        };
      if (u < brake)
        return {
          x: bounce * (u - hit) - (up * (u - hit) ** 2) / 2,
          v: bounce - up * (u - hit),
          stage: '尾板反弹 · 司机反应时间',
        };
      const s = u - brake;
      return {
        x: offset + v * s - ((up - limit) * s * s) / 2,
        v: Math.max(0, v - (up - limit) * s),
        stage: u >= end ? '恰好到达前端 · 相对静止' : '货车制动 · 冰块相对车厢向前滑动',
      };
    },
  };
}
export type Truck = NonNullable<ReturnType<typeof truckModel>>;

export function truckDrawing(m: Truck) {
  const frames = [
    { title: '滑脱瞬间', time: 0, note: '车头朝右，以车厢为参考系。冰块与货车同速，紧贴前端。' },
    { title: '向尾板滑动', time: m.hit * 0.75, note: '冰块相对车厢向后滑，距尾板越来越近。' },
    { title: '尾板反弹', time: m.hit, note: '冰块与尾板相碰，相对车厢的速度反向，大小不变。' },
    { title: '制动开始', time: m.brake, note: '司机开始刹车，冰块继续相对车厢向前滑动。' },
    { title: '临界状态', time: m.end, note: '冰块刚好回到车厢前端，此时相对速度为零。' },
  ];
  return {
    stages: frames.map(({ title, time, note }) => {
      const { x, v } = m.at(time);
      return {
        title,
        note,
        lines: [{ kind: 'track', x: 8, y: 78, x2: 96, y2: 78 }],
        objects: [
          { shape: 'truck', name: '车厢', x: 50, y: 60, direction: 'none' },
          {
            shape: 'block',
            name: '冰块',
            x: 24 + (52 * x) / m.distance,
            y: 62,
            direction: Math.abs(v) < 1e-6 ? 'none' : v > 0 ? 'right' : 'left',
          },
        ],
      };
    }),
  };
}
