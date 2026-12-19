'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { PhysicsBodySpec, PhysicsSceneSpec, SimulationFrame } from './scene-spec';

import { transferSpring } from './arc-transfer';
import { beltGeometry, beltTimeline } from './belt-motion';
import type { ArcPlank, Belt, ReturnBelt } from './transport-schema';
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
  startDeg = 0,
  depth: trackDepth,
}: {
  body: Pick<Extract<PhysicsBodySpec, { kind: 'arc_track' }>, 'radius' | 'facing' | 'sweepDeg'>;
  base: number;
  startDeg?: number;
  depth?: number;
}) {
  const { radius, facing, sweepDeg } = body;
  const depth = trackDepth ?? (sweepDeg === undefined ? 1.2 : Math.min(0.65, radius * 0.55));
  const { geometry, rim } = useMemo(() => {
    const sign = facing === 'right' ? 1 : -1;
    const start = (startDeg * Math.PI) / 180;
    const sweep = ((sweepDeg ?? 90) * Math.PI) / 180 - start;

    const thickness = Math.min(0.14, radius * 0.075);
    const shape = new THREE.Shape();
    const rim: [number, number, number][] = [];
    for (let i = 0; i <= 80; i++) {
      const [x, y] = trackPoint(radius, start + (sweep * i) / 80, sign);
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
        const [x, y] = trackPoint(radius + thickness, start + (sweep * i) / 80, sign);
        shape.lineTo(x, y + base - thickness);
      }
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geometry.translate(0, 0, -depth / 2);
    return { geometry, rim };
  }, [radius, facing, sweepDeg, depth, base, startDeg]);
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

function Conveyor({ model, time }: { model: Belt | ReturnBelt; time: number }) {
  const { sign, rotation } =
    model.kind === 'return_belt' ? { sign: -1, rotation: 0 } : beltGeometry(model);
  const { length } = model;
  const travel = sign * model.beltSpeed * time;
  const radius = Math.min(0.16, length / 5);
  const count = Math.min(48, Math.max(3, Math.round(length / 0.55)));
  const spacing = length / count;
  const offset = ((travel % spacing) + spacing) % spacing;
  return (
    <group rotation={[0, 0, rotation]} position={[0, 0, 0]}>
      <mesh position={[0, -radius, 0]}>
        <boxGeometry args={[length, 2 * radius, 0.84]} />
        <meshStandardMaterial color="#226874" />
      </mesh>
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[(side * length) / 2, -radius, 0]}
          rotation={[0, 0, -travel / radius]}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[radius, radius, 0.88, 24]} />
            <meshStandardMaterial color="#75bfca" metalness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0.45]}>
            <boxGeometry args={[1.45 * radius, 0.04, 0.025]} />
            <meshStandardMaterial color="#1f4155" />
          </mesh>
        </group>
      ))}
      {Array.from({ length: count }, (_, i) => (
        <mesh key={i} position={[-length / 2 + i * spacing + offset, 0.004, 0]}>
          <boxGeometry args={[0.036, 0.012, 0.84]} />
          <meshStandardMaterial color="#b2e5d7" />
        </mesh>
      ))}
    </group>
  );
}

