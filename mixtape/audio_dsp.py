"""Core audio analysis, tape-tailored DSP mastering, and WAV export."""

from dataclasses import dataclass, field
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d
import soundfile as sf

try:
    import pyloudnorm as pyln
except ImportError:
    pyln = None

from .presets import TAPES

SR = 44100
REF_DBFS = -18.0  # 0 VU (Dolby reference level) in dBFS
SAFETY_SEC = 20   # leader / tape length margin per side

_FFMPEG = None
_NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def db(x):
    return 20 * np.log10(np.maximum(x, 1e-12))


def lin(d):
    return 10 ** (d / 20)


def mmss(s):
    s = int(round(max(0.0, s)))
    return f"{s // 60:02d}:{s % 60:02d}"


def get_ffmpeg():
    """Find ffmpeg on PATH or via imageio-ffmpeg (auto-installed if missing)."""
    global _FFMPEG
    if _FFMPEG:
        return _FFMPEG
    _FFMPEG = shutil.which("ffmpeg")
    if not _FFMPEG:
        try:
            import imageio_ffmpeg
        except ImportError:
            print("A instalar ffmpeg (imageio-ffmpeg), só da primeira vez...")
            last_err = ""
            for extra in ([], ["--user"], ["--break-system-packages"]):
                r = subprocess.run(
                    [sys.executable, "-m", "pip", "install", "imageio-ffmpeg", *extra],
                    capture_output=True,
                    text=True,
                    creationflags=_NOWIN,
                )
                if r.returncode == 0:
                    break
                last_err = r.stderr[-800:]
            else:
                raise RuntimeError(
                    "Não consegui instalar o ffmpeg automaticamente.\n"
                    "Corre na Linha de Comandos: pip install imageio-ffmpeg\n\n" + last_err
                )
            import importlib
            import site

            importlib.invalidate_caches()
            if site.getusersitepackages() not in sys.path:
                sys.path.append(site.getusersitepackages())
            import imageio_ffmpeg
        _FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
    return _FFMPEG


