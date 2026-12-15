"""Pre-defined 3D template object mesh builders for the Physics Lab (Viser + SAPIEN).

Coordinate convention:
  - Physics DSL uses X (horizontal right), Y (vertical up), Z (depth).
  - Viser uses Z-up by default, so we map DSL (x, y, z) -> Viser (x, -z, y)
    so the X-Y physics plane faces the camera cleanly with +Y pointing straight up (+Z in Viser).
"""

from __future__ import annotations

import math
from typing import Sequence, Tuple
import numpy as np
import trimesh


def dsl_to_viser_pos(pos: Sequence[float]) -> np.ndarray:
    """Convert DSL (x, y_up, z_depth) -> Viser (x, -z_depth, y_up)."""
    return np.array([float(pos[0]), -float(pos[2]), float(pos[1])], dtype=np.float64)


def hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
    s = hex_color.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) != 6:
        return (59, 130, 246)
    try:
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
    except ValueError:
        return (59, 130, 246)


def make_block_mesh(size: Sequence[float]) -> trimesh.Trimesh:
    # DSL size = [w (x), h (y_up), d (z_depth)] -> Viser extents = [w, d, h]
    w, h, d = float(size[0]), float(size[1]), float(size[2])
    return trimesh.creation.box(extents=[w, d, h])


def make_ball_mesh(radius: float) -> trimesh.Trimesh:
    return trimesh.creation.icosphere(subdivisions=3, radius=float(radius))


def make_plank_mesh(
    length: float,
    thickness: float,
    depth: float,
    wheeled: bool = True,
    baffle: str | None = None,
    baffle_height: float = 0.62,
    baffle_thickness: float = 0.18,
) -> trimesh.Trimesh:
    deck = trimesh.creation.box(extents=[length, depth, thickness])
    meshes = [deck]
    if baffle in ("left", "right", "both"):
        ends = (-1.0, 1.0) if baffle == "both" else (1.0,) if baffle == "right" else (-1.0,)
        for d in ends:
            wall = trimesh.creation.box(extents=[baffle_thickness, depth, baffle_height])
            wall.apply_translation(
                [d * (length * 0.5 - baffle_thickness * 0.5), 0.0, thickness * 0.5 + baffle_height * 0.5]
            )
            meshes.append(wall)
    if wheeled:
        wheel_r = min(0.18, thickness * 0.55)
        wheel_w = 0.14
        for sx in (-length * 0.36, length * 0.36):
            for sy in (-depth * 0.44, depth * 0.44):
                wheel = trimesh.creation.cylinder(radius=wheel_r, height=wheel_w, sections=18)
                rot = trimesh.transformations.rotation_matrix(math.pi / 2, [1, 0, 0])
                wheel.apply_transform(rot)
                wheel.apply_translation([sx, sy, -thickness * 0.5])
                meshes.append(wheel)
    return deck if len(meshes) == 1 else trimesh.util.concatenate(meshes)


