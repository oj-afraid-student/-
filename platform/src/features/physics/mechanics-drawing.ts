import type { Drawing, Link } from '@/shared/physics-drawing';

type Frame = Drawing['stages'][number];
type Direction = Frame['objects'][number]['direction'];
// Design in the same 700 x 350 viewBox as the SVG. Convert to the API's
// percentage coordinates only at the boundary.
const at = (x: number, y: number) => ({ x: x / 7, y: y / 3.5 });
const segment = (kind: Link, x: number, y: number, end: number, bottom = y) => ({
  kind,
  ...at(x, y),
  x2: end / 7,
  y2: bottom / 3.5,
});
const mark = (text: string, x: number, y: number) => ({ text, ...at(x, y) });
const block = (name: string, x: number, surface: number, direction: Direction = 'none') => ({
  shape: 'block' as const,
  name,
  ...at(x, surface - 25),
  direction,
});
const spring = (x: number, end: number, y: number) => segment('spring', x, y - 25, end);

function board(): Frame[] {
  const y = 206;
  return [
    {
      title: '滑上木板',
      a: 90,
      b: 310,
      note: '以地面为参考系。A 从左端、B 从板中部向右滑入，木板 C 起初静止。',
    },
    {
      title: '相对滑动',
      a: 189,
      b: 490,
      note: '滑块与木板之间存在摩擦。图中位置仅示意相对运动，B 尚未接触挡板。',
    },
    {
      title: '接近挡板',
      a: 218,
      b: 571,
      note: 'B 接近右挡板，题设说明没有碰撞。图中留缝用于区分接近与碰撞。',
    },
  ].map(({ title, note, a, b }) => ({
    title,
    note,
    objects: [block('A', a, y, 'right'), block('B', b, y, 'right')],
    lines: [segment('track', 28, y + 21, 672), segment('stopBoard', 64, y, 620)],
    marks: [mark('C', 340, y + 17)],
  }));
}

function incline(angle: number): Frame[] {
  const rad = (angle * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad);
  const len = Math.min(370, 228 / s);
  const pos = (u: number, v: number) =>
    [350 + (u - len / 2) * c - v * s, 165 + (u - len / 2) * s + v * c] as const;
  const line = (kind: Link, u: number, v: number, end: number) =>
    segment(kind, ...pos(u, v), ...pos(end, v));
  const [x, y] = pos(len + 32, 21);
  return [0.43, 0.7, 1].map((f, i) => {
    const u = f * (len - 39);
    const [cx, cy] = pos(u, -25);
    return {
      title: ['撤力前', '沿斜面下滑', '首次接触挡板'][i],
      note: [
        'A 静止在木板 B 上，L 沿板面从滑块量到下端挡板。',
        'A 相对 B 向下端靠近，滑块底面始终平行于板面。',
        '此刻 A 刚接触挡板，尚未表示碰撞后的速度。',
      ][i],
      objects: [{ ...block('A', cx, cy + 25, i ? 'right' : 'none'), tilt: angle }],
      lines: [
        line('track', -28, 21, len + 32),
        line('stopBoard', 0, 0, len),
        segment('line', x - 137, y, x),
        ...(i === 0 ? [line('line', u + 25, -29, len - 14)] : []),
      ],
      marks: [
        mark('B', ...pos(len * 0.29, 16)),
        mark(angle + '°', x - 93, y - 10),
        ...(i === 0 ? [mark('L', ...pos((u + len) / 2, -43))] : []),
      ],
    };
  });
}

