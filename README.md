# Begena Trainer · በገና መለማመጃ

A zero-build, bilingual (**English / አማርኛ**) browser instrument, webcam hand-tracking trainer, and guided *mezmur* library for the Ethiopian ten-string **begena** (*በገና*).

---

## Features

- **Playable Ten-String Begena (`samples` + `synth` modes)**
  - **Recorded Samples**: 17 studio-recorded string samples (`A1`–`C♯3`) with cut-off detection, attack normalization, smooth tail tapering, and RMS-matched overlap-add extension.
  - **Physical Web Audio Synth**: Toggleable Karplus-Strong `AudioWorklet` synthesizer featuring adjustable leather-pad **enzira** buzz and rattle parameters plus room convolution.
- **On-Device Webcam Hand Tracking**
  - Powered by MediaPipe Hand Landmarker (bundled locally in `mediapipe/` for offline use, with CDN fallback).
  - Supports **Left** or **Right** playing hand, front/back camera switching, adjustable curl sensitivity, arm-motion stabilization, coupled ring/pinky isolation, accidental multi-finger suppression, fast same-finger repeats, and **closed-fist damping** with the free hand.
- **Structured Learn Library (Exercises & Full Mezmurs)**
  - **4 Progressive Exercises**: *Finger Training*, *Scale Exercises*, *General finger drills*, and *Prayer cadences*.
  - **9 Guided Songs & Mezmurs** with **per-key aligned Amharic / Ge'ez syllables**, demo playback, click-to-seek steps, and end-of-session accuracy breakdowns:
    - *Abatachin (Selamta)* (`አባታችን · ሰላምታ`)
    - *Begetesemani* (`በጌቴ ሴማኒ`)
    - *Our Father (Temesgen)* (`አባታችን · ተመስገን`)
    - *Selam Leki* (`ሰላም ለኪ`)
    - *Hode Limed* (`ሆዴ ልመድ`)
    - *Aba Gragn* (`አባ ግራኝ`)
    - *Yibellahalla* (`ይበላሃላ`)
    - *Tew Simagn Hageray* (`ተው ስማኝ ሀገሬ`)
    - *Fikirna Selamin* (`ፍቅርና ሰላምን`)
- **Traditional Qenet & Per-String Tuning**
  - **7 Qenet Presets**: *Selamta* (`ሰላምታ`), *Wanen / Tizita* (`ዋኔን`), *Tizita minor* (`ትዝታ ማይነር`), *Ambassel* (`አምባሰል`), *Anchihoye* (`አንቺሆዬ`), *Bati major* (`ባቲ ሜጀር`), and *Bati minor* (`ባቲ ማይነር`).
  - Root pitch transposition (`A1`–`G3`) and an interactive per-string tuning tray (semitones, cents, and mute/active toggles).
- **Custom Score Importer (`.txt` / `.json`)**
  - Paste or upload finger (`1–5`) or string (`1–10`) notation and save scores locally in your browser.
- **Stage Recording & Bilingual Customization**
  - Capture audio or stage video takes (optionally including camera inset) locally with no account or backend required.
  - **Dark & Light** themes, **English / አማርኛ** toggle, and **5 traditional wood & hide finishes** (*Wanza*, *Weyra*, *Debr*, *Brana*, *Meskel*) adorned with Ethiopian Orthodox cross motifs.

---

## Quick Start