function GenericConveyor({
  length,
  speed,
  time,
  color,
}: {
  length: number;
  speed: number;
  time: number;
  color: string;
}) {
  const radius = 0.14;
  const travel = speed * time;
  const count = Math.min(48, Math.max(4, Math.round(length / 0.5)));
  const spacing = length / count;
  const offset = ((travel % spacing) + spacing) % spacing;
  const bottomOffset = ((-travel % spacing) + spacing) % spacing;
  return (
    <group>
      <mesh>
        <boxGeometry args={[length, 2 * radius, 0.96]} />
        <meshStandardMaterial color={color || '#226874'} roughness={0.55} />
      </mesh>
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[(side * length) / 2, 0, 0]}
          rotation={[0, 0, -travel / radius]}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[radius, radius, 1.02, 24]} />
            <meshStandardMaterial color="#75bfca" metalness={0.35} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0, 0.52]}>
            <boxGeometry args={[1.5 * radius, 0.036, 0.025]} />
            <meshStandardMaterial color="#1f4155" />
          </mesh>
        </group>
      ))}
      {Array.from({ length: count }, (_, i) => (
        <group key={i}>
          <mesh position={[-length / 2 + i * spacing + offset, radius + 0.005, 0]}>
            <boxGeometry args={[0.04, 0.012, 0.96]} />
            <meshStandardMaterial color="#b2e5d7" />
          </mesh>
          <mesh position={[-length / 2 + i * spacing + bottomOffset, -radius - 0.005, 0]}>
            <boxGeometry args={[0.04, 0.012, 0.96]} />
            <meshStandardMaterial color="#7da8a1" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

const wheelRadius = (length: number) => Math.min(0.16, length * 0.11);
function ArcPlankExtras({
  model,
  board,
  frame,
  labels,
}: {
  model: ArcPlank;
  board: Extract<PhysicsBodySpec, { kind: 'plank' }>;
  frame: SimulationFrame;
  labels: boolean;
}) {
  const { radius: r, bc, cd } = model;
  const { geometry, edge } = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-r, 0);
    const edge: [number, number, number][] = [];
    for (let i = 0; i <= 64; i++) {
      const [x, y] = trackPoint(r, ((1 - i / 64) * Math.PI) / 2, 1);
      shape.lineTo(x, y);
      edge.push([x, y, board.depth / 2]);
    }
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: board.depth, bevelEnabled: false });
    geometry.translate(0, 0, -board.depth / 2);
    return { geometry, edge };
  }, [r, board.depth]);
  const B = frame.bodies.board.pos[0] - board.length / 2 + r;
  const D = bc + cd;
  const wall = board.length - r - r * 0.08;
  const block = Math.min(r * 0.14, bc * 0.18, cd * 0.18);
  const tip = Math.max(D, frame.bodies.Q.pos[0] - B) + block;
  return (
    <group position={[B, 0, 0]}>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={board.color} />
      </mesh>
      <Line points={edge} color="#ffc76b" lineWidth={2} />
      <mesh position={[wall + r * 0.04, 0.135 * r, 0]}>
        <boxGeometry args={[0.08 * r, 0.27 * r, board.depth]} />
        <meshStandardMaterial color="#bf844d" />
      </mesh>
      <mesh position={[bc + cd / 2, 0, 0]}>
        <boxGeometry args={[cd, 0.042 * r, board.depth + 0.01]} />
        <meshStandardMaterial color="#ffbb49" roughness={1} />
      </mesh>
      {Array.from({ length: 16 }, (_, i) => (
        <mesh key={i} position={[bc + ((i + 0.5) * cd) / 16, 0, 0]} rotation={[0, 0, -0.32]}>
          <boxGeometry args={[cd / 60, 0.04 * r, board.depth + 0.014]} />
          <meshStandardMaterial color="#905330" />
        </mesh>
      ))}
      <SpringHelix p1={[tip, block / 2, 0]} p2={[wall, block / 2, 0]} radius={0.38 * block} />
      {labels && (
        <>
          {(
            [
              ['A', -r - 0.14 * r, r],
              ['B', 0, -board.thickness - 0.15 * r],
              ['C', bc, -board.thickness - 0.15 * r],
              ['D', D, -board.thickness - 0.15 * r],
            ] as const
          ).map(([letter, x, y]) => (
            <group key={letter} position={[x, y, 0]}>
              <BodyLabel name={letter} height={0} speed={null} />
            </group>
          ))}
        </>
      )}
    </group>
  );
}

