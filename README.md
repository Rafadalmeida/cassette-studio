# Cassette Studio

An all-in-one analog **Mixtape Mastering** & **300 DPI J-Card Cover Creator** for recording compact cassettes from digital audio files and printing print-ready A4 inserts.

## Features

### 1. Analog Tape Audio Mastering (Python DSP)
- **Universal Audio Import:** Reads WAV, FLAC, MP3, M4A, AAC, APE, OGG, AIFF via `soundfile` with automatic `ffmpeg` fallback (`imageio-ffmpeg`), resampled to `44.1 kHz`.
- **Loudness & Dynamic Analysis:** Measures duration, peak (`dBFS`), RMS, integrated `LUFS` (`pyloudnorm`), and approximate loudness range (`LRA`).
- **Tape-Tailored Dynamics:**
  - Calibrated around **`0 VU = -18.0 dBFS`** (Dolby reference level).
  - **Ceiling:** `0 VU + M.O.L.` via look-ahead limiting (`limiter`).
  - **Noise Floor Lift:** Soft upward expansion (`upward`) to keep quiet passages above tape hiss (`0 VU - S.N.R. + 12 dB`).
  - **High-Frequency Protection:** Optional `70 µs` (Type II / IV) and `120 µs` (Type I) pre-emphasis treble protection (`hf_protect`).
  - **Side Fitting & Transitions:** Supports `C46`, `C60`, `C90`, `C100`, `C110`, `C120`, or custom minutes per side (with 20 s safety margin), order-preserving or balanced auto-fit, configurable gaps or equal-power crossfades, and end-of-side fade-out.
- **Direct-to-Deck Recording Console:** Generates `Side_A.wav`, `Side_B.wav` (24-bit PCM), `test_tone.wav` (`400 Hz` / `1 kHz` at `0 VU`), `tracklist.txt`, and `playlist.m3u8`, plus live playback with timer, pause/resume, and stop.
- **Full CLI Support:** Also works headlessly from the command line.

### 2. Print-Ready J-Card & Cassette Label Studio (HTML5 Canvas)
- **Auto-Synced Tracklists:** Automatically pulls Side A and Side B tracks (with optional track durations) directly into the cassette cover.
- **Exact Norelco Case Dimensions (300 DPI A4):**
  - **3-Panel J-Card:** `25.5 mm` back flap + `12.5 mm` spine + `65.0 mm` front cover × `101.5 mm` height (`3 mm` bleed + crop & dashed fold marks).
  - **4-Panel J-Card:** Adds a `63.0 mm` fold-out flap for longer tracklists.
  - **Optional Cassette Shell Labels:** `89.0 × 42.0 mm` Side A / Side B stickers on the same A4 sheet.
- **Typography & Artwork Controls:** Load any cover photo (zoom + vertical offset), choose fonts, styles (normal/bold/italic), metallic color palettes, letter spacing, and export **300 DPI PNG**, **PDF**, or print directly at **100% scale**.
- **Save / Load Projects:** Export `.mixtape.json` project files without bundling audio binaries.

---

## Installation

```bash
git clone https://github.com/Rafadalmeida/cassette-studio.git
cd cassette-studio
pip install -r requirements.txt
```

## Usage

### Web Studio (Recommended)
```bash
python app.py
```
Opens the local studio in your browser (`http://127.0.0.1:8765`).

### Command Line (CLI)
```bash
python app.py path/to/songs/*.flac --tape C90 --mol 6 --snr 58 --norm lufs --gap 3 --hf-protect 70 --out my_mixtape
```
Play directly to your cassette deck after generating:
```bash
python app.py path/to/songs/*.flac --preset tipo-ii-70 --play A
```

### Static Cover-Only Mode (GitHub Pages)
The `web/` folder works standalone without Python for designing and printing J-Card covers in any modern browser. You can enable **GitHub Pages** pointing to `/web` (or copy `web/` to `docs/`) to host the cover creator online.

---

## Printing Tips
1. Print at **100% / Actual Size** on **A4** paper (never "Fit to Page").
2. Use **160–220 g/m²** cardstock or matte photo paper for the J-Card.
3. Cut along the **outer black crop marks** and score/fold inward along the **red dashed marks**.

## License
MIT — see [LICENSE](LICENSE).