No bundler or external npm dependencies are required. The local server uses [Bun](https://bun.sh/).

```bash
git clone https://github.com/Hosea174/begena-trainer.git
cd begena-trainer
bun run dev
```

Then open **http://127.0.0.1:5173** in your browser.

- Set `PORT` to run on a different port (`PORT=8080 bun run dev`).
- Since all source files use standard ES modules, you can also serve the folder from any static HTTPS host. (**Webcam access and `AudioWorklet` require `localhost` or `HTTPS`.**)

---

## Controls

| Input | Action |
|---|---|
| **Keys `1`–`5`** | Pluck played strings (`1, 4, 6, 8, 10`) — defaults to pinky-to-thumb (`1=pinky` … `5=thumb`), reversible in **Settings** |
| **Keys `Q`–`T`** | Pluck paired rest strings (`2, 3, 5, 7, 9`) when enabled |
| **`Shift` + Key** | Stronger pluck velocity |
| **`Space`** | Damp / silence all strings |
| **Click / Drag** | Pluck individual strings or strum across strings (mobile/small screens show dedicated touch keys below the bridge) |
| **Webcam** | Show the back of your playing hand and curl fingers toward the palm to pluck; close your other hand into a fist to damp |

---

## Custom Score Notation

Open **Import** (`አስገባ`) to practice your own notation:

- **Finger mode (`1–5`)**: `1` = thumb through `5` = pinky (mapped to played strings `1, 4, 6, 8, 10`). Spaces group beats, line breaks create practice lines, and `-` marks a pause.
- **String mode (`1–10`)**: Separate physical string numbers with spaces, commas, pipes (`|`), or line breaks.

Example `.json` score:

```json
{
  "title": "Five-finger warm-up",
  "mode": "finger",
  "preset": "selamta",
  "tempo": 72,
  "notes": "231 542\n245 132"
}
```

---

## Project Structure

```text
begena-trainer/
├── index.html                  # App markup, SVG begena artwork, and dialogs
├── styles.css                  # Themes, skins, stage styling, and lesson strip layout
├── app.js                      # UI state, localization, settings, and render loop
├── engine.js                   # Web Audio engine, sample DSP, qenet presets, and input bindings
├── audio/
│   └── ks-processor.worklet.js # Karplus-Strong physical model & enzira leather-buzz worklet
├── media.js                    # MediaPipe hand tracker, curl detector, and MediaRecorder takes
├── stage-fx.js                 # Live canvas background, hand overlay, and vibrating string physics
├── study.js                    # Learn library, per-key lyric ribbon, demo player, and session report
├── lessons.js                  # Built-in exercises, full mezmur scores, and Temesgen lesson refs
├── notes.js                    # Finger/string notation parser and .txt/.json score loader
├── takes-ui.js                 # Audio/video recording controls and browser take drawer
├── tour.js                     # Guided spotlight tour
├── server.js                   # Zero-dependency Bun static dev server
├── samples/play-begena/        # 17 recorded begena string MP3 samples
├── mediapipe/                  # Bundled MediaPipe Vision WASM runtime & hand_landmarker.task
└── fonts/                      # Bundled Inter font and SIL OFL 1.1 license
```

---

## Hand-Tracking Diagnostics

While running with the camera enabled, open the browser DevTools console and use `window.begenaTrace` to capture raw landmark telemetry for calibration or bug reports:

```js
begenaTrace.start() // Pluck each finger a few times
begenaTrace.stop()  // Downloads a local begena-hand-trace-*.json snapshot
begenaTrace.stats   // Inspect live thresholds, adaptive gains, and palm/arm motion state
```

---

## Credits & Third-Party Notices

- **Reference Instrument & Musical Traditions**: Inspired by traditional Ethiopian Orthodox Tewahdo begena pedagogy, the [Makense Begena Trainer](https://begena.makense.org/), and [Temesgen Hussein's Begena Course](https://www.temesgen.com/learn/begena).
- **Hand Tracking**: Powered by [MediaPipe Hands / Tasks Vision](https://developers.google.com/mediapipe) (Apache-2.0).
- **Typography**: Bundled `Inter` font licensed under the SIL Open Font License 1.1 (see [fonts/OFL.txt](fonts/OFL.txt)).

---

## Contributing

Issues and pull requests are welcome! When adding or editing built-in scores in `lessons.js`, make sure every line's syllable array matches the count of playable notes (`notes !== "-"`).

## License

Released under the [MIT License](LICENSE).
