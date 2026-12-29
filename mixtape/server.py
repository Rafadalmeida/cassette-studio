"""Local HTTP server and JSON API for Cassette Studio."""

import base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import mimetypes
import os
from pathlib import Path
import threading
import traceback
from urllib.parse import urlparse
import webbrowser

import numpy as np
import soundfile as sf

from .audio_dsp import (
    REF_DBFS,
    SAFETY_SEC,
    SR,
    Track,
    analyze,
    fit_sides,
    load_audio,
    render,
    side_seconds,
    test_tone,
)
from .player import PlaybackController
from .presets import PRESETS, TAPES

WEB_DIR = Path(__file__).resolve().parent.parent / "web"


class StudioState:
    def __init__(self):
        self.player = PlaybackController()
        self.tk_lock = threading.Lock()
        self.render_lock = threading.Lock()
        self.rendered_sides = {}  # {"A": np.ndarray, "B": np.ndarray}
        self.render_state = {
            "running": False,
            "done": False,
            "error": None,
            "logs": [],
            "out_dir": "",
            "available_sides": [],
        }

    def add_log(self, msg: str):
        with self.render_lock:
            self.render_state["logs"].append(str(msg))


STATE = StudioState()


def _pick_files_dialog():
    with STATE.tk_lock:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        try:
            root.attributes("-topmost", True)
        except Exception:
            pass
        files = filedialog.askopenfilenames(
            title="Escolhe as músicas",
            filetypes=[
                ("Áudio", "*.wav *.flac *.mp3 *.m4a *.aac *.ape *.ogg *.aiff *.wma"),
                ("Todos", "*.*"),
            ],
        )
        root.destroy()
        return list(files)


def _pick_folder_dialog(initial_dir=""):
    with STATE.tk_lock:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        try:
            root.attributes("-topmost", True)
        except Exception:
            pass
        folder = filedialog.askdirectory(
            title="Escolhe a pasta de saída",
            initialdir=initial_dir if initial_dir and os.path.isdir(initial_dir) else None,
        )
        root.destroy()
        return folder or ""


def _dict_to_track(item: dict) -> Track:
    return Track(
        path=item["path"],
        title=item.get("title") or os.path.splitext(os.path.basename(item["path"]))[0],
        dur=float(item.get("dur", 0.0)),
        peak=float(item.get("peak", 0.0)),
        rms=float(item.get("rms", 0.0)),
        lufs=float(item.get("lufs", 0.0)),
        lra=float(item.get("lra", 0.0)),
    )


class StudioHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        # Keep console output clean
        return

    def _send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def _serve_static(self, rel_path: str):
        if rel_path in ("", "/"):
            rel_path = "index.html"
        rel_path = rel_path.lstrip("/")
        target = (WEB_DIR / rel_path).resolve()
        if not str(target).startswith(str(WEB_DIR.resolve())) or not target.is_file():
            self.send_error(404, "Not found")
            return
        ctype, _ = mimetypes.guess_type(str(target))
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", (ctype or "application/octet-stream") + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/config":
            default_out = os.path.join(os.path.expanduser("~"), "Desktop", "mixtape")
            self._send_json(
                {
                    "tapes": TAPES,
                    "presets": PRESETS,
                    "ref_dbfs": REF_DBFS,
                    "safety_sec": SAFETY_SEC,
                    "default_out": default_out,
                }
            )
            return

        if parsed.path == "/api/player/status":
            self._send_json(STATE.player.status())
            return

        if parsed.path == "/api/render/status":
            with STATE.render_lock:
                self._send_json(dict(STATE.render_state))
            return

        self._serve_static(parsed.path)

    def do_POST(self):
        parsed = urlparse(self.path)
        try:
            if parsed.path == "/api/pick-files":
                paths = _pick_files_dialog()
                tracks, errors = [], []
                for p in paths:
                    try:
                        tracks.append(analyze(p).to_dict())
                    except Exception as exc:
                        errors.append({"path": p, "error": str(exc)})
                self._send_json({"tracks": tracks, "errors": errors})
                return

            if parsed.path == "/api/pick-folder":
                body = self._read_json()
                folder = _pick_folder_dialog(body.get("initial_dir", ""))
                self._send_json({"folder": folder})
                return

            if parsed.path == "/api/analyze-paths":
                body = self._read_json()
                tracks, errors = [], []
                for p in body.get("paths", []):
                    try:
                        tracks.append(analyze(p).to_dict())
                    except Exception as exc:
                        errors.append({"path": p, "error": str(exc)})
                self._send_json({"tracks": tracks, "errors": errors})
                return

            if parsed.path == "/api/auto-fit":
                body = self._read_json()
                raw_tracks = body.get("tracks", [])
                objs = [_dict_to_track(item) for item in raw_tracks]
                side_sec = side_seconds(body.get("tape", "C90"))
                gap = float(body.get("gap", 3.0))
                crossfade = float(body.get("crossfade", 0.0))
                mode = body.get("layout", "ordem")
                a, b = fit_sides(objs, side_sec, gap, mode, crossfade)
                self._send_json(
                    {
                        "A": [t.to_dict() for t in a],
                        "B": [t.to_dict() for t in b],
                        "side_sec": side_sec,
                    }
                )
                return

            if parsed.path == "/api/render":
                body = self._read_json()
                with STATE.render_lock:
                    if STATE.render_state["running"]:
                        self._send_json({"error": "Já existe uma masterização em curso."}, status=409)
                        return
                    STATE.render_state = {
                        "running": True,
                        "done": False,
                        "error": None,
                        "logs": ["A iniciar masterização..."],
                        "out_dir": os.path.abspath(body["config"]["out"]),
                        "available_sides": [],
                    }

                cfg = body["config"]
                a_tracks = [_dict_to_track(x) for x in body.get("sides", {}).get("A", [])]
                b_tracks = [_dict_to_track(x) for x in body.get("sides", {}).get("B", [])]

                def worker():
                    try:
                        sides = render(cfg, a_tracks, b_tracks, log_fn=STATE.add_log)
                        with STATE.render_lock:
                            STATE.rendered_sides = sides
                            STATE.render_state["running"] = False
                            STATE.render_state["done"] = True
                            STATE.render_state["available_sides"] = list(sides.keys())
                    except Exception as exc:
                        STATE.add_log("ERRO:\n" + traceback.format_exc())
                        with STATE.render_lock:
                            STATE.render_state["running"] = False
                            STATE.render_state["done"] = True
                            STATE.render_state["error"] = str(exc)

                threading.Thread(target=worker, daemon=True).start()
                self._send_json({"started": True})
                return

            if parsed.path == "/api/preview-track":
                body = self._read_json()
                path = body.get("path", "")
                title = body.get("title") or os.path.basename(path)
                def _play_excerpt():
                    x = load_audio(path)
                    st = int(len(x) * 0.33)
                    excerpt = x[st : st + 20 * SR].copy()
                    f = min(int(0.5 * SR), len(excerpt) // 2)
                    if f > 0:
                        excerpt[:f] *= np.linspace(0, 1, f, dtype="float32")[:, None]
                        excerpt[-f:] *= np.linspace(1, 0, f, dtype="float32")[:, None]
                    STATE.player.play(excerpt, f"Excerto: {title}")

                threading.Thread(target=_play_excerpt, daemon=True).start()
                self._send_json({"ok": True})
                return

            if parsed.path == "/api/play-tone":
                body = self._read_json()
                freq = float(body.get("freq", 400.0))
                tone = test_tone(freq, REF_DBFS, sec=30)
                STATE.player.play(tone, f"Tom de calibração {freq:.0f} Hz (0 VU)")
                self._send_json(STATE.player.status())
                return

            if parsed.path == "/api/play-side":
                body = self._read_json()
                side = body.get("side", "A").upper()
                out_dir = body.get("out", "")
                audio = STATE.rendered_sides.get(side)
                if audio is None and out_dir:
                    wav_path = os.path.join(os.path.abspath(out_dir), f"Side_{side}.wav")
                    if os.path.isfile(wav_path):
                        audio, _ = sf.read(wav_path, dtype="float32", always_2d=True)
                if audio is None:
                    self._send_json({"error": f"Lado {side} ainda não foi gerado."}, status=400)
                    return
                STATE.player.play(audio, f"Gravação Lado {side}")
                self._send_json(STATE.player.status())
                return

            if parsed.path == "/api/player/pause":
                self._send_json(STATE.player.toggle_pause())
                return

            if parsed.path == "/api/player/stop":
                self._send_json(STATE.player.stop())
                return

            if parsed.path == "/api/save-cover":
                body = self._read_json()
                out_dir = os.path.abspath(body.get("out") or os.path.join(os.path.expanduser("~"), "Desktop", "mixtape"))
                os.makedirs(out_dir, exist_ok=True)
                data_url = body["png_data_url"]
                b64_part = data_url.split(",", 1)[1] if "," in data_url else data_url
                raw_png = base64.b64decode(b64_part)

                png_path = os.path.join(out_dir, "capa-cassete-A4.png")
                with open(png_path, "wb") as f:
                    f.write(raw_png)

                saved = [png_path]
                try:
                    from PIL import Image

                    im = Image.open(io.BytesIO(raw_png)).convert("RGB")
                    pdf_path = os.path.join(out_dir, "capa-cassete-A4.pdf")
                    im.save(pdf_path, "PDF", resolution=300.0)
                    saved.append(pdf_path)
                except Exception:
                    pass

                self._send_json({"saved": saved, "out_dir": out_dir})
                return

            self._send_json({"error": "Endpoint desconhecido."}, status=404)
        except Exception as exc:
            self._send_json({"error": str(exc)}, status=500)


def run_server(port: int = 8765, open_browser: bool = True):
    try:
        server = ThreadingHTTPServer(("127.0.0.1", port), StudioHandler)
    except OSError:
        server = ThreadingHTTPServer(("127.0.0.1", 0), StudioHandler)

    actual_port = server.server_address[1]
    url = f"http://127.0.0.1:{actual_port}/"
    print(f"Cassette Studio ativo em {url}")
    print("Carrega Ctrl+C para encerrar.")
    if open_browser:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nA encerrar Cassette Studio...")
    finally:
        STATE.player.stop()
        server.server_close()
