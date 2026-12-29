"""Command-line interface compatible with the original mixtape mastering script."""

import argparse
import sys

from .audio_dsp import (
    REF_DBFS,
    SR,
    analyze,
    fit_sides,
    mmss,
    render,
    side_seconds,
    test_tone,
)
from .presets import PRESETS


def make_parser():
    p = argparse.ArgumentParser(description="Prepara masters de cassete a partir de ficheiros áudio.")
    p.add_argument("files", nargs="*")
    p.add_argument("--tape", default="C90", help="C46/C60/C90/C100/C110/C120 ou minutos por lado (ex: 47)")
    p.add_argument("--mol", type=float, default=6.0, help="M.O.L. da fita em dB acima de 0 VU")
    p.add_argument("--snr", type=float, default=56.0, help="S.N.R. da fita/deck em dB")
    p.add_argument("--norm", choices=["lufs", "peak", "vu"], default="lufs")
    p.add_argument("--no-compress", dest="compress", action="store_false")
    p.add_argument("--ratio", type=float, default=2.5)
    p.add_argument("--hf-protect", type=int, choices=[70, 120], help="protecção de agudos para 70 ou 120 µs")
    p.add_argument("--layout", choices=["ordem", "optimizar"], default="ordem")
    p.add_argument("--sides", help="lado de cada faixa, pela ordem dos ficheiros (ex: AAABBB) — anula --layout")
    p.add_argument("--gap", type=float, default=3.0, help="silêncio entre faixas (s)")
    p.add_argument("--crossfade", type=float, default=0.0, help="crossfade entre faixas (s); anula --gap")
    p.add_argument("--fade-end", type=float, default=0.0, help="fade-out no fim de cada lado (s)")
    p.add_argument("--trim", action="store_true", help="cortar (com fade) se exceder o lado")
    p.add_argument("--pad", action="store_true", help="preencher com silêncio até ao fim do lado")
    p.add_argument("--tone", type=float, default=400.0, help="freq. do tom de teste (400 Hz Dolby, 1 kHz)")
    p.add_argument("--out", default="mixtape")
    p.add_argument("--mono", action="store_true", help="somar a mono (gravadores mono)")
    p.add_argument("--lowcut", type=float, default=0, help="corte de graves (Hz)")
    p.add_argument("--highcut", type=float, default=0, help="corte de agudos (Hz)")
    p.add_argument("--preset", choices=list(PRESETS), help="aplica valores típicos de um gravador")
    p.add_argument("--play", choices=["A", "B"], help="reproduzir o lado em tempo real (gravação directa)")
    return p


def parse(argv=None):
    p = make_parser()
    pre, _ = p.parse_known_args(argv)
    if pre.preset:
        p.set_defaults(**PRESETS[pre.preset]["valores"])
        print(PRESETS[pre.preset]["nota"] + "\n")
    args = p.parse_args(argv)
    if args.crossfade:
        args.gap = 0
    return args


def run_cli(argv=None):
    args = parse(argv)
    if not args.files:
        sys.exit("Indica os ficheiros de áudio (ou corre sem argumentos para abrir a interface web).")
    side_sec = side_seconds(args.tape)
    print(f"{'Faixa':40s} {'Dur':>6s} {'Pico':>7s} {'RMS':>7s} {'LUFS':>7s} {'LRA':>5s}")
    tracks = []
    for f in args.files:
        t = analyze(f)
        tracks.append(t)
        print(f"{t.title[:40]:40s} {mmss(t.dur):>6s} {t.peak:7.1f} {t.rms:7.1f} {t.lufs:7.1f} {t.lra:5.1f}")
    print()

    if args.sides:
        s = args.sides.upper().replace(",", "").replace(" ", "")
        if len(s) != len(tracks) or set(s) - {"A", "B"}:
            sys.exit("--sides tem de ter uma letra A ou B por cada ficheiro.")
        a = [t for t, l in zip(tracks, s) if l == "A"]
        b = [t for t, l in zip(tracks, s) if l == "B"]
    else:
        a, b = fit_sides(tracks, side_sec, args.gap, args.layout, args.crossfade)

    for name, lst in (("A", a), ("B", b)):
        tot = sum(t.dur for t in lst) + max(0, len(lst) - 1) * (-args.crossfade if args.crossfade else args.gap)
        if tot > side_sec:
            print(f"⚠  Lado {name} excede a fita em {mmss(tot - side_sec)} — remove faixas, usa fita maior, ou --trim.", file=sys.stderr)

    cfg = vars(args)
    sides = render(cfg, a, b)

    if args.play and args.play in sides:
        import sounddevice as sd

        print("Calibração: tom de teste 30 s → ajusta o nível de gravação para 0 VU no deck.")
        sd.play(test_tone(args.tone, REF_DBFS), SR)
        sd.wait()
        input(f"Prepara o deck em REC e carrega Enter para tocar o lado {args.play}...")
        sd.play(sides[args.play], SR)
        sd.wait()
