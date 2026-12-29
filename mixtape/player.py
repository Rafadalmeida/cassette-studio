"""Non-blocking real-time audio player with pause/resume/stop and progress."""

import threading
import numpy as np
from .audio_dsp import SR


class PlaybackController:
    def __init__(self):
        self._lock = threading.Lock()
        self._stream = None
        self._audio = None
        self._pos = 0
        self._paused = False
        self._state = "idle"  # idle | playing | paused
        self._label = ""

    def _close_stream(self):
        if self._stream is not None:
            try:
                self._stream.stop()
                self._stream.close()
            except Exception:
                pass
            self._stream = None

    def play(self, audio: np.ndarray, label: str):
        try:
            import sounddevice as sd
        except ImportError as exc:
            raise RuntimeError("Biblioteca 'sounddevice' em falta. Instala com: pip install sounddevice") from exc

        if audio is None or len(audio) == 0:
            raise ValueError("Áudio vazio para reproduzir.")

        audio = np.asarray(audio, dtype="float32")
        if audio.ndim == 1:
            audio = np.column_stack([audio, audio])

        with self._lock:
            self._close_stream()
            self._audio = audio
            self._pos = 0
            self._paused = False
            self._state = "playing"
            self._label = label

            def callback(outdata, frames, _time, _status):
                with self._lock:
                    if self._paused or self._audio is None:
                        outdata.fill(0)
                        return
                    end = min(self._pos + frames, len(self._audio))
                    chunk = self._audio[self._pos:end]
                    outdata[: len(chunk)] = chunk
                    if len(chunk) < frames:
                        outdata[len(chunk) :].fill(0)
                        self._pos = len(self._audio)
                        self._state = "idle"
                        raise sd.CallbackStop()
                    self._pos = end

            def finished():
                with self._lock:
                    if self._pos >= (len(self._audio) if self._audio is not None else 0):
                        self._state = "idle"

            self._stream = sd.OutputStream(
                samplerate=SR,
                channels=2,
                dtype="float32",
                callback=callback,
                finished_callback=finished,
            )
            self._stream.start()

    def toggle_pause(self):
        with self._lock:
            if self._state == "playing":
                self._paused = True
                self._state = "paused"
            elif self._state == "paused":
                self._paused = False
                self._state = "playing"
            return self.status()

    def stop(self):
        with self._lock:
            self._close_stream()
            self._audio = None
            self._pos = 0
            self._paused = False
            self._state = "idle"
            self._label = ""
            return self.status()

    def status(self):
        total_sec = len(self._audio) / SR if self._audio is not None else 0.0
        elapsed_sec = self._pos / SR if self._audio is not None else 0.0
        return {
            "state": self._state,
            "label": self._label,
            "elapsed_sec": round(elapsed_sec, 2),
            "total_sec": round(total_sec, 2),
            "progress": round(elapsed_sec / total_sec, 4) if total_sec > 0 else 0.0,
        }
