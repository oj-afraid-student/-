// q runs from the upstream entry angle to zero at the horizontal exit.
// The mesh and trajectory both use this function, including for mirrored tracks.
export function trackPoint(radius: number, q: number, sign: number): [number, number] {
  return [-sign * radius * Math.sin(q), radius * (1 - Math.cos(q))];
}

import type { PhysicsBodySpec, PhysicsSceneSpec } from './scene-spec';

// Analytic mechanisms return textbook point coordinates. Lift the drawn solid
// from that contact point; generic rigid-body frames already contain its centre.
export function displayPose(
  spec: PhysicsSceneSpec,
  body: PhysicsBodySpec,
  pos: [number, number, number],
) {
  let rotation = 0;
  const m = spec.mechanism;
  if (m?.kind === 'incline_spring_impact' && body.kind === 'block')
    return { pos, rotation: ((m.uphill === 'right' ? 1 : -1) * m.angleDeg * Math.PI) / 180 };
  if (body.id !== 'm' || (body.kind !== 'ball' && body.kind !== 'block')) return { pos, rotation };
  if (m?.kind === 'straight_flight' && m.segments.length) {
    rotation = ((m.direction === 'right' ? 1 : -1) * m.angleDeg * Math.PI) / 180;
  } else if (m?.kind === 'motion_stages') {
    const arc = m.stages.find((s) => s.kind === 'fixed_arc');
    if (arc) {
      const sign = arc.exitDirection === 'right' ? 1 : -1;
      const entryAngle = ((90 + arc.entryElevationDeg) * Math.PI) / 180;
      const [, entryY] = trackPoint(arc.radius, entryAngle, sign);
      if (pos[1] >= entryY) rotation = -sign * entryAngle;
      else if (sign * pos[0] < 0) rotation = Math.atan2(pos[0], arc.radius - pos[1]);
    }
  } else return { pos, rotation };
  const height = body.kind === 'ball' ? body.radius : body.size[1] / 2;
  const centre: [number, number, number] = [
    pos[0] - height * Math.sin(rotation),
    pos[1] + height * Math.cos(rotation),
    pos[2],
  ];
  return { pos: centre, rotation };
}
