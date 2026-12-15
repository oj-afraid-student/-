// q runs from the upstream entry angle to zero at the horizontal exit.
// The mesh and trajectory both use this function, including for mirrored tracks.
export function trackPoint(radius: number, q: number, sign: number): [number, number] {
  return [-sign * radius * Math.sin(q), radius * (1 - Math.cos(q))];
}

import { beltGeometry } from './belt-motion';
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
  if (m?.kind === 'incline_collision' && (body.kind === 'block' || body.kind === 'plank'))
    return { pos, rotation: ((m.facing === 'right' ? -1 : 1) * m.angleDeg * Math.PI) / 180 };
  if ((m?.kind === 'flight_arc_impact' || m?.kind === 'arc_transfer') && body.kind === 'ball')
    return { pos: [pos[0], pos[1] + body.radius, pos[2]] as typeof pos, rotation };
  if (m?.kind === 'string_pendulum') {
    const sign = m.direction === 'right' ? 1 : -1;
    if (body.kind === 'plank')
      return { pos: [pos[0], -body.thickness / 2, pos[2]] as typeof pos, rotation };
    if (body.kind === 'ball' && m.hit) {
      // Keep the two point masses tangent on screen. Translate both ends of the string together.
      const block = spec.bodies.find((b) => b.kind === 'block');
      if (block)
        return {
          pos: [pos[0] - sign * block.size[1], pos[1] + block.size[1] / 2, pos[2]] as typeof pos,
          rotation,
        };
    }
    if (body.kind === 'block') {
      const half = body.size[1] / 2,
        r = m.hit?.cart?.radius;
      if (r) rotation = sign * Math.acos(Math.max(0, Math.min(1, 1 - pos[1] / r)));
      return {
        pos: [
          pos[0] - half * Math.sin(rotation),
          pos[1] + half * Math.cos(rotation),
          pos[2],
        ] as typeof pos,
        rotation,
      };
    }
  }
  if (m?.kind === 'arc_plank_spring') {
    if (body.kind === 'plank')
      return { pos: [pos[0], -body.thickness / 2, pos[2]] as typeof pos, rotation };
    if (body.kind === 'block') {
      const half = body.size[1] / 2;
      // P's leading corner and Q's trailing corner represent the mass points.
      const side = body.id === 'P' ? -1 : 1;
      rotation = -Math.acos(Math.max(0, Math.min(1, 1 - pos[1] / m.radius)));
      const c = Math.cos(rotation),
        s = Math.sin(rotation);
      return {
        pos: [pos[0] + half * (side * c - s), pos[1] + half * (c + side * s), pos[2]] as typeof pos,
        rotation,
      };
    }
  }
  if (m?.kind === 'wall_board') {
    if (body.kind === 'plank')
      return { pos: [pos[0], pos[1] - body.thickness / 2, pos[2]] as typeof pos, rotation };
    const block = spec.bodies.find((b) => b.id === 'B');
    if (block?.kind === 'block' && ['A', 'B', 'C'].includes(body.id))
      return { pos: [pos[0], pos[1] + block.size[1] / 2, pos[2]] as typeof pos, rotation };
  }
  if (m?.kind === 'return_belt' && body.kind === 'block' && !body.fixed) {
    const half = body.size[1] / 2;
    if (body.id === 'B' && pos[0] > m.length && m.entry.kind === 'drop')
      rotation = Math.atan2(pos[0] - m.length, m.entry.height - pos[1]);
    return {
      pos: [
        pos[0] - half * Math.sin(rotation),
        pos[1] + half * Math.cos(rotation),
        pos[2],
      ] as typeof pos,
      rotation,
    };
  }
  if (m?.kind === 'spring_cart_arc') {
    if (body.kind === 'plank')
      return { pos: [pos[0], pos[1] - body.thickness / 2, pos[2]] as typeof pos, rotation };
    if (body.kind === 'block' && !body.fixed) {
      const half = body.size[1] / 2;
      if (body.id === 'B') {
        const base = spec.bodies.find((b) => b.id === 'arc')!.position[0];
        const sign = m.arcSide === 'right' ? 1 : -1;
        rotation = sign * Math.atan2(Math.max(0, sign * (pos[0] - base)), m.radius - pos[1]);
      }
      return {
        pos: [
          pos[0] - half * Math.sin(rotation),
          pos[1] + half * Math.cos(rotation),
          pos[2],
        ] as typeof pos,
        rotation,
      };
    }
  }
  if (body.id !== 'm' || (body.kind !== 'ball' && body.kind !== 'block')) return { pos, rotation };
  if (m?.kind === 'belt_motion') {
    const belt = beltGeometry(m);
    rotation = pos[0] * belt.sign >= 0 ? belt.rotation : 0;
  } else if (m?.kind === 'free_wedge') {
    rotation = ((m.direction === 'right' ? -1 : 1) * m.angleDeg * Math.PI) / 180;
  } else if (m?.kind === 'free_plank' || m?.kind === 'relative_walk') {
    rotation = 0;
  } else if (m?.kind === 'straight_flight' && m.segments.length) {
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