function cartRail(arc: boolean): Frame[] {
  const y = arc ? 258 : 197,
    edge = 232,
    end = arc ? 536 : 659;
  const rail = [
    segment('flatCart', 28, y, edge),
    segment('track', 15, y + 42, edge),
    segment('rod', edge, y + 4, end),
  ];
  const labels = [
    mark('小车', 126, y + 16),
    mark('a', edge + 10, y + 32),
    mark('b', end + 12, y + 32),
  ];
  if (arc) {
    rail.push(
      segment('arc', end, y, end, y - 190),
      segment('line', end, y - 95, end + 67, y - 162),
    );
    labels.push(
      mark('O', end - 12, y - 88),
      mark('R', end + 36, y - 151),
      mark('c', end + 116, y - 88),
      mark('d', end + 17, y - 207),
    );
  }
  const frames = arc
    ? [
        {
          title: '剪绳前',
          a: 327,
          b: 435,
          note: '细绳连接 A、B，中间夹着压缩弹簧。弹簧没有固定在物块上。',
        },
        { title: '弹簧伸展', a: 280, b: 449, note: '剪绳后弹簧伸展，A 向左、B 向右。' },
        {
          title: '进入半圆轨道',
          a: 180,
          b: end - 25,
          note: 'A 滑到左侧小车上，B 从 b 点沿切线进入半圆轨道。图示为路径示意，不要求同步到达。',
        },
        {
          title: '经过最高点',
          a: 115,
          b: end - 25,
          note: 'B 在最高点 d 的速度沿切线水平向左。A 在车上的位置仅作示意。',
        },
      ]
    : [
        {
          title: '初始位置',
          a: 370,
          b: 588,
          note: 'B 左端连接弹簧，弹簧自由端尚未接触 A。左侧小车与水平轨道等高。',
        },
        { title: '压缩弹簧', a: 346, b: 456, note: 'B 向左运动，弹簧受压，推动 A 向左。' },
        {
          title: '滑上小车',
          a: 190,
          b: 402,
          note: 'A 已与弹簧分离，沿等高接缝滑上小车。弹簧仍连接在 B 的左端。',
        },
      ];
  return frames.map(({ a, b, title, note }, i) => ({
    title,
    note,
    marks: labels,
    objects: [
      block('A', a, y, i ? 'left' : 'none'),
      block(
        'B',
        b,
        arc && i === 3 ? y - 140 : y,
        arc ? (['none', 'right', 'right', 'left'] as const)[i] : i < 2 ? 'left' : 'none',
      ),
    ],
    lines: [
      ...rail,
      ...(arc && i >= 2 ? [] : [spring(arc || i === 1 ? a + 25 : b - 135, b - 25, y)]),
      ...(arc && i === 0 ? [segment('rope', a + 24, y - 46, b - 24)] : []),
    ],
  }));
}

function conveyor(): Frame[] {
  const y = 197,
    p = 390,
    q = 516,
    stop = 656;
  return [
    { title: '滑向传送带', x: 78, note: '物块 A 向右运动，传送带上表面向右运行。' },
    { title: '带上运动', x: 268, note: '传送带上表面与左侧水平面、小车上表面等高。' },
    { title: '滑过粗糙区', x: 448, note: 'A 滑上小车，P 至 Q 为粗糙区，弹簧左端位于 Q。' },
    { title: '压缩弹簧', x: 559, note: 'A 越过 Q 后压缩弹簧，弹簧右端固定在小车挡板上。' },
  ].map(({ title, note, x }) => ({
    title,
    note,
    objects: [block('A', x, y, 'right')],
    lines: [
      segment('track', 20, y, 150),
      { ...segment('belt', 150, y, p), motion: 'right' as const },
      segment('stopCart', p, y, stop),
      segment('track', p, y + 42, 682),
      spring(Math.max(q, x + 25), stop - 14, y),
      segment('track', p, y, q),
    ],
    marks: [
      mark('P', p + 7, y - 13),
      mark('Q', q, y + 20),
      mark('小车', 593, y + 16),
      mark('L', 270, y + 73),
    ],
  }));
}

