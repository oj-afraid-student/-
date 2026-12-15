import sharp from 'sharp';
export const lines = [
  '1．如图所示，左端为四分之一光滑圆弧的长木板静止放置在光滑的水平面上，圆弧与长木板水平部分相',
  '切于 B 点，圆弧的半径为 R，长木板的质量为 m。在长木板右端固定轻弹簧，轻弹簧的自由端位于长木板',
  'D 点的上方。其中 BC = CD = R，且 BC 段光滑，CD 段均匀粗糙。质量为 m 的小物块 Q 静止在 B 点，质',
  '量为 m 的小物块 P 由 A 点上方 R 处静止下落，沿切线下落进入圆弧。小物块 P 与 Q 碰后粘在一起，当两',
  '者第二次到达 C 点时，两者相对长木板静止。重力加速度为 g。求',
  '（1）小物块 P 与 Q 即将发生碰撞时，长木板的位移为多大？',
  '（2）小物块 P 与 Q 碰撞前后损失的机械能为多大？',
  '（3）轻弹簧的弹性势能的最大值为多大？',
];
export async function arcPhoto(width = 948, quality = 82) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="948" height="580"><rect width="100%" height="100%" fill="white"/><g font-family="Noto Serif CJK SC" font-size="17">' +
    lines.map((s, i) => '<text x="58" y="' + (30 + i * 40) + '">' + s + '</text>').join('') +
    '<path d="M79 427h10a64 64 0 0 0 64 64h169v14H79zM90 340h11v12H90zM150 479h12v12H150z" fill="#f5b752" stroke="black"/><path d="M322 493v-19m0 8h-5l-3-8-4 15-4-15-4 15-2-8" stroke="black" fill="none"/>' +
    '<path d="M89 350v77h64v64" stroke="#06afb6" stroke-dasharray="4,4" fill="none"/><text x="105" y="350">P</text><text x="101" y="390">R</text><text x="69" y="427">A</text><text x="149" y="476">Q</text><text x="153" y="512">B</text><text x="219" y="512">C</text><text x="298" y="512">D</text></g></svg>';
  const buf = await sharp(Buffer.from(svg)).resize(width).jpeg({ quality }).toBuffer();
  return 'data:image/jpeg;base64,' + buf.toString('base64');
}
