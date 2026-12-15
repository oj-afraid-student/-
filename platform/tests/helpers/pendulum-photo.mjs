import sharp from 'sharp';

// Re-typeset regression fixture. The dashed line is a second pose of the same bob.
export const lines = [
  '2．如图所示，质量 M=3kg 的小车静止在光滑水平面上，其上表面有长度 s=2m 的粗糙水平轨道（位于左',
  '侧）和半径 R=0.25m 的光滑四分之一圆弧轨道（位于右侧），圆弧轨道与水平轨道相切于圆弧轨道最低点。',
  '质量 m₀=1kg 的物块静止于小车最左端，质量 m=0.5kg 的小球用不可伸长的轻绳悬挂于 O 点正下方，并轻',
  '靠在物块左侧。现将轻绳拉直到与 O 等高处，由静止释放小球，小球运动到最低点时与物块发生弹性碰撞，',
  '碰撞时间极短。碰撞后，撤去小球，物块沿着小车上的轨道运动。已知轻绳长 L=1.8m，物块与小车水平',
  '轨道间的动摩擦因数 μ=0.1，小球、物块均可视为质点。不计空气阻力，重力加速度 g 取 10m/s²。求',
  '（1）小球与物块碰撞前瞬间，小球的速度大小；',
];
export async function pendulumPhoto(width = 1080, quality = 84) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="582"><rect width="100%" height="100%" fill="white"/><g font-family="Noto Serif CJK SC" font-size="17">' +
    lines
      .map((s, i) => '<text x="124" y="' + (i === 6 ? 496 : 42 + i * 40) + '">' + s + '</text>')
      .join('') +
    '<path d="M140 276H260 M266 404H400A75 75 0 0 0 475 329V425H266Z M140 448H540" stroke="black" stroke-width="2" fill="none"/>' +
    '<path d="M260 276V395 M400 404V329H475" stroke="#1cb6b1" stroke-width="2" stroke-dasharray="6 4" fill="none"/>' +
    '<circle cx="260" cy="276" r="3"/><circle cx="140" cy="276" r="6" stroke="black" fill="gray"/><circle cx="260" cy="395" r="6" fill="#1cb6b1"/><path d="M266 386h18v18h-18z" stroke="black" fill="#ffae73"/>' +
    '<circle cx="306" cy="436" r="11" fill="white" stroke="black"/><circle cx="432" cy="436" r="11" fill="white" stroke="black"/>' +
    '<text x="133" y="295">m</text><text x="274" y="278">O</text><text x="287" y="396">m₀</text><text x="317" y="423">M</text><text x="347" y="400">s</text></g></svg>';
  const buf = await sharp(Buffer.from(svg)).resize(width).jpeg({ quality }).toBuffer();
  return 'data:image/jpeg;base64,' + buf.toString('base64');
}