// Positions in the ground frame. Offset the ideal contact point by the
// visible radii so the two finite symbols touch instead of sharing a centre.
function pendulumCart(t: string): Frame[] | undefined {
  if (
    !/平板车P/.test(t) ||
    !/物块Q|滑块Q/.test(t) ||
    !/左端/.test(t) ||
    !/小球/.test(t) ||
    !/正上方/.test(t) ||
    !/最低点/.test(t) ||
    !/碰/.test(t) ||
    !/静止/.test(t) ||
    /挡板|向右拉|拉向右/.test(t)
  )
    return;
  const match = t.match(/竖直[^\d]{0,16}(\d+(?:\.\d+)?)(?:°|度|\^?circ)/);
  const degrees = Number(match?.[1]);
  if (!(degrees >= 15 && degrees <= 90)) return;
  const x = 280,
    y = 38,
    r = 194,
    angle = (degrees * Math.PI) / 180;
  const deck = y + r + 25;
  const ballX = x - r * Math.sin(angle),
    ballY = y + r * Math.cos(angle);
  const after =
    /质量(?:也|同样)?为m的?小球/.test(t) &&
    /质量为m的?小(?:物块|滑块)Q/.test(t) &&
    /无能量损失|没有能量损失|弹性碰撞/.test(t) &&
    !t.includes('非弹性') &&
    /离开平板车/.test(t);
  const phases = [
    {
      title: '静止释放',
      note: `悬线与竖直方向成${degrees}°。虚线圆弧标出球心到最低点的路径，Q 静止在平板车 P 左端。`,
      q: 0,
      cart: 0,
    },
    {
      title: '最低点碰前',
      note: '小球到达最低点，速度沿水平方向向右，刚好接触 Q 的左侧。',
      q: 0,
      cart: 0,
    },
    ...(after
      ? [
          {
            title: '碰后滑动',
            note: '等质量弹性正碰后，小球停在最低点。Q 向右滑动，摩擦力使平板车向右加速。',
            q: 126,
            cart: 14,
          },
          {
            title: '即将离车',
            note: 'Q 到达平板车的右端，Q 与 P 均向右运动。图中位置和车长仅作示意。',
            q: 289,
            cart: 43,
          },
        ]
      : []),
  ];
  return phases.map(({ title, note, q, cart }, i) => {
    const bx = i ? x : ballX,
      by = i ? y + r : ballY;
    const left = x + 24 + cart,
      end = left + 297;
    return {
      title,
      note,
      pendulum: { ...at(x, y), degrees, radius: r / 3.5, release: i === 0 },
      objects: [
        { name: 'm', shape: 'ball', ...at(bx, by), direction: i === 1 ? 'right' : 'none' },
        block('Q', x + 49.5 + q, deck, i >= 2 ? 'right' : 'none'),
      ],
      lines: [
        segment('track', 258, deck + 42, 676),
        { ...segment('flatCart', left, deck, end), motion: i >= 2 ? 'right' : undefined },
        segment('rope', x, y, bx, by),
      ],
      marks: [
        mark('P', (left + end) / 2, deck + 17),
        mark('M', end + 19, deck + 17),
        ...(!i
          ? [
              mark('R', (bx + x) / 2 - 20 * Math.cos(angle), (by + y) / 2 - 20 * Math.sin(angle)),
              mark('h', end + 54, deck + 31),
            ]
          : []),
      ],
    };
  });
}

function joinedPlates(t: string): Frame[] | undefined {
  if (
    !/(平板|木板)/.test(t) ||
    /车|轮子/.test(t) ||
    !t.includes('P1') ||
    !t.includes('P2') ||
    !/右端.{0,10}弹簧/.test(t) ||
    !/左端A/.test(t) ||
    !/自由端B/.test(t) ||
    !/(物体|物块|滑块)P/.test(t) ||
    !/最?右端/.test(t) ||
    !/向右/.test(t) ||
    !/[粘黏]连/.test(t) ||
    !/停在A|停于A/.test(t)
  )
    return;
  const y = 212,
    w = 218;
  return [
    {
      title: '碰撞前',
      a: 376,
      gap: 106,
      offset: -25,
      note: 'P 在 P₁ 最右端，随 P₁ 一起向右运动。P₂ 静止，A 到弹簧自由端 B 的距离为 L。',
    },
    {
      title: '两板粘连',
      a: 376,
      gap: 0,
      offset: -25,
      note: '两板相撞后粘在一起。P 保持原来的速度，开始相对两板向右滑动。',
    },
    {
      title: '最大压缩',
      a: 406,
      gap: 0,
      offset: 142,
      note: '弹簧被压缩到最短时，P 相对两板瞬时静止，三者对地速度相同。',
    },
    {
      title: '回到 A 点',
      a: 436,
      gap: 0,
      offset: 0,
      note: '弹簧恢复原长。P 停在 A 点，表示它与两板相对静止，整体仍向右运动。',
    },
  ].map(({ title, a, gap, offset, note }, i) => {
    const left = a - gap - w,
      end = a + w,
      b = a + 111,
      x = a - gap + offset;
    return {
      title,
      note,
      objects: [block('P', x, y, 'right')],
      lines: [
        segment('track', 18, y + 21, 682),
        { ...segment('board', left, y, a - gap), motion: 'right' as const },
        { ...segment('board', a, y, end), motion: i ? ('right' as const) : undefined },
        segment('rod', end, y, end, y - 50),
        spring(Math.max(b, x + 25), end - 3, y),
        ...(i === 0
          ? [
              segment('line', a, y - 80, b),
              segment('line', a, y - 90, a, y - 70),
              segment('line', b, y - 90, b, y - 70),
            ]
          : []),
      ],
      marks: [
        mark('P₁', left + w / 2, y + 17),
        mark('P₂', a + w / 2, y + 17),
        mark('A', i === 1 ? a + 17 : a, i === 3 ? y + 56 : y - 12),
        ...(i === 2 ? [] : [mark('B', b, y - 49)]),
        ...(i === 0 ? [mark('L', a + 55, y - 91)] : []),
      ],
    };
  });
}

