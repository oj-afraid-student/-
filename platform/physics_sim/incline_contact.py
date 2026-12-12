"""Swept circle against a finite triangular ramp, in the simulation's X/Y plane."""
import math


def incline_collider(ramp):
    x, y = ramp["x"], ramp["y"]
    sign = 1 if ramp["inclineFacing"] == "right" else -1
    angle, length = ramp["inclineAngle"], ramp["inclineLength"]
    back = x - sign * length * math.cos(angle)
    vertices = [(x, y), (back, y + length * math.sin(angle)), (back, y)]
    edges = []
    for (ax, ay), (bx, by) in zip(vertices, vertices[1:] + vertices[:1]):
        length = math.hypot(bx - ax, by - ay)
        tx, ty = (bx - ax) / length, (by - ay) / length
        edges.append((ax, ay, tx, ty, sign * ty, -sign * tx, length))
    return edges, ramp["z"], ramp["friction"]


def first_hit(ball, ramp, dx, dy):
    edges, z, _ = ramp
    dz = max(0, abs(ball["z"] - z) - 0.6)
    if dz >= ball["radius"]:
        return None
    radius = math.sqrt(ball["radius"]**2 - dz**2)
    closest, face_dist = math.inf, -math.inf
    best = None

    def record(t, nx, ny):
        nonlocal best
        if -1e-10 <= t <= 1 and (best is None or t < best[0]) and dx*nx + dy*ny < -1e-12:
            best = (max(0, t), nx, ny, 0)

    for ax, ay, tx, ty, nx, ny, length in edges:
        x, y = ball["x"] - ax, ball["y"] - ay
        along, distance = x*tx + y*ty, x*nx + y*ny
        if distance > face_dist:
            face_dist, face = distance, (nx, ny)
        s = max(0, min(length, along))
        rx, ry = x-s*tx, y-s*ty
        dist = math.hypot(rx, ry)
        if dist < closest:
            closest, separation = dist, (rx, ry)
        vn = dx*nx + dy*ny
        if vn < -1e-12:
            t = (radius-distance)/vn
            if 0 <= along + t*(dx*tx + dy*ty) <= length:
                record(t, nx, ny)
        dot, c = x*dx + y*dy, x*x + y*y - radius*radius
        disc = dot*dot - (dx*dx+dy*dy)*c
        if dot < 0 and disc >= 0 and c >= 0:
            t = c / (-dot + math.sqrt(disc))
            record(t, (x+t*dx)/radius, (y+t*dy)/radius)
    if face_dist <= 0:
        return (0, *face, radius-face_dist)
    if closest < radius-1e-10:
        return (0, separation[0]/closest, separation[1]/closest, radius-closest)
    return best


def advance_ball(ball, ramps, dt):
    for _ in range(6):
        dx, dy = ball["vx"] * dt, ball["vy"] * dt
        first = None
        for ramp in ramps:
            hit = first_hit(ball, ramp, dx, dy)
            if hit and (first is None or (hit[0], -hit[3]) < (first[0], -first[3])):
                first, friction = hit, ramp[2]
        if first is None:
            ball["x"] += dx
            ball["y"] += dy
            return
        t, nx, ny, depth = first
        ball["x"] += t*dx + (depth + 1e-9)*nx
        ball["y"] += t*dy + (depth + 1e-9)*ny
        vn = ball["vx"]*nx + ball["vy"]*ny
        if vn < 0:
            vt = ball["vx"]*ny - ball["vy"]*nx
            slip = math.copysign(max(0, abs(vt)+friction*vn), vt)
            ball["vx"], ball["vy"] = slip*ny, -slip*nx
        dt *= 1-t
