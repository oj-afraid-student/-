'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { PhysicsBodySpec, PhysicsSceneSpec, SimulationFrame } from './scene-spec';

import { displayPose, trackPoint } from './track-geometry';

type Framing = { target: [number, number, number]; width: number; height: number };
function CameraRig({ preset, framing }: { preset: 'iso' | 'front' | 'top'; framing: Framing }) {
  const { camera, size } = useThree();
  useEffect(() => {
    const {
      target: [x, y, z],
      width,
      height,
    } = framing;
    const distance = Math.max(
      1,
      height * 1.8,
      (width * 1.7 * size.height) / Math.max(1, size.width),
    );
    const direction = new THREE.Vector3(
      ...((preset === 'front' ? [0, 0, 1] : preset === 'top' ? [0, 1, 0.001] : [0.32, 0.32, 1]) as [
        number,
        number,
        number,
      ]),
    ).normalize();
    camera.position.set(x, y, z).addScaledVector(direction, distance);
    camera.lookAt(x, y, z);
  }, [camera, preset, framing, size.width, size.height]);
  return <OrbitControls makeDefault target={framing.target} />;
}

function ArcTrackMesh({
  body,
  base,
}: {
  body: Extract<PhysicsBodySpec, { kind: 'arc_track' }>;
  base: number;
}) {
  const { radius, facing, sweepDeg } = body;
  const depth = sweepDeg === undefined ? 1.2 : Math.min(0.65, radius * 0.55);
  const { geometry, rim } = useMemo(() => {
    const sign = facing === 'right' ? 1 : -1;
    const sweep = ((sweepDeg ?? 90) * Math.PI) / 180;

    const thickness = Math.min(0.14, radius * 0.075);
    const shape = new THREE.Shape();
    const rim: [number, number, number][] = [];
    for (let i = 0; i <= 80; i++) {
      const [x, y] = trackPoint(radius, (sweep * i) / 80, sign);
      if (i === 0) shape.moveTo(x, y + base);
      else shape.lineTo(x, y + base);
      rim.push([x, y + base, 0]);
    }
    if (sweepDeg === undefined) {
      shape.lineTo(-sign * (radius + thickness), radius + base);
      shape.lineTo(-sign * (radius + thickness), 0);
      shape.lineTo(0, 0);
    } else
      for (let i = 80; i >= 0; i--) {
        const [x, y] = trackPoint(radius + thickness, (sweep * i) / 80, sign);
        shape.lineTo(x, y + base - thickness);
      }
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geometry.translate(0, 0, -depth / 2);
    return { geometry, rim };
  }, [radius, facing, sweepDeg, depth, base]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group>
      <mesh geometry={geometry}>
        <meshStandardMaterial color="#367f8c" metalness={0.34} roughness={0.3} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[0, 0, (side * depth) / 2]}>
          <Line points={rim} color={side > 0 ? '#f8ca78' : '#80cbd0'} lineWidth={2} />
        </group>
      ))}
    </group>
  );
}

function InclineMesh({
  angleDeg,
  length,
  facing,
  color,
}: {
  angleDeg: number;
  length: number;
  facing: 'left' | 'right';
  color: string;
}) {
  const geometry = useMemo(() => {
    const rad = (angleDeg * Math.PI) / 180;
    const run = length * Math.cos(rad);
    const rise = length * Math.sin(rad);
    const dir = facing === 'right' ? 1 : -1;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(-dir * run, 0);
    shape.lineTo(-dir * run, rise);
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, { depth: 1.2, bevelEnabled: false });
    geom.translate(0, 0, -0.6);
    return geom;
  }, [angleDeg, length, facing]);

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color={color} roughness={0.55} />
    </mesh>
  );
}

function SpringHelix({
  p1,
  p2,
  radius,
}: {
  p1: [number, number, number];
  p2: [number, number, number];
  radius: number;
}) {
  const [x1, y1, z1] = p1;
  const [x2, y2, z2] = p2;
  const points = useMemo(() => {
    const start = new THREE.Vector3(x1, y1, z1);
    const end = new THREE.Vector3(x2, y2, z2);
    const diff = end.clone().sub(start);
    const dist = diff.length();
    if (dist < 0.05) {
      return [[x1, y1, z1] as [number, number, number], [x2, y2, z2] as [number, number, number]];
    }
    const axis = diff.normalize();
    const up = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(axis, up).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    const coils = 8;
    const samples = coils * 10 + 1;
    const pts: [number, number, number][] = [];
    for (let i = 0; i < samples; i++) {
      const s = i / (samples - 1);
      const t = s;
      const ang = s * coils * Math.PI * 2;
      const r = s > 0.05 && s < 0.95 ? radius : 0;
      const pt = start
        .clone()
        .addScaledVector(axis, dist * t)
        .addScaledVector(u, Math.cos(ang) * r)
        .addScaledVector(v, Math.sin(ang) * r);
      pts.push([pt.x, pt.y, pt.z]);
    }
    return pts;
  }, [x1, y1, z1, x2, y2, z2, radius]);

  return <Line points={points} color="#f59e0b" lineWidth={2.5} />;
}

