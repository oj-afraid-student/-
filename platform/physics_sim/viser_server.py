"""HTTP + Viser 3D interactive server for the Zhixu Physics Simulation Lab.

Runs:
  - A Viser 3D WebGL server (default http://127.0.0.1:8080) that can be embedded
    directly inside the Next.js Physics Lab via <iframe> or opened in a new tab.
  - A lightweight JSON control API (default http://127.0.0.1:8765):
      GET  /health   -> service status & viserUrl
      POST /simulate -> runs SAPIEN physics engine, updates the live Viser 3D scene,
                        and returns trajectory frames + events + viserUrl.
"""

from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import threading
import time
from typing import Any, Dict, List, Optional
import numpy as np
import trimesh
import viser

from sapien_engine import simulate_with_sapien
from templates import (
    dsl_to_viser_pos,
    hex_to_rgb,
    make_arc_track_mesh,
    make_ball_mesh,
    make_block_mesh,
    make_conveyor_mesh,
    make_incline_mesh,
    make_plank_mesh,
    make_spring_segments,
    make_wall_mesh,
)


class PhysicsViserController:
    def __init__(self, viser_host: str, viser_port: int, public_viser_url: Optional[str] = None):
        self.server = viser.ViserServer(host=viser_host, port=viser_port)
        self.viser_url = public_viser_url or f"http://127.0.0.1:{viser_port}"
        self.lock = threading.Lock()
        self.spec: Optional[Dict[str, Any]] = None
        self.frames: List[Dict[str, Any]] = []
        self.frame_idx: int = 0
        self.playing: bool = True
        self.speed: float = 1.0
        self.show_vectors: bool = True
        self.show_trails: bool = True
        self.body_handles: Dict[str, Any] = {}
        self.label_handles: Dict[str, Any] = {}
        self.vector_handles: Dict[str, Any] = {}
        self.spring_handles: Dict[str, Any] = {}
        self.gui_time = None
        self.gui_info = None
        self._setup_environment()
        self._setup_gui()
        self._playback_thread = threading.Thread(target=self._playback_loop, daemon=True)
        self._playback_thread.start()

    def _setup_environment(self) -> None:
        self.server.scene.set_up_direction("+z")
        self.server.scene.add_grid(
            "/world/grid",
            width=28.0,
            height=10.0,
            position=(0.0, 0.0, -0.002),
            cell_color=(205, 213, 225),
            section_color=(148, 163, 184),
        )

    def _setup_gui(self) -> None:
        with self.server.gui.add_folder("物理仿真控制 (SAPIEN + Viser)"):
            play_btn = self.server.gui.add_button("播放 / 暂停")
            reset_btn = self.server.gui.add_button("回到起点 t = 0")
            self.gui_time = self.server.gui.add_slider(
                "时间 t (s)", min=0.0, max=5.0, step=0.01, initial_value=0.0
            )
            speed_slider = self.server.gui.add_slider(
                "播放倍速", min=0.2, max=2.0, step=0.1, initial_value=1.0
            )
            vec_cb = self.server.gui.add_checkbox("速度矢量箭头", initial_value=True)
            self.gui_info = self.server.gui.add_markdown("等待载入物理场景…")

            @play_btn.on_click
            def _(_event) -> None:
                with self.lock:
                    self.playing = not self.playing

            @reset_btn.on_click
            def _(_event) -> None:
                with self.lock:
                    self.frame_idx = 0
                    self._render_frame_locked(0)

            @self.gui_time.on_update
            def _(_event) -> None:
                with self.lock:
                    if not self.frames:
                        return
                    dt = float(self.spec.get("dt", 0.01)) if self.spec else 0.01
                    idx = int(round(self.gui_time.value / max(dt, 1e-4)))
                    idx = max(0, min(len(self.frames) - 1, idx))
                    if idx != self.frame_idx:
                        self.frame_idx = idx
                        self._render_frame_locked(idx)

            @speed_slider.on_update
            def _(_event) -> None:
                with self.lock:
                    self.speed = float(speed_slider.value)

            @vec_cb.on_update
            def _(_event) -> None:
                with self.lock:
                    self.show_vectors = bool(vec_cb.value)
                    for h in self.vector_handles.values():
                        h.visible = self.show_vectors

        @self.server.on_client_connect
        def _(client: viser.ClientHandle) -> None:
            client.camera.position = (0.0, -11.5, 3.2)
            client.camera.look_at = (0.0, 0.0, 1.0)

    def load_simulation(self, spec: Dict[str, Any], sim_output: Dict[str, Any]) -> None:
        with self.lock:
            self.spec = spec
            self.frames = sim_output["frames"]
            self.frame_idx = 0
            self.playing = True

            # Clear previous scene group
            self.server.scene.remove_by_name("/sim")
            self.body_handles.clear()
            self.label_handles.clear()
            self.vector_handles.clear()
            self.spring_handles.clear()

            ground = spec.get("ground", {})
            g_y = float(ground.get("y", 0.0))
            g_len = float(ground.get("length", 24.0))
            slab = trimesh.creation.box(extents=[g_len, 4.0, 0.16])
            self.server.scene.add_mesh_simple(
                "/sim/ground",
                vertices=slab.vertices.astype(np.float32),
                faces=slab.faces.astype(np.uint32),
                color=(226, 232, 240),
                position=(0.0, 0.0, g_y - 0.08),
            )

            # Friction zone highlights
            for idx, zone in enumerate(ground.get("frictionZones", [])):
                zw = max(0.2, float(zone["maxX"]) - float(zone["minX"]))
                zc = (float(zone["minX"]) + float(zone["maxX"])) / 2.0
                zmesh = trimesh.creation.box(extents=[zw, 3.6, 0.03])
                zcolor = (251, 191, 36) if float(zone["mu"]) > 0 else (186, 230, 253)
                self.server.scene.add_mesh_simple(
                    f"/sim/zone_{idx}",
                    vertices=zmesh.vertices.astype(np.float32),
                    faces=zmesh.faces.astype(np.uint32),
                    color=zcolor,
                    position=(zc, 0.0, g_y + 0.015),
                )

            # Walls
            for w in spec.get("walls", []):
                wmesh = make_wall_mesh(w.get("thickness", 0.3), w.get("height", 2.2))
                self.server.scene.add_mesh_simple(
                    f"/sim/wall_{w['id']}",
                    vertices=wmesh.vertices.astype(np.float32),
                    faces=wmesh.faces.astype(np.uint32),
                    color=(100, 116, 139),
                    position=(float(w["x"]), 0.0, g_y + float(w.get("height", 2.2)) / 2.0),
                )

            # Bodies from pre-defined templates
            for b in spec.get("bodies", []):
                bid = b["id"]
                kind = b["kind"]
                rgb = hex_to_rgb(b.get("color", "#2f6feb"))
                if kind == "block":
                    mesh = make_block_mesh(b.get("size", [0.8, 0.6, 0.8]))
                elif kind == "ball":
                    mesh = make_ball_mesh(b.get("radius", 0.32))
                elif kind == "plank":
                    mesh = make_plank_mesh(
                        b.get("length", 5.0),
                        b.get("thickness", 0.35),
                        b.get("depth", 1.2),
                        b.get("wheeled", True),
                        b.get("baffle"),
                        b.get("baffleHeight", 0.62),
                        b.get("baffleThickness", 0.18),
                    )
                elif kind == "arc_track":
                    mesh = make_arc_track_mesh(b.get("radius", 2.0), b.get("facing", "left"))
                elif kind == "incline":
                    mesh = make_incline_mesh(
                        b.get("angleDeg", 30.0), b.get("length", 4.0), b.get("facing", "right")
                    )
                else:
                    mesh = make_conveyor_mesh(b.get("length", 6.0))

                pos = dsl_to_viser_pos(b.get("position", [0, 0, 0]))
                handle = self.server.scene.add_mesh_simple(
                    f"/sim/body_{bid}",
                    vertices=mesh.vertices.astype(np.float32),
                    faces=mesh.faces.astype(np.uint32),
                    color=rgb,
                    position=tuple(pos),
                )
                self.body_handles[bid] = handle
                self.label_handles[bid] = self.server.scene.add_label(
                    f"/sim/label_{bid}",
                    text=b.get("label", bid),
                    position=(float(pos[0]), float(pos[1]), float(pos[2]) + 0.65),
                )

                # Trajectory spline for dynamic bodies
                if kind in ("ball", "block") and len(self.frames) > 2:
                    pts = np.array(
                        [dsl_to_viser_pos(f["bodies"][bid]["pos"]) for f in self.frames[::4]],
                        dtype=np.float32,
                    )
                    if len(pts) >= 2:
                        segs = np.stack([pts[:-1], pts[1:]], axis=1)
                        self.server.scene.add_line_segments(
                            f"/sim/trail_{bid}",
                            points=segs,
                            colors=rgb,
                            line_width=2.0,
                        )

            if self.gui_time is not None:
                self.gui_time.max = float(spec.get("duration", 5.0))
                self.gui_time.value = 0.0

            self._render_frame_locked(0)

    def _render_frame_locked(self, idx: int) -> None:
        if not self.frames or not self.spec:
            return
        frame = self.frames[idx]
        for bid, bstate in frame["bodies"].items():
            pos = dsl_to_viser_pos(bstate["pos"])
            vel = dsl_to_viser_pos(bstate["vel"])
            if bid in self.body_handles:
                self.body_handles[bid].position = tuple(pos)
            if bid in self.label_handles:
                self.label_handles[bid].position = (
                    float(pos[0]),
                    float(pos[1]),
                    float(pos[2]) + 0.65,
                )

            # Velocity arrow segment
            speed = float(np.linalg.norm(vel))
            if self.show_vectors and speed > 0.05 and bstate["kind"] in ("ball", "block", "plank"):
                tip = pos + vel * 0.25
                pts = np.array([[pos, tip]], dtype=np.float32)
                self.vector_handles[bid] = self.server.scene.add_line_segments(
                    f"/sim/vel_{bid}",
                    points=pts,
                    colors=(234, 88, 12),
                    line_width=4.0,
                )
            elif bid in self.vector_handles:
                self.vector_handles[bid].visible = False

        # Update helical springs
        for conn in self.spec.get("connectors", []):
            if conn["kind"] != "spring":
                continue
            a = frame["bodies"].get(conn["bodyA"])
            b = frame["bodies"].get(conn["bodyB"])
            if a and b:
                p1 = dsl_to_viser_pos(a["pos"])
                p2 = dsl_to_viser_pos(b["pos"])
                segs = make_spring_segments(p1, p2)
                self.spring_handles[conn["id"]] = self.server.scene.add_line_segments(
                    f"/sim/spring_{conn['id']}",
                    points=segs,
                    colors=(245, 158, 11),
                    line_width=3.0,
                )

        if self.gui_info is not None:
            self.gui_info.content = (
                f"**{self.spec.get('title', '物理仿真')}**  \n"
                f"t = `{frame['t']:.2f} s`  \n"
                f"总动量 Px = `{frame['totalMomentumX']:.2f} kg·m/s`  \n"
                f"总动能 Ek = `{frame['totalKe']:.2f} J`"
            )

    def _playback_loop(self) -> None:
        while True:
            time.sleep(0.03)
            with self.lock:
                if not self.playing or not self.frames or not self.spec:
                    continue
                dt = float(self.spec.get("dt", 0.01))
                step_inc = max(1, int(round((0.03 * self.speed) / max(dt, 1e-4))))
                self.frame_idx = (self.frame_idx + step_inc) % len(self.frames)
                self._render_frame_locked(self.frame_idx)
                if self.gui_time is not None:
                    self.gui_time.value = self.frames[self.frame_idx]["t"]


