// Planar cross-section of the finite wedge drawn by InclineMesh. The toe is the
// origin of the shape, not necessarily on the global ground plane.
type Point = { x: number; y: number };
type Ball = Point & { z: number; radius: number; vx: number; vy: number };
type Edge = Point & { tx: number; ty: number; nx: number; ny: number; length: number };
export function inclineCollider(
  x: number,
  y: number,
  z: number,
  angle: number,
  length: number,
  facing: 'left' | 'right',
  friction: number,
) {
  const sign = facing === 'right' ? 1 : -1;
  const back = x - sign * length * Math.cos(angle);
  const vertices = [
    { x, y },
    { x: back, y: y + length * Math.sin(angle) },
    { x: back, y },
  ];
  const edges: Edge[] = vertices.map((a, i) => {
    const b = vertices[(i + 1) % 3],
      len = Math.hypot(b.x - a.x, b.y - a.y);
    const tx = (b.x - a.x) / len,
      ty = (b.y - a.y) / len;
    return { ...a, tx, ty, nx: sign * ty, ny: -sign * tx, length: len };
  });
  return { edges, z, friction };
}
type Ramp = ReturnType<typeof inclineCollider>;

// Find first contact with a face or its rounded endpoint over the whole substep.
// Initial overlaps (including user-supplied poses) use the closest escape normal.
function hit(ball: Ball, ramp: Ramp, dx: number, dy: number) {
  const dz = Math.max(0, Math.abs(ball.z - ramp.z) - 0.6);
  if (dz >= ball.radius) return null;
  const r = Math.sqrt(ball.radius ** 2 - dz ** 2);
  let best: { t: number; nx: number; ny: number; depth: number } | null = null;
  let inside = true,
    nearest = Infinity,
    nearestX = 0,
    nearestY = 0,
    faceDistance = -Infinity,
    face = ramp.edges[0];
  function record(t: number, nx: number, ny: number) {
    if (t >= -1e-10 && t <= 1 && (!best || t < best.t) && dx * nx + dy * ny < -1e-12)
      best = { t: Math.max(0, t), nx, ny, depth: 0 };
  }
  for (const edge of ramp.edges) {
    const x = ball.x - edge.x,
      y = ball.y - edge.y;
    const along = x * edge.tx + y * edge.ty,
      d = x * edge.nx + y * edge.ny;
    inside &&= d <= 0;
    if (d > faceDistance) {
      faceDistance = d;
      face = edge;
    }
    const s = Math.min(edge.length, Math.max(0, along));
    const rx = x - s * edge.tx,
      ry = y - s * edge.ty,
      dist = Math.hypot(rx, ry);
    if (dist < nearest) {
      nearest = dist;
      nearestX = rx;
      nearestY = ry;
    }
    const vn = dx * edge.nx + dy * edge.ny;
    if (vn < -1e-12) {
      const t = (r - d) / vn,
        at = along + t * (dx * edge.tx + dy * edge.ty);
      if (at >= 0 && at <= edge.length) record(t, edge.nx, edge.ny);
    }
    const length2 = dx * dx + dy * dy,
      dot = x * dx + y * dy,
      c = x * x + y * y - r * r;
    const disc = dot * dot - length2 * c;
    if (dot < 0 && disc >= 0 && c >= 0) {
      const t = c / (-dot + Math.sqrt(disc));
      record(t, (x + t * dx) / r, (y + t * dy) / r);
    }
  }
  if (inside) return { t: 0, nx: face.nx, ny: face.ny, depth: r - faceDistance };
  if (nearest < r - 1e-10)
    return { t: 0, nx: nearestX / nearest, ny: nearestY / nearest, depth: r - nearest };
  return best as { t: number; nx: number; ny: number; depth: number } | null;
}

export function advanceBallOnInclines(ball: Ball, ramps: Ramp[], dt: number) {
  let remaining = dt;
  for (let pass = 0; pass < 6; pass++) {
    const dx = ball.vx * remaining,
      dy = ball.vy * remaining;
    let first: ReturnType<typeof hit> = null,
      friction = 0;
    for (const ramp of ramps) {
      const h = hit(ball, ramp, dx, dy);
      if (h && (!first || h.t < first.t || (h.t === first.t && h.depth > first.depth))) {
        first = h;
        friction = ramp.friction;
      }
    }
    if (!first) {
      ball.x += dx;
      ball.y += dy;
      return;
    }
    const { nx, ny, t, depth } = first;
    ball.x += t * dx + (depth + 1e-9) * nx;
    ball.y += t * dy + (depth + 1e-9) * ny;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      const vt = ball.vx * ny - ball.vy * nx;
      const slip = Math.sign(vt) * Math.max(0, Math.abs(vt) + friction * vn);
      ball.vx = slip * ny;
      ball.vy = -slip * nx;
    }
    remaining *= 1 - t;
  }
}