// Project the physical anchor into this canvas' overlay. Labels keep one DOM node
// while playback updates, including when a student replaces the entire scene.
function BodyLabel({
  name,
  speed,
  height,
}: {
  name: string;
  speed: number | null;
  height: number;
}) {
  const { gl } = useThree();
  const anchor = useRef<THREE.Group>(null);
  const point = useMemo(() => new THREE.Vector3(), []);
  const elements = useRef<{ root: HTMLSpanElement; value: HTMLElement } | null>(null);
  useEffect(() => {
    const root = document.createElement('span'),
      value = document.createElement('b');
    root.className = 'physics-3d-label';
    root.append(document.createTextNode(name), value);
    gl.domElement.parentElement?.appendChild(root);
    elements.current = { root, value };
    return () => {
      elements.current = null;
      root.remove();
    };
  }, [gl, name]);
  useEffect(() => {
    const value = elements.current?.value;
    value?.replaceChildren(speed === null ? '' : ` ${speed.toFixed(2)} m/s`);
  }, [gl, name, speed]);
  useFrame(({ camera, size }) => {
    const root = elements.current?.root;
    if (!anchor.current || !root) return;
    anchor.current.getWorldPosition(point).project(camera);
    const x = ((point.x + 1) * size.width) / 2,
      y = ((1 - point.y) * size.height) / 2;
    root.toggleAttribute(
      'hidden',
      point.z < -1 || point.z > 1 || x < 0 || y < 0 || x > size.width || y > size.height,
    );
    root.style.setProperty('transform', `translate(${x}px,${y}px) translate(-50%,-50%)`);
  });
  return <group ref={anchor} position={[0, height, 0]} />;
}

