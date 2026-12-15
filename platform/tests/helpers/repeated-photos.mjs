import sharp from 'sharp';
export const wallLines = [
  '17．如下图所示，质量为 m₁ = 4kg 的滑块 C 套在光滑水平杆上，质量为 m₀ = 1kg 的小球 A 与滑块 C 用一根',
  '不可伸长的轻绳相连，轻绳的长度为 L = 2.25m。在光滑的水平面上放置了一个质量为 M = 4kg 的足够长的',
  '木板 Q，木板右端放置了一个质量为 m = 2kg 的物块 B，物块与木板之间的动摩擦因数为 μ = 0.2，在距离',
  '长木板左侧 x 处（x 未知）有一个固定挡板 P。开始时轻绳处于竖直状态，使得小球 A 与物块 B 处于同一高',
  '度并恰好接触。现将滑块 C 向左移动一段距离，并使 AC 间的轻绳处于水平拉直状态，让小球 A 和滑块 C',
  '同时静止释放，小球 A 摆到最低点时恰好与物块 B 发生弹性碰撞（碰撞时间极短），之后二者没有再发生碰',
  '撞。木板 Q 与固定挡板 P 之间的作用时间极短，且碰撞后速度大小不变、方向反向。忽略空气阻力，重力',
  '加速度为 g = 10m/s²。',
  '（1）要使小球 A 摆到最低点时恰与物块 B 碰撞，求滑块 C 向左移动的距离 s；',
  '（2）小球 A 与物块 B 碰撞后，物块 B 的速度大小；',
  '（3）若木板 Q 与挡板 P 恰好发生 n 次碰撞后静止，求 x 应满足的条件。',
];
export const beltLines = [
  '16．如图所示，装置的左边是足够长的光滑水平面，一轻质弹簧左端固定，右端连接着质量 M=2kg 的小物',
  '块 A。装置的中间是水平传送带，它与左右两边的台面等高，并能平滑对接。传送带始终以 v="2m/s" 的速',
  '率逆时针转动。装置的右边是一光滑的曲面，质量 m=1kg 的小物块 B 从其上距水平台面 h=1.0m 处由静止',
  '释放。已知物块 B 与传送带之间的摩擦因数 μ=0.2，l=1.0m。设物块 A、B 中间发生的是对心弹性碰撞，第',
  '一次碰撞前物块 A 静止且处于平衡状态。取 g=10m/s²。',
  '（1）求物块 B 与物块 A 第一次碰撞前速度大小；',
  '（2）通过计算说明物块 B 与物块 A 第一次碰撞后能否运动到右边曲面上？',
  '（3）如果物块 A、B 每次碰撞后，物块 A 再回到平衡位置时都会立即被锁定，而当他们再次碰撞前锁定被',
  '解除，试求出物块 B 第 n 次碰撞后的运动速度大小。',
];
export async function repeatedPhoto(lines, width = 1080, quality = 85) {
  const wall = lines === wallLines;
  const pic = wall
    ? '<path d="M140 464H475M146 460v41m110 0h175v-10H256z M320 383h215m-144 5h110m-65 1v96m-19 6v-18h14v18"/><circle cx="498" cy="390" r="6"/><circle cx="436" cy="485" r="6"/>'
    : '<path d="M132 300v52h290q92 0 134-98M132 347l8 -9 8 14 8 -14 8 14 8 -14 8 14 8 -14 8 14 10 -8h9v-10h17v18 M280 351v35h105v-35M380 364h-56m12-5-12 5 12 5"/>';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="' +
    (wall ? 714 : 590) +
    '"><rect width="100%" height="100%" fill="white"/><g font-family="Noto Serif CJK SC" font-size="18">' +
    lines
      .map(
        (l, i) =>
          '<text x="90" y="' +
          (37 + 43 * i + (i >= (wall ? 8 : 5) ? (wall ? 190 : 192) : 0)) +
          '">' +
          l +
          '</text>',
      )
      .join('') +
    '<g stroke="black" stroke-width="2" fill="none">' +
    pic +
    '</g></g></svg>';
  const image = await sharp(Buffer.from(svg)).resize(width).jpeg({ quality }).toBuffer();
  return 'data:image/jpeg;base64,' + image.toString('base64');
}