function springCarts(): Frame[] {
  return [42, 118].map((gap, i) => {
    const a = 350 - gap / 2,
      b = 350 + gap / 2,
      y = 189;
    return {
      title: ['释放前', '弹簧伸展'][i],
      note: i ? '两车向相反方向运动。图示间距不代表两车位移相同。' : '压缩的弹簧位于两辆小车之间。',
      objects: [],
      lines: [
        segment('track', 26, y + 42, 674),
        { ...segment('flatCart', a - 194, y, a), motion: i ? 'left' : undefined },
        { ...segment('flatCart', b, y, b + 194), motion: i ? 'right' : undefined },
        spring(a, b, y + 35),
      ],
      marks: [mark('左车', a - 97, y - 17), mark('右车', b + 97, y - 17)],
    };
  });
}

function rampSpring(angle: number): Frame[] {
  const a = (-angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const length = Math.min(540, 205 / Math.abs(s));
  const pos = (distance: number, height: number) =>
    [
      350 + (distance - length / 2) * c + height * s,
      204 + (distance - length / 2) * s - height * c,
    ] as const;
  const u = length * 0.43;
  return [length * 0.79, u + 51].map((v, i) => {
    const objects = [u, v].map((d, k) => {
      const [x, y] = pos(d, 25);
      return { ...block(k ? 'B' : 'A', x, y + 25, k && i ? 'left' : 'none'), tilt: -angle };
    });
    return {
      title: i ? '相碰前' : '释放前',
      note: i
        ? 'B 沿斜面靠近 A，弹簧下端固定。'
        : 'A 与弹簧相连，B 从弹簧原长位置静止释放。倾角按示意绘制。',
      objects,
      lines: [
        segment('track', ...pos(0, 0), ...pos(length, 0)),
        segment('rod', ...pos(0, 0), ...pos(0, 51)),
        segment('spring', ...pos(0, 25), ...pos(u - 25, 25)),
      ],
    };
  });
}

// A hits a stationary B, B rebounds from the right wall, then both stick.
function wallImpacts(t: string): Frame[] | undefined {
  if (
    !/挡板/.test(t) ||
    !/B与挡板/.test(t) ||
    !/第一次碰撞为弹性碰撞/.test(t) ||
    !/[粘黏]在一起/.test(t) ||
    !/B静止/.test(t) ||
    !/向右/.test(t) ||
    !/光滑水平/.test(t)
  )
    return;
  const ma = Number(t.match(/mA=(\d+(?:\.\d+)?)kg/i)?.[1]),
    mb = Number(t.match(/mB=(\d+(?:\.\d+)?)kg/i)?.[1]);
  if (!(ma > mb) || !/挡板发生弹性碰撞/.test(t)) return;
  const sign = ma - 3 * mb;
  const end = sign === 0 ? 'none' : sign > 0 ? 'right' : 'left';
  const hit = 306 + (472 * (ma - mb)) / (3 * ma - mb);
  const frames: [string, number, number, Direction, Direction, string][] = [
    ['初态', 98, 306, 'right', 'none', 'A 向右运动，B 静止在 A 与挡板之间。'],
    ['首次碰后', 282, 333, 'right', 'right', 'A 比 B 重，弹性正碰后仍向右运动，B 在前方。'],
    [
      '挡板反弹',
      306 + (118 * (ma - mb)) / ma,
      542,
      'right',
      'left',
      'B 在挡板处反向，与 A 相向运动。',
    ],
    ['再次碰撞', hit - 25.5, hit + 25.5, end, end, '两滑块粘在一起，具有相同对地速度。'],
  ];
  return frames.map(([title, a, b, da, db, note]) => ({
    title,
    note,
    objects: [block('A', a, 208, da), block('B', b, 208, db)],
    lines: [segment('track', 44, 208, 570), segment('wall', 568, 82, 568, 208)],
    marks: [mark('O', 98, 244)],
  }));
}

// C strikes A elastically, then A sticks to B. In the lab frame
// vC' / vC = (mC - mA) / (mC + mA).
function threeSliders(t: string): Frame[] | undefined {
  if (
    !/光滑水平/.test(t) ||
    !/滑块C.*滑块A.*滑块B/.test(t) ||
    !/A[、和,]B静止/.test(t) ||
    !/冲向A.*与A发生弹性碰撞.*向右.*与B发生碰撞并[粘黏]/.test(t)
  )
    return;
  const mc = Number(t.match(/mC=(\d+(?:\.\d+)?)kg/)?.[1]),
    ma = Number(t.match(/mA=(\d+(?:\.\d+)?)kg/)?.[1]);
  if (!(mc > 0 && ma > 0)) return;
  const dc = mc > ma ? 'right' : mc === ma ? 'none' : 'left';
  const steps: [string, number, number, number, string][] = [
    ['碰撞前', 102, 299, 564, 'C 向右运动，A 和 B 静止。'],
    ['首次碰后', 248, 299, 564, 'C 与 A 弹性碰撞，A 向右运动。'],
    [
      '粘合瞬间',
      248 + (214 * (mc - ma)) / (2 * mc),
      513,
      564,
      'A 与 B 相碰后粘在一起，二者向右运动。',
    ],
  ];
  if (steps[2][1] < 38) return;
  return steps.map(([title, c, a, b, note], i) => ({
    title,
    note,
    lines: [segment('track', 20, 210, 674)],
    objects: [
      block('C', c, 210, i ? dc : 'right'),
      block('A', a, 210, i ? 'right' : 'none'),
      block('B', b, 210, i === 2 ? 'right' : 'none'),
    ],
  }));
}

export function mechanicsDrawing(text: string): Drawing | undefined {
  const t = text.normalize('NFKC').replace(/[\s$\\{}_]/g, '');
  if (
    /两辆.{0,5}小车/.test(t) &&
    /压缩/.test(t) &&
    /弹簧/.test(t) &&
    /向左.{0,4}向右/.test(t) &&
    !/(滑块|物块|小球|木板|固定|拴|连接)/.test(t)
  )
    return { stages: springCarts() };
  if (
    /光滑斜面/.test(t) &&
    /固定在斜面底端/.test(t) &&
    /连接物体A/.test(t) &&
    /B从弹簧原长/.test(t) &&
    /碰撞/.test(t)
  ) {
    const angle = Number(t.match(/倾角为?(\d+(?:\.\d+)?)(?:°|度)/)?.[1] ?? 25);
    if (angle > 0 && angle <= 55) return { stages: rampSpring(angle) };
  }
  const sliders = threeSliders(t);
  if (sliders) return { stages: sliders };
  const impacts = wallImpacts(t);
  if (impacts) return { stages: impacts };
  const plates = joinedPlates(t);
  if (plates) return { stages: plates };
  const swing = pendulumCart(t);
  if (swing) return { stages: swing };
  if (!/(滑块|物块|木块)/.test(t) || !t.includes('A')) return;
  if (
    t.includes('传送带') &&
    /顺时针/.test(t) &&
    !t.includes('逆时针') &&
    /小车/.test(t) &&
    /弹簧/.test(t) &&
    t.includes('P') &&
    t.includes('Q') &&
    /向右/.test(t) &&
    /右端挡板/.test(t)
  )
    return { stages: conveyor() };
  if (!t.includes('B')) return;
  if (
    /木板B/.test(t) &&
    /斜面/.test(t) &&
    /下端.{0,6}挡板/.test(t) &&
    /碰/.test(t) &&
    /静止/.test(t)
  ) {
    const match = t.match(/(?:倾角|θ|theta|斜角)[^0-9]{0,12}(\d+(?:\.\d+)?)(?:°|度|\^?circ)/);
    const angle = Number(match?.[1]);
    if (angle >= 15 && angle <= 55) return { stages: incline(angle) };
  }
  if (
    /木板/.test(t) &&
    /右端.{0,7}挡板/.test(t) &&
    /水平/.test(t) &&
    /向右/.test(t) &&
    /C/.test(t) &&
    /不.{0,10}(?:碰撞|相碰)/.test(t) &&
    /左端/.test(t) &&
    /中间|中部/.test(t)
  )
    return { stages: board() };
  if (
    !/小车/.test(t) ||
    !/弹簧/.test(t) ||
    !/轨道/.test(t) ||
    !/左侧|左边/.test(t) ||
    !/等高|齐平/.test(t)
  )
    return;
  if (/半圆/.test(t) && /剪断/.test(t) && /最高点/.test(t) && /未被?[拴栓]接|不[拴栓]接/.test(t))
    return { stages: cartRail(true) };
  if (/B的?左端/.test(t) && /向左/.test(t) && /分离/.test(t) && !t.includes('半圆'))
    return { stages: cartRail(false) };
}