def make_handler(controller: PhysicsViserController):
    class Handler(BaseHTTPRequestHandler):
        def _send_json(self, status: int, payload: Dict[str, Any]) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_OPTIONS(self) -> None:
            self._send_json(200, {"ok": True})

        def do_GET(self) -> None:
            if self.path == "/health":
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "engine": "sapien+viser",
                        "viserUrl": controller.viser_url,
                        "viserVersion": getattr(viser, "__version__", "1.x"),
                    },
                )
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:
            if self.path != "/simulate":
                self._send_json(404, {"error": "Not found"})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(length).decode("utf-8"))
                spec = body.get("spec", body)
                precomputed_frames = body.get("frames")
                if isinstance(precomputed_frames, list) and len(precomputed_frames) > 0:
                    sim_out = {
                        "frames": precomputed_frames,
                        "events": body.get("events") or [],
                        "sapienVersion": "analytic",
                    }
                    note = (
                        f"解析力学求解 + Viser {getattr(viser, '__version__', '1.x')} 实时三维渲染"
                    )
                else:
                    sim_out = simulate_with_sapien(spec)
                    note = (
                        f"SAPIEN {sim_out['sapienVersion']} 物理引擎 + "
                        f"Viser {getattr(viser, '__version__', '1.x')} 实时三维渲染"
                    )
                controller.load_simulation(spec, sim_out)
                self._send_json(
                    200,
                    {
                        "engine": "sapien+viser",
                        "viserUrl": controller.viser_url,
                        "engineNote": note,
                        "frames": sim_out["frames"],
                        "events": sim_out["events"],
                    },
                )
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})

        def log_message(self, fmt: str, *args: Any) -> None:
            pass

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description="Zhixu SAPIEN + Viser Physics Sim Server")
    parser.add_argument("--api-host", default=os.environ.get("ZHIXU_PHYSICS_SIM_HOST", "127.0.0.1"))
    parser.add_argument(
        "--api-port", type=int, default=int(os.environ.get("ZHIXU_PHYSICS_SIM_PORT", "8765"))
    )
    parser.add_argument("--viser-host", default=os.environ.get("ZHIXU_VISER_HOST", "0.0.0.0"))
    parser.add_argument(
        "--viser-port", type=int, default=int(os.environ.get("ZHIXU_VISER_PORT", "8080"))
    )
    parser.add_argument(
        "--public-viser-url", default=os.environ.get("ZHIXU_VISER_PUBLIC_URL", "")
    )
    args = parser.parse_args()

    public_url = args.public_viser_url or f"http://127.0.0.1:{args.viser_port}"
    controller = PhysicsViserController(args.viser_host, args.viser_port, public_url)
    httpd = ThreadingHTTPServer((args.api_host, args.api_port), make_handler(controller))
    print(
        f"[physics-sim] SAPIEN + Viser ready | API: http://{args.api_host}:{args.api_port} | Viser: {public_url}",
        flush=True,
    )
    httpd.serve_forever()


if __name__ == "__main__":
    main()