def make_arc_track_mesh(
    radius: float, facing: str = "left", depth: float = 1.2, segments: int = 24
) -> trimesh.Trimesh:
    """Build a solid 3D concave quarter-circle arc ramp in Viser Z-up coordinates.

    Local origin is at the entry lip on the ground (x=0, z=0).
    If facing == 'left', the curve rises toward +X; if 'right', toward -X.
    """
    R = float(radius)
    dir_sign = 1.0 if facing == "left" else -1.0
    base_thick = 0.0
    back_thick = 0.22

    # 2D profile in (x, z_up) plane
    pts_2d = []
    # Inner concave quarter circle from theta=0 (bottom lip) to theta=pi/2 (top lip)
    for i in range(segments + 1):
        theta = (math.pi / 2) * (i / segments)
        px = dir_sign * R * math.sin(theta)
        pz = base_thick + R * (1.0 - math.cos(theta))
        pts_2d.append([px, pz])
    # Outer back-top corner -> outer back-bottom corner -> front-bottom corner
    pts_2d.append([dir_sign * (R + back_thick), base_thick + R])
    pts_2d.append([dir_sign * (R + back_thick), 0.0])
    # The final edge closes at the entry lip.

    poly_2d = np.array(pts_2d, dtype=np.float64)
    n = len(poly_2d)
    half_d = depth / 2.0

    # Extrude along Viser Y axis ([-half_d, +half_d])
    verts = []
    for y_val in (-half_d, half_d):
        for px, pz in poly_2d:
            verts.append([px, y_val, pz])
    verts_arr = np.array(verts, dtype=np.float64)

    faces = []
    # Side walls connecting front and back loops
    for i in range(n):
        j = (i + 1) % n
        v00, v01 = i, j
        v10, v11 = n + i, n + j
        faces.append([v00, v01, v11])
        faces.append([v00, v11, v10])

    # Fan triangulation for front and back faces from the back-bottom corner
    pivot = n - 1
    for i in range(n - 1):
        if i == pivot or i + 1 == pivot:
            continue
        faces.append([pivot, i, i + 1])
        faces.append([n + pivot, n + i + 1, n + i])

    mesh = trimesh.Trimesh(vertices=verts_arr, faces=np.array(faces, dtype=np.int64), process=True)
    mesh.fix_normals()
    return mesh


def make_incline_mesh(
    angle_deg: float, length: float, facing: str = "right", depth: float = 1.2
) -> trimesh.Trimesh:
    """Right-triangular wedge ramp whose bottom toe is at local (0, 0, 0)."""
    rad = math.radians(float(angle_deg))
    run = float(length) * math.cos(rad)
    rise = float(length) * math.sin(rad)
    dir_sign = 1.0 if facing == "right" else -1.0
    half_d = depth / 2.0

    # 3 vertices in (x, z_up): toe (0, 0), back-bottom (-dir*run, 0), top (-dir*run, rise)
    tri = np.array([[0.0, 0.0], [-dir_sign * run, 0.0], [-dir_sign * run, rise]], dtype=np.float64)
    verts = []
    for y_val in (-half_d, half_d):
        for px, pz in tri:
            verts.append([px, y_val, pz])
    faces = [
        [0, 1, 2],
        [3, 5, 4],
        [0, 3, 4],
        [0, 4, 1],
        [1, 4, 5],
        [1, 5, 2],
        [2, 5, 3],
        [2, 3, 0],
    ]
    mesh = trimesh.Trimesh(vertices=np.array(verts), faces=np.array(faces), process=True)
    mesh.fix_normals()
    return mesh


def make_conveyor_mesh(length: float, depth: float = 1.2) -> trimesh.Trimesh:
    belt = trimesh.creation.box(extents=[float(length), depth, 0.28])
    return belt


def make_wall_mesh(thickness: float, height: float, depth: float = 1.6) -> trimesh.Trimesh:
    return trimesh.creation.box(extents=[float(thickness), depth, float(height)])


def make_spring_segments(
    p1: np.ndarray, p2: np.ndarray, coils: int = 9, radius: float = 0.14
) -> np.ndarray:
    """Return polyline segments of shape (N, 2, 3) for viser.scene.add_line_segments."""
    diff = p2 - p1
    dist = float(np.linalg.norm(diff))
    if dist < 1e-4:
        return np.zeros((1, 2, 3), dtype=np.float32)
    axis = diff / dist
    ref = np.array([0.0, 0.0, 1.0]) if abs(axis[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    u = np.cross(axis, ref)
    u /= np.linalg.norm(u)
    v = np.cross(axis, u)

    samples = coils * 10 + 1
    pts = []
    for i in range(samples):
        s = i / (samples - 1)
        t = 0.08 + 0.84 * s
        angle = s * coils * 2.0 * math.pi
        r = radius * (1.0 if 0.05 < s < 0.95 else 0.0)
        pt = p1 + axis * (dist * t) + (u * math.cos(angle) + v * math.sin(angle)) * r
        pts.append(pt)
    pts_arr = np.array(pts, dtype=np.float32)
    segs = np.stack([pts_arr[:-1], pts_arr[1:]], axis=1)
    return segs