def load_audio(path):
    """Return float32 stereo array (n, 2) resampled to 44.1 kHz."""
    try:
        data, sr = sf.read(path, dtype="float32", always_2d=True)
    except Exception:
        ff = get_ffmpeg()
        fd, tmp = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            r = subprocess.run(
                [ff, "-y", "-loglevel", "error", "-i", path, "-vn", "-ac", "2", "-ar", str(SR), "-c:a", "pcm_f32le", tmp],
                capture_output=True,
                text=True,
                creationflags=_NOWIN,
            )
            if r.returncode != 0:
                raise RuntimeError(f"ffmpeg não conseguiu ler {os.path.basename(path)}:\n{r.stderr}")
            data, sr = sf.read(tmp, dtype="float32", always_2d=True)
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)

    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    data = data[:, :2]
    if sr != SR:
        g = np.gcd(sr, SR)
        data = signal.resample_poly(data, SR // g, sr // g, axis=0).astype("float32")
    return data


@dataclass
class Track:
    path: str
    audio: np.ndarray = field(default=None, repr=False)
    title: str = ""
    dur: float = 0.0
    peak: float = 0.0
    rms: float = 0.0
    lufs: float = 0.0
    lra: float = 0.0

    def to_dict(self):
        return {
            "path": self.path,
            "title": self.title,
            "dur": round(self.dur, 3),
            "peak": round(self.peak, 2),
            "rms": round(self.rms, 2),
            "lufs": round(self.lufs, 2),
            "lra": round(self.lra, 2),
        }


def short_term_loudness(x, win=3.0, hop=1.0):
    b, a = signal.butter(2, 60 / (SR / 2), "high")
    y = signal.lfilter(b, a, x.mean(axis=1))
    n, h = int(win * SR), int(hop * SR)
    vals = [db(np.sqrt(np.mean(y[i : i + n] ** 2))) for i in range(0, max(1, len(y) - n), h)]
    return np.array(vals)


def analyze(path):
    a = load_audio(path)
    t = Track(path, a, os.path.splitext(os.path.basename(path))[0])
    t.dur = len(a) / SR
    t.peak = float(db(np.abs(a).max()))
    t.rms = float(db(np.sqrt(np.mean(a ** 2))))
    if pyln and t.dur > 0.5:
        t.lufs = float(pyln.Meter(SR).integrated_loudness(a))
    else:
        t.lufs = t.rms - 3.0
    st = short_term_loudness(a)
    st = st[st > st.max() - 40] if len(st) else st
    t.lra = float(np.percentile(st, 95) - np.percentile(st, 10)) if len(st) > 2 else 0.0
    t.audio = None
    return t


def side_seconds(tape):
    tape_str = str(tape).strip()
    try:
        side_min = float(tape_str)
    except ValueError:
        side_min = TAPES.get(tape_str.upper())
    if side_min is None or side_min <= 0:
        raise ValueError(f"Fita desconhecida: {tape}")
    return max(10.0, side_min * 60 - SAFETY_SEC)


def side_total(lst, gap, crossfade=0.0):
    if not lst:
        return 0.0
    return sum(t.dur for t in lst) + (len(lst) - 1) * (-crossfade if crossfade else gap)


def fit_sides(tracks, side_sec, gap, mode="ordem", crossfade=0.0):
    def total(lst):
        return side_total(lst, gap, crossfade)

    if mode == "ordem":
        a, b = [], []
        for t in tracks:
            (a if total(a + [t]) <= side_sec and not b else b).append(t)
    else:
        a, b = [], []
        for t in sorted(tracks, key=lambda t: -t.dur):
            (a if total(a) <= total(b) else b).append(t)
        order = {id(t): i for i, t in enumerate(tracks)}
        a.sort(key=lambda t: order[id(t)])
        b.sort(key=lambda t: order[id(t)])

    return a, b


def gain_to_target(t, norm, ceiling):
    if norm == "peak":
        return ceiling - t.peak
    if norm == "vu":
        return REF_DBFS - t.rms
    return (REF_DBFS - 2.0) - t.lufs


def compress(x, thresh_db, ratio=3.0, knee=6.0, att=0.005, rel=0.15):
    env = np.sqrt(np.mean(x ** 2, axis=1))
    a_att, a_rel = np.exp(-1 / (att * SR)), np.exp(-1 / (rel * SR))
    sm = signal.lfilter([1 - a_rel], [1, -a_rel], env)
    sm = np.maximum(sm, signal.lfilter([1 - a_att], [1, -a_att], env))
    lv = db(sm)
    over = lv - thresh_db
    gr = np.where(
        over <= -knee / 2,
        0,
        np.where(
            over >= knee / 2,
            over * (1 - 1 / ratio),
            (1 - 1 / ratio) * (over + knee / 2) ** 2 / (2 * knee),
        ),
    )
    return x * lin(-gr)[:, None]


def upward(x, floor_db, max_boost=10.0, rel=0.4):
    env = np.sqrt(np.mean(x ** 2, axis=1))
    a = np.exp(-1 / (rel * SR))
    lv = db(signal.lfilter([1 - a], [1, -a], env))
    boost = np.clip((floor_db - lv) * 0.5, 0, max_boost)
    boost[lv < floor_db - 30] = 0
    return x * lin(boost)[:, None]


def limiter(x, ceiling_db, look=0.002, rel=0.08):
    c = lin(ceiling_db)
    n = int(look * SR)
    pk = maximum_filter1d(np.abs(x).max(axis=1), size=2 * n + 1)
    g = np.minimum(1, c / np.maximum(pk, 1e-9))
    a = np.exp(-1 / (rel * SR))
    gs = np.minimum(g, signal.lfilter([1 - a], [1, -a], g - 1) + 1)
    return np.clip(x * gs[:, None], -c, c)


def hf_protect(x, tau_us):
    fc = 1 / (2 * np.pi * tau_us * 1e-6)
    b, a = signal.butter(1, min(fc * 3, SR / 2 - 1) / (SR / 2), "high")
    hi = signal.lfilter(b, a, x, axis=0)
    hi_lim = compress(hi, REF_DBFS - 10, ratio=4, knee=6)
    return x - hi + hi_lim


def process_track(t, cfg):
    ceiling = REF_DBFS + cfg["mol"]
    floor = REF_DBFS - cfg["snr"] + 12
    x = t.audio if t.audio is not None else load_audio(t.path)
    if cfg.get("mono"):
        x = np.repeat(x.mean(axis=1, keepdims=True), 2, axis=1)
    if cfg.get("lowcut"):
        x = signal.sosfilt(signal.butter(2, cfg["lowcut"] / (SR / 2), "high", output="sos"), x, axis=0)
    if cfg.get("highcut") and cfg["highcut"] < SR / 2:
        x = signal.sosfilt(signal.butter(4, cfg["highcut"] / (SR / 2), "low", output="sos"), x, axis=0)
    pk, rms = db(np.abs(x).max()), db(np.sqrt(np.mean(x ** 2)))
    t2 = Track(t.path, x, t.title, t.dur, pk, rms, t.lufs + (rms - t.rms), t.lra)
    x = x * lin(gain_to_target(t2, cfg["norm"], ceiling))
    if cfg.get("compress", True):
        x = compress(x, REF_DBFS + cfg["mol"] - 6, ratio=cfg["ratio"])
        x = upward(x, floor)
    if cfg.get("hf_protect"):
        x = hf_protect(x, cfg["hf_protect"])
    return limiter(x, ceiling).astype("float32")


def build_side(tracks, cfg, side_sec):
    out = np.zeros((0, 2), "float32")
    marks = []
    crossfade = float(cfg.get("crossfade", 0.0) or 0.0)
    gap = 0.0 if crossfade > 0 else float(cfg.get("gap", 3.0) or 0.0)
    fade_end = float(cfg.get("fade_end", 0.0) or 0.0)

    for t in tracks:
        x = process_track(t, cfg)
        if out.size and crossfade > 0:
            n = min(int(crossfade * SR), len(out), len(x))
            r = np.linspace(0, 1, n, dtype="float32")[:, None]
            start = len(out) - n
            out[-n:] = out[-n:] * np.cos(r * np.pi / 2) + x[:n] * np.sin(r * np.pi / 2)
            out = np.vstack([out, x[n:]])
        else:
            if out.size and gap > 0:
                out = np.vstack([out, np.zeros((int(gap * SR), 2), "float32")])
            start = len(out)
            out = np.vstack([out, x])
        marks.append((start / SR, t))

    lim = int(side_sec * SR)
    if cfg.get("trim") and len(out) > lim:
        out = out[:lim]
        fade = int(min(fade_end or 5, side_sec) * SR)
        out[-fade:] *= np.linspace(1, 0, fade, dtype="float32")[:, None]
    elif fade_end and len(out):
        fade = min(int(fade_end * SR), len(out))
        out[-fade:] *= np.linspace(1, 0, fade, dtype="float32")[:, None]
    if cfg.get("pad") and len(out) < lim:
        out = np.vstack([out, np.zeros((lim - len(out), 2), "float32")])
    return out, marks


def test_tone(freq, level_dbfs=REF_DBFS, sec=30):
    t = np.arange(int(sec * SR)) / SR
    s = (lin(level_dbfs) * np.sin(2 * np.pi * freq * t)).astype("float32")
    return np.column_stack([s, s])


def render(cfg, a, b, log_fn=print):
    """Render Side_A.wav, Side_B.wav, test_tone.wav, tracklist.txt, playlist.m3u8."""
    side_sec = side_seconds(cfg["tape"])
    out_dir = os.path.abspath(cfg["out"])
    os.makedirs(out_dir, exist_ok=True)
    log_fn(
        f"Fita {cfg['tape']}: {mmss(side_sec)} úteis por lado | "
        f"MOL +{cfg['mol']} dB | SNR {cfg['snr']} dB | gama útil {cfg['mol'] + cfg['snr']:.0f} dB"
    )

    tl, m3u, sides = [], ["#EXTM3U"], {}
    for name, lst in (("A", a), ("B", b)):
        if not lst:
            continue
        log_fn(f"A processar Lado {name} ({len(lst)} faixas)...")
        audio, marks = build_side(lst, cfg, side_sec)
        sides[name] = audio
        wav_path = os.path.join(out_dir, f"Side_{name}.wav")
        sf.write(wav_path, audio, SR, subtype="PCM_24")
        tl.append(f"LADO {name}  ({mmss(len(audio) / SR)} / {mmss(side_sec)})")
        for i, (st, t) in enumerate(marks, 1):
            tl.append(f"  {name}{i:02d}  {mmss(st)}  {t.title}  ({mmss(t.dur)})")
            m3u += [f"#EXTINF:{int(t.dur)},{t.title}", os.path.abspath(t.path)]
        tl.append("")

    sf.write(os.path.join(out_dir, "test_tone.wav"), test_tone(cfg["tone"], REF_DBFS), SR, subtype="PCM_24")
    with open(os.path.join(out_dir, "tracklist.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(tl))
    with open(os.path.join(out_dir, "playlist.m3u8"), "w", encoding="utf-8") as f:
        f.write("\n".join(m3u) + "\n")

    log_fn("\n" + "\n".join(tl))
    log_fn(f"Ficheiros prontos em {out_dir} (tom de teste: {cfg['tone']:.0f} Hz a 0 VU = {REF_DBFS} dBFS)")
    return sides
