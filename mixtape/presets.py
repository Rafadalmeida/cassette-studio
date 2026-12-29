"""Tape lengths and deck/cassette presets."""

TAPES = {
    "C46": 23,
    "C60": 30,
    "C90": 45,
    "C100": 50,
    "C110": 55,
    "C120": 60,
}

PRESETS = {
    "tipo-i-120": {
        "label": "Fita Tipo I — Normal (120 µs)",
        "valores": dict(
            mol=4.0,
            snr=52.0,
            mono=False,
            lowcut=0,
            highcut=0,
            hf_protect=120,
            ratio=2.5,
            norm="lufs",
            tone=400.0,
            gap=3.0,
            fade_end=0.0,
        ),
        "nota": (
            "Fita Tipo I (Ferric, 120 µs): perfil equilibrado para decks hi-fi comuns. "
            "Protecção de agudos 120 µs e limite de pico a +4 dB acima de 0 VU."
        ),
    },
    "tipo-ii-70": {
        "label": "Fita Tipo II — CrO₂ / High Bias (70 µs)",
        "valores": dict(
            mol=6.0,
            snr=58.0,
            mono=False,
            lowcut=0,
            highcut=0,
            hf_protect=70,
            ratio=2.2,
            norm="lufs",
            tone=400.0,
            gap=3.0,
            fade_end=0.0,
        ),
        "nota": (
            "Fita Tipo II (CrO₂, 70 µs): maior gama dinâmica (+6 dB MOL / 58 dB SNR) "
            "e melhor resposta de agudos com protecção calibrada a 70 µs."
        ),
    },
    "tipo-iv-70": {
        "label": "Fita Tipo IV — Metal (70 µs)",
        "valores": dict(
            mol=8.0,
            snr=60.0,
            mono=False,
            lowcut=0,
            highcut=0,
            hf_protect=70,
            ratio=2.0,
            norm="lufs",
            tone=400.0,
            gap=3.0,
            fade_end=0.0,
        ),
        "nota": (
            "Fita Tipo IV (Metal, 70 µs): headroom máximo (+8 dB MOL) e compressão mais ligeira "
            "para preservar transientes."
        ),
    },
    "silvano-fkpc717": {
        "label": "Silvano FKPC-717 (Portátil anos 70)",
        "valores": dict(
            mol=3.0,
            snr=45.0,
            mono=True,
            lowcut=80,
            highcut=9000,
            hf_protect=120,
            ratio=4.0,
            norm="lufs",
            tone=1000.0,
            gap=3.0,
            fade_end=3.0,
        ),
        "nota": (
            "Preset Silvano FKPC-717 (portátil dos anos 70): mono, fita tipo I (120 µs), "
            "gama 80 Hz–9 kHz, sem Dolby, provável ALC (nível automático).\n"
            "Áudio mais comprimido e nivelado para o ALC não 'bombear'."
        ),
    },
}