function BodyObject({
  shortLabel = false,
  labelOffset,
  vectorScale = 0.25,
  belt,
  time,
  body,
  pos,
  vel,
  showVectors,
  showLabels,
  rotation,
  arcBase,
  baffle,
  plankBumperTipLocalX,
}: {
  shortLabel?: boolean;
  labelOffset?: [number, number];
  vectorScale?: number;
  belt?: Belt | ReturnBelt;
  time: number;
  rotation: number;
  arcBase: number;
  baffle?: 'left' | 'right';
  plankBumperTipLocalX?: number;
  body: PhysicsBodySpec;
  pos: [number, number, number];
  vel: [number, number, number];
  showVectors: boolean;
  showLabels: boolean;
}) {
  const speed = Math.hypot(vel[0], vel[1], vel[2]);
  const vectorLength = speed * vectorScale;
  const wheel = body.kind === 'plank' ? wheelRadius(body.length) : 0;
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
        <group rotation={[0, 0, rotation]}>
          <mesh>
            <boxGeometry args={[body.length, body.thickness, body.depth]} />
            <meshStandardMaterial color={body.color} roughness={0.45} />
          </mesh>
          {(() => {
            const side = body.baffle ?? baffle;
            if (!side) return null;
            const bThick = body.baffleThickness ?? 0.18;
            const bHeight = body.baffleHeight ?? 0.62;
            const ends =
              side === 'both'
                ? ([-1, 1] as const)
                : side === 'right'
                  ? ([1] as const)
                  : ([-1] as const);
            return ends.map((dir) => (
              <mesh
                key={dir}
                position={[
                  dir * (body.length / 2 - bThick / 2),
                  body.thickness / 2 + bHeight / 2,
                  0,
                ]}
              >
                <boxGeometry args={[bThick, bHeight, body.depth]} />
                <meshStandardMaterial color="#1f8aa5" roughness={0.38} />
              </mesh>
            ));
          })()}
          {body.topFrictionZones?.map((z, idx) => {
            const clampedMin = Math.max(0, Math.min(body.length, z.minLocalX));
            const clampedMax = Math.max(clampedMin, Math.min(body.length, z.maxLocalX));
            const segLen = clampedMax - clampedMin;
            if (segLen <= 0.02) return null;
            const localCenter = -body.length / 2 + (clampedMin + clampedMax) / 2;
            return (
              <mesh key={idx} position={[localCenter, body.thickness / 2 + 0.008, 0]}>
                <boxGeometry args={[segLen, 0.016, body.depth + 0.01]} />
                <meshStandardMaterial
                  color={z.mu > 0 ? '#f59e0b' : '#7dd3fc'}
                  roughness={z.mu > 0 ? 0.9 : 0.25}
                />
              </mesh>
            );
          })}
          {body.springBumper &&
            (() => {
              const bumper = body.springBumper;
              const side = body.baffle ?? baffle;
              const bThick = side ? (body.baffleThickness ?? 0.18) : 0;
              const wallLocalX =
                bumper.side === 'right'
                  ? body.length / 2 - (side === 'right' || side === 'both' ? bThick : 0)
                  : -body.length / 2 + (side === 'left' || side === 'both' ? bThick : 0);
              const defaultTip =
                bumper.side === 'right'
                  ? wallLocalX - bumper.restLength
                  : wallLocalX + bumper.restLength;
              const tipLocalX = plankBumperTipLocalX ?? defaultTip;
              const springY = body.thickness / 2 + 0.16;
              return (
                <SpringHelix
                  p1={[wallLocalX, springY, 0]}
                  p2={[tipLocalX, springY, 0]}
                  radius={0.11}
                />
              );
            })()}
          {body.wheeled &&
            !body.fixed &&
            [-body.length * 0.36, body.length * 0.36].map((wx) =>
              [-body.depth * 0.44, body.depth * 0.44].map((wz) => (
                <mesh
                  key={`${wx}-${wz}`}
                  position={[wx, -body.thickness * 0.5, wz]}
                  rotation={[Math.PI / 2, 0, 0]}
                >
                  <cylinderGeometry args={[wheel, wheel, Math.min(0.14, wheel), 18]} />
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
      {body.kind === 'conveyor' &&
        (belt ? (
          <Conveyor model={belt} time={time} />
        ) : (
          <GenericConveyor length={body.length} speed={body.speed} time={time} color={body.color} />
        ))}
      {showVectors &&
        speed > 0.08 &&
        (body.kind === 'ball' || body.kind === 'block' || body.kind === 'plank') && (
          <group rotation={[0, 0, Math.atan2(vel[1], vel[0])]}>
            <Line
              points={[
                [0, 0, 0],
                [vectorLength, 0, 0],
              ]}
              color="#d7f8ff"
              lineWidth={2.5}
            />
            <mesh position={[vectorLength, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
              <coneGeometry
                args={[
                  Math.min(0.055, vectorLength * 0.08),
                  Math.min(0.15, vectorLength * 0.2),
                  10,
                ]}
              />
              <meshBasicMaterial color="#d7f8ff" />
            </mesh>
          </group>
        )}
      {showLabels && (
        <group position={labelOffset ? [labelOffset[0], labelOffset[1] - labelY, 0] : undefined}>
          <BodyLabel
            name={body.label}
            height={belt && body.kind === 'conveyor' ? -0.8 : labelY}
            speed={
              showVectors &&
              !shortLabel &&
              (((body.kind === 'ball' || body.kind === 'block') && !body.fixed) ||
                body.kind === 'plank' ||
                (body.kind === 'arc_track' && body.movable))
                ? speed
                : null
            }
          />
        </group>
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
      .filter((b) => (b.kind === 'ball' || b.kind === 'block') && !b.fixed)
      .map((b) => ({
        id: b.id,
        color: b.color,
        points: frames
          .filter((f, idx) => f.bodies[b.id] && (idx % stride === 0 || idx === frames.length - 1))
          .map((f) => {
            const [x, y, z] = displayPose(spec, b, f.bodies[b.id]?.pos ?? b.position).pos;
            return [x + offsets[b.id], y, z] as [number, number, number];
          }),
      }));
  }, [frames, showTrails, spec, offsets]);

  const transfer = spec.mechanism?.kind === 'arc_transfer' ? spec.mechanism : undefined;
  const launcher = useMemo(() => {
    const ball = transfer?.spring && spec.bodies.find((b) => b.kind === 'ball');
    if (!ball) return;
    const sign = transfer.direction === 'left' ? -1 : 1;
    return { ball, sign, ...transferSpring(transfer.radius, sign, ball.position[0], ball.radius) };
  }, [transfer, spec.bodies]);

  const framing = useMemo<Framing>(() => {
    if (!frames.length) return { target: [0, 1, 0], width: 10, height: 5.5 };
    if (!spec.mechanism) {
      const xs: number[] = [];
      const ys: number[] = [spec.ground.y, spec.ground.y + 1.4];
      const sampleFrames = [
        frames[0],
        frames[Math.floor(frames.length / 2)],
        frames[frames.length - 1],
      ];
      for (const f of sampleFrames) {
        for (const b of spec.bodies) {
          const st = f.bodies[b.id];
          const [bx, by] = st ? st.pos : b.position;
          if (b.kind === 'plank' || b.kind === 'conveyor') {
            xs.push(bx - b.length / 2, bx + b.length / 2);
            ys.push(by - 0.4, by + 0.9);
          } else if (b.kind === 'incline') {
            const rad = (b.angleDeg * Math.PI) / 180;
            const run = b.length * Math.cos(rad);
            const rise = b.length * Math.sin(rad);
            xs.push(bx, bx + (b.facing === 'right' ? -run : run));
            ys.push(by, by + rise + 0.5);
          } else if (b.kind === 'arc_track') {
            xs.push(bx - b.radius, bx + b.radius);
            ys.push(by, by + b.radius + 0.5);
          } else {
            xs.push(bx - 0.5, bx + 0.5);
            ys.push(by - 0.5, by + 0.8);
          }
        }
      }
      if (!xs.length) return { target: [0, 1, 0], width: 10, height: 5.5 };
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      return {
        target: [(minX + maxX) / 2, (minY + maxY) / 2, 0],
        width: Math.max(6, maxX - minX + 1.8),
        height: Math.max(3.6, maxY - minY + 1.4),
      };
    }
    const xs: number[] = [],
      ys: number[] = [];
    for (const f of frames)
      for (const body of Object.values(f.bodies)) {
        xs.push(body.pos[0]);
        ys.push(body.pos[1]);
      }
    if (spec.mechanism.kind === 'string_pendulum')
      ys.push(-0.32, 0.4 + Math.max(spec.mechanism.length, spec.mechanism.hit?.cart?.radius ?? 0));
    if (spec.mechanism.kind === 'belt_motion') {
      const { dx, dy } = beltGeometry(spec.mechanism);
      xs.push(0, dx * spec.mechanism.length);
      ys.push(0, dy * spec.mechanism.length);
    }
    if (
      [
        'motion_stages',
        'string_pendulum',
        'wall_board',
        'spring_cart_arc',
        'relative_walk',
        'free_plank',
      ].includes(spec.mechanism.kind)
    ) {
      const plank = spec.bodies.find((b) => b.kind === 'plank');
      if (plank)
        for (const f of [frames[0], frames.at(-1)!]) {
          const x = f.bodies[plank.id].pos[0];
          xs.push(x - plank.length / 2, x + plank.length / 2);
        }
    }
    if (spec.mechanism.kind === 'arc_plank_spring') {
      const r = spec.mechanism.radius;
      const plank = spec.bodies.find((b) => b.kind === 'plank')!;
      for (const f of frames) {
        const x = f.bodies.board.pos[0];
        xs.push(x - plank.length / 2, x + plank.length / 2);
      }
      ys.push(-plank.thickness - 0.35 * r, r + spec.mechanism.drop + 0.45 * r);
      const left = Math.min(...xs),
        right = Math.max(...xs),
        low = Math.min(...ys),
        high = Math.max(...ys);
      return {
        target: [(left + right) / 2, (low + high) / 2, 0],
        width: right - left + 0.75 * r,
        height: high - low + 0.3 * r,
      };
    }
    if (transfer) {
      const r = transfer.radius,
        sign = transfer.direction === 'left' ? -1 : 1;
      if (launcher) xs.push(launcher.wallX - sign * launcher.ball.radius);
      for (const f of [frames[0], frames.at(-1)!]) xs.push(f.bodies.C.pos[0] + sign * 1.18 * r);
      const left = Math.min(...xs),
        right = Math.max(...xs);
      return {
        target: [(left + right) / 2, 0.52 * r, 0],
        width: right - left + 0.5 * r,
        height: 1.65 * r,
      };
    }
    const compact =
      spec.mechanism.kind === 'flight_arc_impact' ||
      spec.mechanism.kind === 'string_pendulum' ||
      spec.mechanism.kind === 'motion_stages' ||
      spec.mechanism.kind === 'spring_cart_arc' ||
      spec.mechanism.kind === 'return_belt';
    if (spec.mechanism.kind === 'return_belt') ys.push(-0.32);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    return {
      target: [(minX + maxX) / 2, (minY + maxY) / 2, 0],
      width: maxX - minX + (compact ? 0.45 : 2),
      height: maxY - minY + (compact ? 0.55 : 1.8),
    };
  }, [spec.mechanism, spec.bodies, spec.ground.y, frames, transfer, launcher]);

  const belt = spec.mechanism?.kind === 'belt_motion' ? spec.mechanism : undefined;
  const flight = spec.mechanism?.kind === 'flight_arc_impact' ? spec.mechanism : undefined;
  const split = spec.mechanism?.kind === 'spring_cart_arc' ? spec.mechanism : undefined;
  const wall = spec.mechanism?.kind === 'wall_board';
  const returning = spec.mechanism?.kind === 'return_belt' ? spec.mechanism : undefined;
  const curved = spec.mechanism?.kind === 'arc_plank_spring' ? spec.mechanism : undefined;
  const joined =
    curved &&
    frame?.bodies.P &&
    frame?.bodies.Q &&
    Math.abs(frame.bodies.P.pos[0] - frame.bodies.Q.pos[0]) < 0.1 * curved.radius;
  const swing = spec.mechanism?.kind === 'string_pendulum' ? spec.mechanism : undefined;
  const rail = swing?.hit?.cart;
  const direction = swing?.direction === 'left' ? -1 : 1;
  const cart = (rail || curved || split || wall) && spec.bodies.find((b) => b.kind === 'plank');
  const centerFloor =
    !spec.mechanism ||
    transfer ||
    swing ||
    curved ||
    split ||
    wall ||
    returning ||
    spec.mechanism?.kind === 'force_graph' ||
    belt ||
    spec.mechanism?.kind === 'free_plank' ||
    spec.mechanism?.kind === 'free_wedge';
  const floorCenter = flight
    ? ((flight.direction === 'right' ? -1 : 1) * spec.ground.length) / 2
    : centerFloor
      ? framing.target[0]
      : 0;
  const platform = flight && spec.bodies.find((b) => b.kind === 'block');
  const side = flight?.direction === 'left' ? -1 : 1;
  const takeoff = platform ? platform.position[0] - (side * platform.size[0]) / 2 : 0;
  const transport = useMemo(() => belt && beltTimeline(belt), [belt]);
  const slider = spec.bodies.find((b) => b.id === 'm');
  const anchor = spec.bodies.find((b) => b.id === 'anchor');
  let spring = null;
  if (launcher && frame) {
    const {
      wallX,
      tipX,
      sign,
      ball: { id, radius: size },
    } = launcher;
    const tip = sign * Math.min(sign * tipX, sign * frame.bodies[id].pos[0] - size);
    spring = (
      <group>
        <mesh position={[wallX - (sign * size) / 2, 2 * size, 0]}>
          <boxGeometry args={[size, 4 * size, 4 * size]} />
          <meshStandardMaterial color="#7793ab" />
        </mesh>
        <SpringHelix p1={[wallX, size, 0]} p2={[tip, size, 0]} radius={size * 0.72} />
      </group>
    );
  }
  if (transport && anchor && slider && frame?.bodies.m) {
    const half =
      slider.kind === 'block' ? slider.size[1] / 2 : slider.kind === 'ball' ? slider.radius : 0;
    const { sign, run } = transport;
    // Stop the spring at natural length even after the block has left the rail.
    const tip = sign * Math.min(-run, frame.bodies.m.pos[0] * sign);
    spring = (
      <SpringHelix
        p1={[anchor.position[0], half, 0]}
        p2={[tip - sign * half, half, 0]}
        radius={half * 0.7}
      />
    );
  }
  if (split && frame && (frame.springPe ?? 0) > 1e-8) {
    const a = spec.bodies.find((b) => b.id === 'A');
    if (a?.kind === 'block') {
      const half = a.size[1] / 2;
      const offset = split.arcSide === 'right' ? half : -half;
      spring = (
        <SpringHelix
          p1={[frame.bodies.A.pos[0] + offset, half, 0]}
          p2={[frame.bodies.B.pos[0] - offset, half, 0]}
          radius={half * 0.65}
        />
      );
    }
  }
  // Coordinates describe the upper belt surface. Leave space underneath for
  // the rollers, and draw a separate landing platform at the specified height.
  const floorY = cart
    ? -cart.thickness - (cart.wheeled ? wheelRadius(cart.length) : 0)
    : returning
      ? -0.36
      : belt && transport
        ? Math.min(spec.ground.y, Math.min(0, transport.dy * belt.length) - 0.36)
        : spec.ground.y;
  const floorLength = centerFloor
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
      <mesh position={[floorCenter, floorY - 0.08, 0]}>
        <boxGeometry args={[floorLength, 0.16, flight ? 0.52 : 4.2]} />
        <meshStandardMaterial color="#47647a" roughness={0.63} metalness={0.18} />
      </mesh>
      <Grid
        position={[floorCenter, floorY + 0.002, 0]}
        args={[floorLength, flight ? 0.52 : 4.2]}
        cellSize={1}
        cellColor="#496674"
        sectionSize={5}
        sectionColor="#83aaa9"
      />

      {flight && showLabels && (
        <group position={[takeoff, 0.01, 0]}>
          <Line
            points={[
              [0, flight.height, 0],
              [0, 0, 0],
              [-side * flight.distance, 0, 0],
            ]}
            color="#9bbec8"
            dashed
            dashSize={flight.height * 0.048}
            gapSize={flight.height * 0.03}
            lineWidth={1.5}
          />
          <group position={[side * flight.height * 0.14, 0, 0]}>
            <BodyLabel
              name={'h = ' + flight.height + ' m'}
              speed={null}
              height={flight.height * 0.5}
            />
          </group>
          <group position={[(-side * flight.distance) / 2, 0, 0]}>
            <BodyLabel
              name={'x = ' + flight.distance + ' m'}
              speed={null}
              height={-0.14 * flight.height}
            />
          </group>
        </group>
      )}
      {belt &&
        transport &&
        transport.duration > transport.exit &&
        belt.landingDrop !== 'preview' &&
        floorY < spec.ground.y && (
          <mesh
            position={[
              transport.dx * belt.length + (transport.sign * floorLength) / 2,
              (spec.ground.y + floorY) / 2,
              0,
            ]}
          >
            <boxGeometry args={[floorLength, spec.ground.y - floorY, 4.2]} />
            <meshStandardMaterial color="#47647a" />
          </mesh>
        )}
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

      {spring}
      {rail && frame?.bodies.cart && (
        <group
          position={[
            frame.bodies.cart.pos[0] + (direction * (rail.distance - rail.radius)) / 2,
            0,
            0,
          ]}
        >
          {rail.radius > 0 && (
            <ArcTrackMesh
              base={0}
              body={{
                radius: rail.radius,
                facing: direction === 1 ? 'left' : 'right',
                sweepDeg: 90,
              }}
            />
          )}
          <mesh position={[(-direction * rail.distance) / 2, 0, 0]}>
            <boxGeometry args={[rail.distance, 0.015, 0.66]} />
            <meshStandardMaterial color={rail.friction ? '#e7ab54' : '#88d8dd'} />
          </mesh>
        </group>
      )}
      {curved && cart && frame && (
        <ArcPlankExtras model={curved} board={cart} frame={frame} labels={showLabels} />
      )}
      {split && showLabels && frame?.bodies.arc && (
        <group position={[frame.bodies.arc.pos[0], split.radius, 0]}>
          <Line
            points={[
              [0, 0, 0],
              [
                ((split.arcSide === 'right' ? 1 : -1) * split.radius) / Math.SQRT2,
                split.radius / Math.SQRT2,
                0,
              ],
            ]}
            color="#b9e0ec"
            lineWidth={1.2}
            dashed
            dashSize={split.radius * 0.08}
            gapSize={split.radius * 0.05}
          />
          <BodyLabel
            name={'R = ' + split.radius + ' m'}
            height={-split.radius * 0.09}
            speed={null}
          />
        </group>
      )}
      {/* Bodies */}
      {frame &&
        spec.bodies.map((b) => {
          const st = frame.bodies[b.id];
          if (transfer && b.kind === 'arc_track') {
            const ball = spec.bodies.find((o) => o.kind === 'ball');
            const r = b.radius + (ball?.radius ?? 0);
            const sign = transfer.direction === 'right' ? 1 : -1;
            return (
              <group key={b.id} position={st.pos}>
                <ArcTrackMesh body={{ ...b, radius: r }} depth={r * 0.32} base={0} />
                {showLabels && (
                  <>
                    <group position={[sign * r * 0.85, 0, 0]}>
                      <BodyLabel
                        name="C"
                        height={0.18 * r}
                        speed={showVectors ? Math.abs(st.vel[0]) : null}
                      />
                    </group>
                    <Line
                      points={[
                        [0, 0, 0],
                        [0, r, 0],
                        [sign * r, r, 0],
                      ]}
                      color="#84e4ed"
                      dashed
                      dashSize={r * 0.055}
                      gapSize={r * 0.04}
                      lineWidth={1.4}
                    />
                    <BodyLabel name={'R = ' + b.radius + ' m'} height={r * 0.66} speed={null} />
                  </>
                )}
              </group>
            );
          }
          if (flight && b.kind === 'arc_track') {
            // Draw the guide outside the ball centreline. D lies before the lowest point.
            const ball = spec.bodies.find((body) => body.kind === 'ball');
            const pad = ball?.radius ?? 0;
            const r = b.radius + pad,
              q = (flight.angleDeg * Math.PI) / 180;
            const dx = (flight.direction === 'right' ? -1 : 1) * r * Math.sin(q),
              dy = r * (1 - Math.cos(q));
            return (
              <group key={b.id} position={b.position}>
                <ArcTrackMesh body={{ ...b, radius: r }} base={0} startDeg={-flight.angleDeg} />
                {showLabels && (
                  <>
                    <Line
                      points={[
                        [0, 0, 0],
                        [0, 2 * r, 0],
                      ]}
                      color="#72cacd"
                      dashed
                      dashSize={r * 0.09}
                      gapSize={r * 0.06}
                      lineWidth={1.5}
                    />
                    <Line
                      points={[
                        [0, r, 0],
                        [dx, dy, 0],
                      ]}
                      color="#72cacd"
                      dashed
                      dashSize={r * 0.09}
                      gapSize={r * 0.06}
                      lineWidth={1.5}
                    />
                    <group position={[-side * 0.27 * r, 0, 0]}>
                      <BodyLabel name="C" height={2 * r + 2 * pad} speed={null} />
                    </group>
                    <group position={[-side * 0.56 * r * Math.sin(q / 2), 0, 0]}>
                      <BodyLabel
                        name={flight.angleDeg + '°'}
                        height={r * (1 - 0.56 * Math.cos(q / 2))}
                        speed={null}
                      />
                    </group>
                    <BodyLabel name="O" height={r} speed={null} />
                    <group position={[dx, dy, 0]}>
                      <BodyLabel name="D" height={-0.19 * r} speed={null} />
                    </group>
                  </>
                )}
              </group>
            );
          }
          if (swing && b.id === 'bob' && !st) return null;
          const { pos, rotation } = displayPose(spec, b, st ? st.pos : b.position);
          const vel = st
            ? st.vel
            : 'velocity' in b
              ? b.velocity
              : ([0, 0, 0] as [number, number, number]);
          let plankBumperTipLocalX: number | undefined;
          if (b.kind === 'plank' && b.springBumper && frame) {
            const bumper = b.springBumper;
            const side = b.baffle;
            const bThick = side ? (b.baffleThickness ?? 0.18) : 0;
            const wallLocalX =
              bumper.side === 'right'
                ? b.length / 2 - (side === 'right' || side === 'both' ? bThick : 0)
                : -b.length / 2 + (side === 'left' || side === 'both' ? bThick : 0);
            let tip =
              bumper.side === 'right'
                ? wallLocalX - bumper.restLength
                : wallLocalX + bumper.restLength;
            for (const other of spec.bodies) {
              if (other.kind !== 'block' && other.kind !== 'ball') continue;
              if (other.fixed) continue;
              const ost = frame.bodies[other.id];
              if (!ost) continue;
              const halfW = other.kind === 'block' ? other.size[0] / 2 : other.radius;
              const halfH = other.kind === 'block' ? other.size[1] / 2 : other.radius;
              const localX = ost.pos[0] - pos[0];
              if (
                Math.abs(localX) <= b.length / 2 + 0.05 &&
                Math.abs(ost.pos[1] - halfH - (pos[1] + b.thickness / 2)) < 0.25
              ) {
                if (bumper.side === 'right') {
                  tip = Math.max(tip, Math.min(wallLocalX - 0.08, localX + halfW));
                } else {
                  tip = Math.min(tip, Math.max(wallLocalX + 0.08, localX - halfW));
                }
              }
            }
            plankBumperTipLocalX = tip;
          }
          return (
            <BodyObject
              key={b.id}
              body={joined && b.id === 'Q' ? { ...b, label: 'P + Q' } : b}
              belt={belt ?? returning}
              time={frame.t}
              rotation={rotation}
              plankBumperTipLocalX={plankBumperTipLocalX}
              baffle={
                spec.mechanism?.kind === 'incline_collision' &&
                spec.mechanism.onBoard &&
                b.kind === 'plank'
                  ? spec.mechanism.facing
                  : undefined
              }
              arcBase={spec.mechanism?.kind === 'arc_stick_belt' ? 0.14 : 0}
              pos={[pos[0] + offsets[b.id], pos[1], pos[2]]}
              vel={vel}
              showVectors={showVectors && !(joined && b.id === 'P')}
              labelOffset={
                transfer && b.kind === 'ball'
                  ? [
                      (b.id === 'A' ? -1 : 1) *
                        (transfer.direction === 'right' ? 1 : -1) *
                        b.radius,
                      3 * b.radius,
                    ]
                  : flight && b.kind === 'ball'
                    ? [side * (b.id === 'A' ? -1 : 1) * b.radius, 3.5 * b.radius]
                    : undefined
              }
              shortLabel={
                !!transfer ||
                !!flight ||
                !!swing ||
                !!curved ||
                (!!split && b.kind === 'block' && (frame.springPe ?? 0) > 0) ||
                ((wall || !!returning) &&
                  ['A', 'B'].includes(b.id) &&
                  Math.abs((frame.bodies.A?.pos[0] ?? Infinity) - frame.bodies.B.pos[0]) <
                    framing.width * 0.18)
              }
              vectorScale={
                transfer
                  ? 0.28 * Math.sqrt(transfer.radius / transfer.gravity)
                  : flight
                    ? 0.45 * Math.sqrt(flight.radius / flight.gravity)
                    : swing
                      ? 0.1
                      : curved
                        ? 0.33 * Math.sqrt(curved.radius / curved.gravity)
                        : returning
                          ? 0.1
                          : wall
                            ? 0.17
                            : split
                              ? (0.75 * split.radius) / Math.sqrt(5 * split.gravity * split.radius)
                              : undefined
              }
              showLabels={
                showLabels &&
                !(flight && b.kind === 'block') &&
                !(curved && (b.kind === 'plank' || (joined && b.id === 'P'))) &&
                !(belt && 'fixed' in b && b.fixed) &&
                (!(split || returning || wall) || (st?.mass ?? 0) > 0 || b.id === 'P')
              }
            />
          );
        })}

      {frame &&
        spec.connectors.map((c) => {
          if (c.kind !== 'rod') return null;
          const a = frame.bodies[c.bodyA],
            b = frame.bodies[c.bodyB];
          if (!a || !b) return null;
          const endpoint = (state: typeof a) => {
            const body = spec.bodies.find((v) => v.id === state.id);
            return body ? displayPose(spec, body, state.pos).pos : state.pos;
          };
          return (
            <Line
              key={c.id}
              points={[endpoint(a), endpoint(b)]}
              color="#d7f0f7"
              lineWidth={c.rigid ? 4 : 2}
            />
          );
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
            if (returning && block?.kind === 'block') {
              const half = block.size[1] / 2;
              return (
                <SpringHelix
                  key={c.id}
                  p1={[a.pos[0], half, 0]}
                  p2={[b.pos[0] - half, half, 0]}
                  radius={half * 0.74}
                />
              );
            }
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
            dashSize={flight ? flight.radius * 0.16 : split ? split.radius * 0.18 : 0.18}
            gapSize={flight ? flight.radius * 0.09 : split ? split.radius * 0.1 : 0.1}
          />
        ) : null,
      )}
    </Canvas>
  );
}