function BodyObject({
  body,
  pos,
  vel,
  showVectors,
  showLabels,
  rotation,
  arcBase,
}: {
  rotation: number;
  arcBase: number;
  body: PhysicsBodySpec;
  pos: [number, number, number];
  vel: [number, number, number];
  showVectors: boolean;
  showLabels: boolean;
}) {
  const speed = Math.hypot(vel[0], vel[1], vel[2]);
  const vecEnd: [number, number, number] = [vel[0] * 0.25, vel[1] * 0.25, vel[2] * 0.25];
  const labelY =
    body.kind === 'ball'
      ? body.radius + 0.35
      : body.kind === 'block'
        ? body.size[1] / 2 + Math.min(0.35, Math.max(0.08, body.size[1]))
        : body.kind === 'arc_track'
          ? body.radius + 0.35
          : body.kind === 'plank'
            ? -0.02
            : 0.7;

  return (
    <group position={pos}>
      {body.kind === 'block' && (
        <mesh rotation={[0, 0, rotation]}>
          <boxGeometry args={body.size} />
          <meshStandardMaterial color={body.color} roughness={0.35} />
        </mesh>
      )}
      {body.kind === 'ball' && (
        <mesh>
          <sphereGeometry args={[body.radius, 28, 28]} />
          <meshStandardMaterial color={body.color} roughness={0.21} metalness={0.42} />
        </mesh>
      )}
      {body.kind === 'plank' && (
        <group>
          <mesh>
            <boxGeometry args={[body.length, body.thickness, body.depth]} />
            <meshStandardMaterial color={body.color} roughness={0.45} />
          </mesh>
          {body.wheeled &&
            [-body.length * 0.36, body.length * 0.36].map((wx) =>
              [-body.depth * 0.44, body.depth * 0.44].map((wz) => (
                <mesh
                  key={`${wx}-${wz}`}
                  position={[wx, -body.thickness * 0.5, wz]}
                  rotation={[Math.PI / 2, 0, 0]}
                >
                  <cylinderGeometry args={[0.16, 0.16, 0.14, 18]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.6} />
                </mesh>
              )),
            )}
        </group>
      )}
      {body.kind === 'arc_track' && <ArcTrackMesh body={body} base={arcBase} />}
      {body.kind === 'incline' && (
        <InclineMesh
          angleDeg={body.angleDeg}
          length={body.length}
          facing={body.facing}
          color={body.color}
        />
      )}
      {body.kind === 'conveyor' && (
        <mesh>
          <boxGeometry args={[body.length, 0.28, 1.2]} />
          <meshStandardMaterial color={body.color} roughness={0.6} />
        </mesh>
      )}
      {showVectors &&
        speed > 0.08 &&
        (body.kind === 'ball' || body.kind === 'block' || body.kind === 'plank') && (
          <group rotation={[0, 0, Math.atan2(vel[1], vel[0])]}>
            <Line
              points={[
                [0, 0, 0],
                [Math.hypot(...vecEnd), 0, 0],
              ]}
              color="#d7f8ff"
              lineWidth={2.5}
            />
            <mesh position={[Math.hypot(...vecEnd), 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
              <coneGeometry
                args={[Math.min(0.055, speed * 0.02), Math.min(0.15, speed * 0.05), 10]}
              />
              <meshBasicMaterial color="#d7f8ff" />
            </mesh>
          </group>
        )}
      {showLabels && (
        <BodyLabel
          name={body.label}
          height={labelY}
          speed={
            showVectors &&
            (((body.kind === 'ball' || body.kind === 'block') && !body.fixed) ||
              body.kind === 'plank' ||
              (body.kind === 'arc_track' && body.movable))
              ? speed
              : null
          }
        />
      )}
    </group>
  );
}

export default function PhysicsCanvas({
  spec,
  frames,
  frameIndex,
  cameraPreset,
  showVectors,
  showTrails,
  showLabels,
}: {
  spec: PhysicsSceneSpec;
  frames: SimulationFrame[];
  frameIndex: number;
  cameraPreset: 'iso' | 'front' | 'top';
  showVectors: boolean;
  showTrails: boolean;
  showLabels: boolean;
}) {
  const frame = frames[Math.min(frameIndex, Math.max(0, frames.length - 1))];

  // Draw finite bodies side by side when their ideal point coordinates coincide.
  const offsets = useMemo(
    () =>
      Object.fromEntries(
        spec.bodies.map((o, i) => [
          o.id,
          spec.mechanism?.kind === 'line_impacts' ? (i - (spec.bodies.length - 1) / 2) * 0.36 : 0,
        ]),
      ),
    [spec.bodies, spec.mechanism],
  );
  const trails = useMemo(() => {
    if (!showTrails || frames.length < 2) return [];
    const stride = Math.max(1, Math.floor(frames.length / 100));
    return spec.bodies
      .filter((b) => b.kind === 'ball' || b.kind === 'block')
      .map((b) => ({
        id: b.id,
        color: b.color,
        points: frames
          .filter((_, idx) => idx % stride === 0 || idx === frames.length - 1)
          .map((f) => {
            const [x, y, z] = displayPose(spec, b, f.bodies[b.id]?.pos ?? b.position).pos;
            return [x + offsets[b.id], y, z] as [number, number, number];
          }),
      }));
  }, [frames, showTrails, spec, offsets]);

  const framing = useMemo<Framing>(() => {
    if (!spec.mechanism || !frames.length) return { target: [0, 1, 0], width: 10, height: 5.5 };
    const xs: number[] = [],
      ys: number[] = [];
    for (const f of frames)
      for (const body of Object.values(f.bodies)) {
        xs.push(body.pos[0]);
        ys.push(body.pos[1]);
      }
    if (spec.mechanism.kind === 'motion_stages') {
      const plank = spec.bodies.find((b) => b.kind === 'plank');
      if (plank)
        for (const f of [frames[0], frames.at(-1)!]) {
          const x = f.bodies[plank.id].pos[0];
          xs.push(x - plank.length / 2, x + plank.length / 2);
        }
    }
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    return {
      target: [(minX + maxX) / 2, (minY + maxY) / 2, 0],
      width: maxX - minX + (spec.mechanism.kind === 'motion_stages' ? 0.45 : 2),
      height: maxY - minY + (spec.mechanism.kind === 'motion_stages' ? 0.55 : 1.8),
    };
  }, [spec.mechanism, spec.bodies, frames]);

  const floorCenter = spec.mechanism?.kind === 'force_graph' ? framing.target[0] : 0;
  const floorLength =
    spec.mechanism?.kind === 'force_graph'
      ? Math.max(spec.ground.length, framing.width + 2)
      : spec.ground.length;
  return (
    <Canvas camera={{ position: [4.5, 4.2, 10.5], fov: 40 }} dpr={[1, 2]}>
      <hemisphereLight args={['#ddfaff', '#344770', 1.35]} />
      <ambientLight intensity={0.75} />
      <directionalLight position={[8, 12, 8]} intensity={0.95} />
      <directionalLight position={[-6, 6, -4]} intensity={0.35} />
      <CameraRig preset={cameraPreset} framing={framing} />

      {/* Ground slab and grid */}
      <mesh position={[floorCenter, spec.ground.y - 0.08, 0]}>
        <boxGeometry args={[floorLength, 0.16, 4.2]} />
        <meshStandardMaterial color="#47647a" roughness={0.63} metalness={0.18} />
      </mesh>
      <Grid
        position={[floorCenter, spec.ground.y + 0.002, 0]}
        args={[floorLength, 4.2]}
        cellSize={1}
        cellColor="#496674"
        sectionSize={5}
        sectionColor="#83aaa9"
      />

      {/* Friction zones */}
      {spec.ground.frictionZones.map((zone, idx) => (
        <mesh key={idx} position={[(zone.minX + zone.maxX) / 2, spec.ground.y + 0.015, 0]}>
          <boxGeometry args={[Math.max(0.2, zone.maxX - zone.minX), 0.03, 3.6]} />
          <meshStandardMaterial color={zone.mu > 0 ? '#fbbf24' : '#bae6fd'} roughness={0.7} />
        </mesh>
      ))}

      {/* Walls */}
      {spec.walls.map((w) => (
        <mesh
          key={w.id}
          position={[
            w.x +
              (spec.mechanism?.kind === 'line_impacts'
                ? spec.bodies.length * 0.18 + w.thickness / 2
                : 0),
            spec.ground.y + w.height / 2,
            0,
          ]}
        >
          <boxGeometry args={[w.thickness, w.height, 1.6]} />
          <meshStandardMaterial color="#64748b" roughness={0.5} />
        </mesh>
      ))}

      {/* Bodies */}
      {frame &&
        spec.bodies.map((b) => {
          const st = frame.bodies[b.id];
          const { pos, rotation } = displayPose(spec, b, st ? st.pos : b.position);
          const vel = st
            ? st.vel
            : 'velocity' in b
              ? b.velocity
              : ([0, 0, 0] as [number, number, number]);
          return (
            <BodyObject
              key={b.id}
              body={b}
              rotation={rotation}
              arcBase={spec.mechanism?.kind === 'arc_stick_belt' ? 0.14 : 0}
              pos={[pos[0] + offsets[b.id], pos[1], pos[2]]}
              vel={vel}
              showVectors={showVectors}
              showLabels={showLabels}
            />
          );
        })}

      {frame &&
        spec.connectors.map((c) => {
          if (c.kind !== 'rod') return null;
          const a = frame.bodies[c.bodyA],
            b = frame.bodies[c.bodyB];
          return a && b ? (
            <Line key={c.id} points={[a.pos, b.pos]} color="#9daecf" lineWidth={4} />
          ) : null;
        })}
      {/* Springs */}
      {frame &&
        spec.connectors
          .filter((c) => c.kind === 'spring')
          .map((c) => {
            const a = frame.bodies[c.bodyA];
            const b = frame.bodies[c.bodyB];
            if (!a || !b) return null;
            const block = spec.bodies.find((body) => body.id === c.bodyB);
            const crossSection =
              block?.kind === 'block'
                ? block.size[spec.mechanism?.kind === 'vertical_spring_impact' ? 2 : 1]
                : 0.35;
            const radius = Math.min(0.14, crossSection * 0.4);
            return <SpringHelix key={c.id} p1={a.pos} p2={b.pos} radius={radius} />;
          })}

      {/* Trajectory trails */}
      {trails.map((tr) =>
        tr.points.length >= 2 ? (
          <Line
            key={tr.id}
            points={tr.points}
            color={tr.color}
            lineWidth={1.6}
            dashed
            dashSize={0.18}
            gapSize={0.1}
          />
        ) : null,
      )}
    </Canvas>
  );
}
