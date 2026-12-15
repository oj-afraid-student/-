import sharp from 'sharp';

// Re-typeset from the exercise visible in the screenshot, with a fresh line diagram.
export const lines = [
  '1. 如图所示，置于光滑水平面上的轻弹簧左端固定，右端放置质量为 2m 的小球 A，小球 A',
  '置于弹簧原长位置。质量为 m 的小球 B 和质量为 4m，半径为 R 的光滑四分之一圆弧体 C 静',
  '止在足够长的光滑水平面上，圆弧体 C 的水平面侧与地面的连接处相切。用力向左推',
  '动小球 A 压缩弹簧，由静止释放小球 A 后 A 与小球 B 发生弹性碰撞，小球 B 运动到圆弧体的',
  '最高点时，恰好与圆弧体相对静止。两小球均可视为质点，重力加速度为 g。求',
  '（1）小球 A 压缩弹簧时弹簧具有的弹性势能。',
  '（2）小球 B 与圆弧体 C 第一次分离时小球 B 的速度大小。',
  '（3）小球 B 第一次运动到圆弧体底端时对圆弧体的压力大小。',
];
export async function transferPhoto(width = 1000, quality = 85) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700"><rect width="100%" height="100%" fill="white"/><g font-family="Noto Serif CJK SC" font-size="19">' +
    lines
      .map(
        (s, i) =>
          '<text x="55" y="' + (i < 5 ? 55 + i * 42 : 515 + (i - 5) * 46) + '">' + s + '</text>',
      )
      .join('') +
    '<path d="M60 440H766 M70 440V375H81V440 M81 420h8' +
    'l5 -10 6 20 5 -10'.repeat(7) +
    'h10" stroke="#222" stroke-width="2" fill="none"/>' +
    '<path d="M450 440A170 170 0 0 0 620 270H642V440Z" fill="#ffc882" stroke="#333" stroke-width="2"/>' +
    '<circle cx="221" cy="422" r="18" fill="#5ac3ff" stroke="#222"/><circle cx="353" cy="422" r="18" fill="#ff9960" stroke="#222"/>' +
    '<path d="M450 440V270H620" fill="none" stroke="#19afb4" stroke-width="2" stroke-dasharray="5 3"/>' +
    '<g font-size="24"><text x="212" y="397">A</text><text x="344" y="397">B</text><text x="586" y="409">C</text><text x="426" y="276">O</text><text x="426" y="363">R</text></g></g></svg>';
  const buf = await sharp(Buffer.from(svg)).resize(width).jpeg({ quality }).toBuffer();
  return 'data:image/jpeg;base64,' + buf.toString('base64');
}
