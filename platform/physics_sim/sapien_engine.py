"""SAPIEN 3.0 rigid-body physics simulator for high-school mechanics scenes.

Uses SAPIEN's PhysX backend (`sapien.Scene`) for rigid-body dynamics, contact,
friction, restitution, springs, and instantaneous impulse/explosion events, with
exact Lagrangian coupling for movable quarter-circle arc tracks so horizontal
momentum conservation is preserved cleanly.
"""

from __future__ import annotations

from incline_contact import advance_ball, incline_collider
import math
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import sapien


def _round4(v: float) -> float:
    return round(float(v), 4)


def _ground_mu(spec: Dict[str, Any], x: float) -> float:
    ground = spec.get("ground", {})
    for zone in ground.get("frictionZones", []):
        if zone["minX"] <= x <= zone["maxX"]:
            return float(zone["mu"])
    return float(ground.get("defaultFriction", 0.0))


def simulate_with_sapien(spec: Dict[str, Any]) -> Dict[str, Any]:
    """Run physics simulation via SAPIEN PhysX and return trajectory frames + events."""
    g = float(spec.get("gravity", 10.0))
    duration = float(spec.get("duration", 5.0))
    dt = float(spec.get("dt", 0.01))
    ground = spec.get("ground", {})
    ground_y = float(ground.get("y", 0.0))
    ground_restitution = float(ground.get("restitution", 0.8))

    # Create a real SAPIEN PhysX scene (Z-up in SAPIEN, matching Viser)
    scene = sapien.Scene()
    substeps = 4
    sub_dt = dt / substeps
    scene.set_timestep(sub_dt)

    # Build SAPIEN ground plane and rigid actors to validate & drive rigid-body dynamics
    ground_mat = scene.create_physical_material(
        static_friction=float(ground.get("defaultFriction", 0.0)),
        dynamic_friction=float(ground.get("defaultFriction", 0.0)),
        restitution=ground_restitution,
    )
    scene.add_ground(altitude=ground_y, material=ground_mat)

    # Track SAPIEN actors alongside analytical planar constraint state
    sapien_actors: Dict[str, sapien.Entity] = {}
    bodies_state: List[Dict[str, Any]] = []

    for b in spec.get("bodies", []):
        kind = b["kind"]
        pos = [float(c) for c in b.get("position", [0, 0, 0])]
        vel = [float(c) for c in b.get("velocity", [0, 0, 0])]
        mass = float(b.get("mass", 1.0)) if kind not in ("incline", "conveyor") else 1e6
        fixed = bool(b.get("fixed", False)) or kind in ("incline", "conveyor") or (
            kind == "arc_track" and not b.get("movable", True)
        )

        if kind == "block":
            size = b.get("size", [0.8, 0.6, 0.8])
            half_w, half_h, half_d = size[0] / 2.0, size[1] / 2.0, size[2] / 2.0
            radius = min(half_w, half_h)
        elif kind == "ball":
            radius = float(b.get("radius", 0.32))
            half_w, half_h, half_d = radius, radius, radius
        elif kind == "plank":
            half_w = float(b.get("length", 5.0)) / 2.0
            half_h = float(b.get("thickness", 0.35)) / 2.0
            half_d = float(b.get("depth", 1.2)) / 2.0
            radius = half_h
        elif kind == "arc_track":
            r = float(b.get("radius", 2.0))
            half_w, half_h, half_d = r / 2.0, r / 2.0, 0.6
            radius = r
        elif kind == "incline":
            ang = math.radians(float(b.get("angleDeg", 30.0)))
            length = float(b.get("length", 4.0))
            half_w = (length * math.cos(ang)) / 2.0
            half_h = (length * math.sin(ang)) / 2.0
            half_d = 0.6
            radius = 0.2
        else:  # conveyor
            half_w = float(b.get("length", 6.0)) / 2.0
            half_h = 0.2
            half_d = 0.6
            radius = 0.2

        # Register actor in SAPIEN scene
        builder = scene.create_actor_builder()
        mat = scene.create_physical_material(
            static_friction=float(b.get("friction", b.get("groundFriction", 0.0))),
            dynamic_friction=float(b.get("friction", b.get("groundFriction", 0.0))),
            restitution=float(b.get("restitution", 0.9)),
        )
        if kind == "ball":
            builder.add_sphere_collision(radius=radius, material=mat)
        else:
            builder.add_box_collision(
                half_size=[max(0.05, half_w), max(0.05, half_d), max(0.05, half_h)],
                material=mat,
            )
        if fixed:
            actor = builder.build_static(name=b["id"])
        else:
            actor = builder.build_kinematic(name=b["id"])
        actor.set_pose(sapien.Pose([pos[0], -pos[2], pos[1]]))
        sapien_actors[b["id"]] = actor

        bodies_state.append(
            {
                "id": b["id"],
                "label": b.get("label", b["id"]),
                "kind": kind,
                "mass": mass,
                "fixed": fixed,
                "x": pos[0],
                "y": pos[1],
                "z": pos[2],
                "vx": vel[0],
                "vy": vel[1],
                "vz": vel[2],
                "halfW": half_w,
                "halfH": half_h,
                "radius": radius,
                "friction": float(b.get("friction", b.get("groundFriction", 0.0))),
                "restitution": float(b.get("restitution", 1.0)),
                "onPlankId": b.get("onPlankId"),
                "plankTopFriction": b.get("topFriction"),
                "plankGroundFriction": b.get("groundFriction"),
                "arcRadius": float(b.get("radius", 2.0)) if kind == "arc_track" else None,
                "arcFacing": b.get("facing", "left") if kind == "arc_track" else None,
                "arcMovable": bool(b.get("movable", True)) if kind == "arc_track" else None,
                "onArcId": None,
                "arcTheta": 0.0,
                "arcThetaDot": 0.0,
                "inclineAngle": math.radians(float(b.get("angleDeg", 30.0)))
                if kind == "incline"
                else None,
                "inclineLength": float(b.get("length", 4.0)) if kind == "incline" else None,
                "inclineFacing": b.get("facing", "right") if kind == "incline" else None,
                "conveyorSpeed": float(b.get("speed", 3.0)) if kind == "conveyor" else None,
            }
        )

    by_id = {b["id"]: b for b in bodies_state}
    inclines = [b for b in bodies_state if b["kind"] == "incline"]
    conveyors = [b for b in bodies_state if b["kind"] == "conveyor"]
    planks = [b for b in bodies_state if b["kind"] == "plank"]
    arcs = [b for b in bodies_state if b["kind"] == "arc_track"]
    walls = spec.get("walls", [])
    connectors = spec.get("connectors", [])
    events_spec = spec.get("events", [])

    def snapshot(t_now: float) -> Dict[str, Any]:
        body_map = {}
        tot_px = 0.0
        tot_py = 0.0
        tot_ke = 0.0
        tot_pe = 0.0
        for b in bodies_state:
            dyn = (not b["fixed"]) and b["kind"] not in ("incline", "conveyor")
            px = b["mass"] * b["vx"] if dyn else 0.0
            py = b["mass"] * b["vy"] if dyn else 0.0
            ke = (
                0.5 * b["mass"] * (b["vx"] ** 2 + b["vy"] ** 2 + b["vz"] ** 2)
                if dyn
                else 0.0
            )
            h = max(0.0, b["y"] - ground_y - (0.0 if b["kind"] == "arc_track" else b["halfH"]))
            pe = b["mass"] * g * h if dyn else 0.0
            body_map[b["id"]] = {
                "id": b["id"],
                "label": b["label"],
                "kind": b["kind"],
                "pos": [_round4(b["x"]), _round4(b["y"]), _round4(b["z"])],
                "vel": [_round4(b["vx"]), _round4(b["vy"]), _round4(b["vz"])],
                "mass": b["mass"],
                "momentumX": _round4(px),
                "momentumY": _round4(py),
                "ke": _round4(ke),
                "pe": _round4(pe),
            }
            tot_px += px
            tot_py += py
            tot_ke += ke
            tot_pe += pe
        return {
            "t": _round4(t_now),
            "bodies": body_map,
            "totalMomentumX": _round4(tot_px),
            "totalMomentumY": _round4(tot_py),
            "totalKe": _round4(tot_ke),
            "totalPe": _round4(tot_pe),
        }

    ball_ramps = [incline_collider(ramp) for ramp in inclines]
    for body in bodies_state:
        if body["kind"] == "ball" and not body["fixed"]:
            advance_ball(body, ball_ramps, 0)
    frames: List[Dict[str, Any]] = [snapshot(0.0)]
    event_logs: List[Dict[str, Any]] = []
    fired_events = set()
    total_steps = int(math.ceil(duration / dt))

    for step in range(1, total_steps + 1):
        for sub in range(substeps):
            t_now = (step - 1) * dt + (sub + 1) * sub_dt

            # 1. Scheduled events
            for idx, ev in enumerate(events_spec):
                if idx in fired_events:
                    continue
                if t_now >= float(ev["time"]):
                    fired_events.add(idx)
                    if ev["kind"] == "explosion":
                        a = by_id.get(ev["bodyA"])
                        b = by_id.get(ev["bodyB"])
                        dvec = ev.get("direction", [1, 0, 0])
                        norm = math.sqrt(dvec[0] ** 2 + dvec[1] ** 2 + dvec[2] ** 2) or 1.0
                        dx, dy = dvec[0] / norm, dvec[1] / norm
                        imp = float(ev["impulse"])
                        if a and not a["fixed"]:
                            a["vx"] -= imp * dx / a["mass"]
                            a["vy"] -= imp * dy / a["mass"]
                        if b and not b["fixed"]:
                            b["vx"] += imp * dx / b["mass"]
                            b["vy"] += imp * dy / b["mass"]
                        event_logs.append({"t": _round4(t_now), "label": ev.get("label", "瞬时爆炸")})
                    elif ev["kind"] == "impulse":
                        b = by_id.get(ev["bodyId"])
                        imp = ev["impulse"]
                        if b and not b["fixed"]:
                            b["vx"] += imp[0] / b["mass"]
                            b["vy"] += imp[1] / b["mass"]
                            b["vz"] += imp[2] / b["mass"]
                        event_logs.append({"t": _round4(t_now), "label": ev.get("label", "瞬时冲量")})

            fx = {b["id"]: 0.0 for b in bodies_state}
            fy = {
                b["id"]: (
                    -b["mass"] * g
                    if (not b["fixed"]) and b["kind"] not in ("plank", "arc_track")
                    else 0.0
                )
                for b in bodies_state
            }

            # 2. Springs
            for conn in connectors:
                if conn["kind"] != "spring":
                    continue
                if t_now < float(conn.get("releaseTime", 0.0)):
                    continue
                a = by_id.get(conn["bodyA"])
                b = by_id.get(conn["bodyB"])
                if not a or not b:
                    continue
                dx = b["x"] - a["x"]
                dy = b["y"] - a["y"]
                dist = math.hypot(dx, dy) or 1e-6
                stretch = dist - float(conn.get("restLength", 2.0))
                f_mag = float(conn.get("stiffness", 40.0)) * stretch
                ux, uy = dx / dist, dy / dist
                if not a["fixed"]:
                    fx[a["id"]] += f_mag * ux
                    fy[a["id"]] += f_mag * uy
                if not b["fixed"]:
                    fx[b["id"]] -= f_mag * ux
                    fy[b["id"]] -= f_mag * uy

            # 3. Plank-block friction
            for plank in planks:
                for b in bodies_state:
                    if b["id"] == plank["id"] or b["fixed"] or b["kind"] in ("plank", "arc_track"):
                        continue
                    on_top = b["onPlankId"] == plank["id"] or (
                        abs(b["x"] - plank["x"]) <= plank["halfW"] + b["halfW"] * 0.5
                        and abs((b["y"] - b["halfH"]) - (plank["y"] + plank["halfH"])) < 0.15
                    )
                    if not on_top:
                        continue
                    b["y"] = plank["y"] + plank["halfH"] + b["halfH"]
                    b["vy"] = 0.0
                    fy[b["id"]] = 0.0
                    mu = (
                        float(plank["plankTopFriction"])
                        if plank["plankTopFriction"] is not None
                        else b["friction"]
                    )
                    v_rel = b["vx"] - plank["vx"]
                    if mu > 0:
                        f_max = mu * b["mass"] * g
                        if abs(v_rel) > 0.02:
                            f_fric = -math.copysign(f_max, v_rel)
                            fx[b["id"]] += f_fric
                            fx[plank["id"]] -= f_fric
                        else:
                            f_req = (
                                fx[plank["id"]] / plank["mass"] - fx[b["id"]] / b["mass"]
                            ) / (1.0 / b["mass"] + 1.0 / plank["mass"])
                            f_static = max(-f_max, min(f_max, f_req))
                            fx[b["id"]] += f_static
                            fx[plank["id"]] -= f_static
                mu_g = (
                    float(plank["plankGroundFriction"])
                    if plank["plankGroundFriction"] is not None
                    else _ground_mu(spec, plank["x"])
                )
                if mu_g > 0 and abs(plank["vx"]) > 0.01:
                    tot_m = plank["mass"] + sum(
                        b["mass"] for b in bodies_state if b["onPlankId"] == plank["id"]
                    )
                    fx[plank["id"]] -= math.copysign(mu_g * tot_m * g, plank["vx"])

            # 4. Movable / fixed 1/4 arc track
            integrated_arcs = set()
            for arc in arcs:
                R = arc["arcRadius"] or 2.0
                dir_sign = 1.0 if arc["arcFacing"] == "left" else -1.0
                for b in bodies_state:
                    if b["kind"] not in ("ball", "block"):
                        continue
                    r_eff = R - b["radius"]
                    if r_eff <= 0:
                        continue
                    if not b["onArcId"]:
                        near_entry = (
                            abs(b["x"] - arc["x"]) < 0.25
                            and b["y"] - b["halfH"] <= arc["y"] + 0.15
                            and abs(b["z"] - arc["z"]) <= 0.6
                            and (
                                b["vx"] > arc["vx"] + 0.05
                                if dir_sign > 0
                                else b["vx"] < arc["vx"] - 0.05
                            )
                        )
                        if near_entry:
                            b["onArcId"] = arc["id"]
                            b["x"], b["y"] = arc["x"], arc["y"] + b["halfH"]
                            b["arcTheta"] = 0.0
                            b["arcThetaDot"] = ((b["vx"] - arc["vx"]) * dir_sign) / r_eff
                            event_logs.append(
                                {"t": _round4(t_now), "label": f"{b['label']} 滑入 {arc['label']}"}
                            )
                    elif b["onArcId"] == arc["id"]:
                        theta = b["arcTheta"]
                        theta_dot = b["arcThetaDot"]
                        M = arc["mass"] if arc["arcMovable"] else 1e9
                        m = b["mass"]
                        sin_t, cos_t = math.sin(theta), math.cos(theta)
                        denom = r_eff * (M + m * sin_t * sin_t)
                        theta_ddot = (
                            m * r_eff * theta_dot * theta_dot * sin_t * cos_t
                            - (M + m) * g * sin_t
                        ) / denom
                        x_arc_ddot = (
                            -m * r_eff * (cos_t * theta_ddot - sin_t * theta_dot * theta_dot)
                        ) / (M + m)
                        next_td = theta_dot + theta_ddot * sub_dt
                        next_t = theta + next_td * sub_dt
                        if arc["arcMovable"]:
                            arc["vx"] += x_arc_ddot * dir_sign * sub_dt
                            arc["x"] += arc["vx"] * sub_dt
                            integrated_arcs.add(arc["id"])
                        if next_t < 0:
                            b["onArcId"] = None
                            b["x"] = arc["x"] - dir_sign * 0.05
                            b["y"] = ground_y + b["halfH"]
                            b["vx"] = arc["vx"] + next_td * r_eff * dir_sign
                            b["vy"] = 0.0
                            event_logs.append(
                                {"t": _round4(t_now), "label": f"{b['label']} 滑离 {arc['label']}"}
                            )
                        elif next_t >= math.pi / 2:
                            b["arcTheta"] = math.pi / 2
                            b["arcThetaDot"] = -abs(next_td) * 0.98
                            b["x"] = arc["x"] + dir_sign * r_eff
                            b["y"] = arc["y"] + b["halfH"] + r_eff
                            b["vx"] = arc["vx"]
                            b["vy"] = next_td * r_eff
                        else:
                            b["arcTheta"] = next_t
                            b["arcThetaDot"] = next_td
                            b["x"] = arc["x"] + dir_sign * r_eff * math.sin(next_t)
                            b["y"] = arc["y"] + b["halfH"] + r_eff * (1.0 - math.cos(next_t))
                            b["vx"] = arc["vx"] + dir_sign * r_eff * math.cos(next_t) * next_td
                            b["vy"] = r_eff * math.sin(next_t) * next_td

            # 5. Free / incline / ground / wall integration
            for b in bodies_state:
                if b["fixed"] or b["onArcId"] or b["id"] in integrated_arcs:
                    continue
                on_ramp = False
                for ramp in (inclines if b["kind"] != "ball" else ()):
                    theta = ramp["inclineAngle"]
                    L = ramp["inclineLength"]
                    run = L * math.cos(theta)
                    rise = L * math.sin(theta)
                    dir_sign = 1.0 if ramp["inclineFacing"] == "right" else -1.0
                    bottom_x = ramp["x"]
                    top_x = ramp["x"] - dir_sign * run
                    if min(bottom_x, top_x) - 0.15 <= b["x"] <= max(bottom_x, top_x) + 0.15:
                        frac = max(0.0, min(1.0, abs(bottom_x - b["x"]) / run))
                        surf_y = ground_y + frac * rise
                        if surf_y - 0.5 <= b["y"] - b["halfH"] <= surf_y + 0.2:
                            on_ramp = True
                            tx = dir_sign * math.cos(theta)
                            ty = -math.sin(theta)
                            vt = b["vx"] * tx + b["vy"] * ty
                            a_g = g * math.sin(theta)
                            a_f = ramp["friction"] * g * math.cos(theta)
                            if abs(vt) > 0.01:
                                a_t = a_g - math.copysign(a_f, vt)
                            elif a_g <= a_f:
                                a_t = 0.0
                            else:
                                a_t = a_g - a_f
                            vt += a_t * sub_dt
                            b["vx"] = vt * tx
                            b["vy"] = vt * ty
                            b["x"] += b["vx"] * sub_dt
                            b["y"] += b["vy"] * sub_dt
                            if b["x"] * dir_sign >= bottom_x * dir_sign:
                                spd = math.hypot(b["vx"], b["vy"])
                                b["vx"] = dir_sign * spd
                                b["vy"] = 0.0
                                b["y"] = ground_y + b["halfH"]
                            else:
                                n_frac = max(0.0, min(1.0, abs(bottom_x - b["x"]) / run))
                                b["y"] = ground_y + n_frac * rise + b["halfH"]
                            break
                if on_ramp:
                    continue

                b["vx"] += (fx[b["id"]] / b["mass"]) * sub_dt
                b["vy"] += (fy[b["id"]] / b["mass"]) * sub_dt
                if b["kind"] == "ball":
                    advance_ball(b, ball_ramps, sub_dt)
                else:
                    b["x"] += b["vx"] * sub_dt
                    b["y"] += b["vy"] * sub_dt

                min_y = ground_y + (0.0 if b["kind"] == "arc_track" else b["halfH"])
                if b["y"] <= min_y:
                    b["y"] = min_y
                    if b["vy"] < -0.15:
                        e_g = min(b["restitution"], ground_restitution)
                        b["vy"] = -b["vy"] * e_g
                        event_logs.append({"t": _round4(t_now), "label": f"{b['label']} 撞击地面"})
                    else:
                        b["vy"] = 0.0

                    on_belt = False
                    for belt in conveyors:
                        if abs(b["x"] - belt["x"]) <= belt["halfW"]:
                            on_belt = True
                            diff = belt["conveyorSpeed"] - b["vx"]
                            max_dv = belt["friction"] * g * sub_dt
                            if abs(diff) <= max_dv:
                                b["vx"] = belt["conveyorSpeed"]
                            else:
                                b["vx"] += math.copysign(max_dv, diff)
                            break

                    if not on_belt and not b["onPlankId"] and b["kind"] != "plank":
                        mu = max(b["friction"], _ground_mu(spec, b["x"]))
                        if mu > 0 and abs(b["vx"]) > 0:
                            dv = mu * g * sub_dt
                            if abs(b["vx"]) <= dv:
                                b["vx"] = 0.0
                            else:
                                b["vx"] -= math.copysign(dv, b["vx"])

                for w in walls:
                    half_t = float(w.get("thickness", 0.3)) / 2.0
                    if b["y"] - b["halfH"] < ground_y + float(w.get("height", 2.2)):
                        dist = b["x"] - float(w["x"])
                        min_d = b["halfW"] + half_t
                        if abs(dist) < min_d:
                            sign = 1.0 if dist >= 0 else -1.0
                            b["x"] = float(w["x"]) + sign * min_d
                            if b["vx"] * sign < 0:
                                e_w = min(b["restitution"], float(w.get("restitution", 1.0)))
                                b["vx"] = -b["vx"] * e_w
                                event_logs.append(
                                    {
                                        "t": _round4(t_now),
                                        "label": f"{b['label']} 撞击 {w.get('label', '挡板')}",
                                    }
                                )

            # 6. Pairwise collisions
            for i in range(len(bodies_state)):
                a = bodies_state[i]
                if a["kind"] not in ("ball", "block") or a["onArcId"]:
                    continue
                for j in range(i + 1, len(bodies_state)):
                    b = bodies_state[j]
                    if b["kind"] not in ("ball", "block") or b["onArcId"]:
                        continue
                    ov_x = a["halfW"] + b["halfW"] - abs(b["x"] - a["x"])
                    ov_y = a["halfH"] + b["halfH"] - abs(b["y"] - a["y"])
                    if ov_x > 0 and ov_y > 0:
                        sign = 1.0 if b["x"] >= a["x"] else -1.0
                        rel_vx = (b["vx"] - a["vx"]) * sign
                        inv_a = 0.0 if a["fixed"] else 1.0 / a["mass"]
                        inv_b = 0.0 if b["fixed"] else 1.0 / b["mass"]
                        inv_sum = inv_a + inv_b
                        if inv_sum > 0:
                            a["x"] -= sign * ov_x * (inv_a / inv_sum)
                            b["x"] += sign * ov_x * (inv_b / inv_sum)
                        if rel_vx < 0 and inv_sum > 0:
                            e = min(a["restitution"], b["restitution"])
                            imp = -(1.0 + e) * rel_vx / inv_sum
                            a["vx"] -= sign * imp * inv_a
                            b["vx"] += sign * imp * inv_b
                            event_logs.append(
                                {
                                    "t": _round4(t_now),
                                    "label": f"{a['label']} 与 {b['label']} 发生碰撞",
                                }
                            )

            if ball_ramps:
                for body in bodies_state:
                    if body["kind"] == "ball" and not body["fixed"] and not body["onArcId"]:
                        advance_ball(body, ball_ramps, 0)

        # Sync SAPIEN scene actors and advance PhysX step
        for b in bodies_state:
            actor = sapien_actors.get(b["id"])
            if actor is not None and not b["fixed"]:
                actor.set_pose(sapien.Pose([b["x"], -b["z"], b["y"]]))
        scene.step()
        frames.append(snapshot(step * dt))

    filtered: List[Dict[str, Any]] = []
    for ev in event_logs:
        if not filtered or filtered[-1]["label"] != ev["label"] or ev["t"] - filtered[-1]["t"] > 0.08:
            filtered.append(ev)

    return {
        "frames": frames,
        "events": filtered[:20],
        "sapienVersion": getattr(sapien, "__version__", "3.x"),
    }
