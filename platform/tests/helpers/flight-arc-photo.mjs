import sharp from 'sharp';

// Typeset from the submitted exercise. No metadata or answers are sent with the photo.
export const lines = [
  '3．如图所示，可视为质点的小球 A、B 放置在光滑水平平台上。现使小球 A 以一定初速度沿水平平台向',
  '右运动，小球 A、B 发生弹性碰撞（碰撞时间极短）。碰撞后小球 A 从平台左边缘飞出，落到比平台低 h=0.8',
  'm 的水平地面时离平台左边缘的水平位移 x=0.4 m。小球 B 从平台右边缘飞出后刚好沿切线进入固定的竖',
  '直光滑圆弧轨道的 D 点，且恰好能通过圆弧轨道最高点 C。已知小球 B 的质量 m₂=2 kg，圆弧轨道的轨道',
  '半径 R=0.4 m，D 点和圆弧轨道圆心 O 点的连线与竖直方向的夹角 θ=60°，重力加速度大小 g=10 m/s²，不',
  '计空气阻力。求',
  '（1）碰撞后瞬间小球 A 的速度 vₐ；',
  '（2）小球 B 经过 D 点时对轨道的作用力大小 Fₙ；',
  '（3）小球 A 碰撞前的速度大小 v₀ 和小球 A 的质量 m₁。',
];
export async function flightPhoto(width = 928, quality = 85) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="928" height="806"><rect width="100%" height="100%" fill="white"/><g font-family="Noto Serif CJK SC" font-size="16">' +
    lines
      .map(
        (s, i) =>
          '<text x="55" y="' + (i < 6 ? 102 + i * 40 : 530 + (i - 6) * 50) + '">' + s + '</text>',
      )
      .join('') +
    '<path d="M57 489H218 M179 369H246 M180 369V489 M352 454A46 46 0 1 0 392 385 M182 351H205L198 348V354L205 351" stroke="black" stroke-width="1.8" fill="none"/>' +
    '<circle cx="193" cy="364" r="5" fill="gray" stroke="black"/><circle cx="241" cy="364" r="5" fill="gray" stroke="black"/>' +
    '<path d="M246 369Q304 369 352 454L392 431 M392 385V477" stroke="#28a4ac" stroke-width="1.5" stroke-dasharray="5 3" fill="none"/>' +
    '<text x="169" y="366">A</text><text x="219" y="366">B</text><text x="183" y="344">v₀</text><text x="164" y="428">h</text><text x="337" y="468">D</text><text x="387" y="378">C</text><text x="397" y="434">O</text><text x="365" y="439">R</text><text x="379" y="461">θ</text></g></svg>';
  const buf = await sharp(Buffer.from(svg)).resize(width).jpeg({ quality }).toBuffer();
  return 'data:image/jpeg;base64,' + buf.toString('base64');
}
