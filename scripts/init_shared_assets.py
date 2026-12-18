"""Generate lightweight placeholder shared assets (2D SVG cutouts + SFX/BGM/Room Tone WAVs)."""

from __future__ import annotations

import subprocess
from pathlib import Path

from pipeline_common import ASSETS_SHARED_DIR, run_guarded


CLOCK_MELTING_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <defs>
    <radialGradient id="clockFace" cx="50%" cy="45%" r="55%">
      <stop offset="0%" stop-color="#fff8ea"/>
      <stop offset="100%" stop-color="#e8d2ad"/>
    </radialGradient>
  </defs>
  <circle cx="200" cy="185" r="138" fill="#8b4d2b"/>
  <circle cx="200" cy="185" r="118" fill="url(#clockFace)"/>
  <!-- Melting drip bottom -->
  <path d="M 110 278 Q 130 355 152 308 Q 178 380 205 316 Q 236 372 256 300 Q 280 342 292 276 Z" fill="#8b4d2b"/>
  <path d="M 140 282 Q 160 335 178 292 Q 204 345 224 290 Z" fill="#f1dfb8"/>
  <!-- Clock ticks -->
  <g stroke="#4a2c1a" stroke-width="6" stroke-linecap="round">
    <line x1="200" y1="84" x2="200" y2="104"/>
    <line x1="200" y1="266" x2="200" y2="286"/>
    <line x1="99" y1="185" x2="119" y2="185"/>
    <line x1="281" y1="185" x2="301" y2="185"/>
  </g>
  <!-- Hands -->
  <line x1="200" y1="185" x2="200" y2="116" stroke="#2c1910" stroke-width="9" stroke-linecap="round"/>
  <line x1="200" y1="185" x2="258" y2="210" stroke="#b55233" stroke-width="7" stroke-linecap="round"/>
  <circle cx="200" cy="185" r="11" fill="#2c1910"/>
</svg>
"""

BRAIN_MEMORY_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <circle cx="200" cy="200" r="160" fill="#32423d"/>
  <g fill="#f0b36e" stroke="#f7e3c4" stroke-width="4">
    <path d="M 135 235 C 95 235, 92 175, 125 162 C 118 124, 158 98, 195 112 C 202 108, 200 262, 195 262 C 165 262, 155 246, 135 235 Z"/>
    <path d="M 265 235 C 305 235, 308 175, 275 162 C 282 124, 242 98, 205 112 C 198 108, 200 262, 205 262 C 235 262, 245 246, 265 235 Z"/>
  </g>
  <!-- Sparkles -->
  <g fill="#ffe2a8">
    <circle cx="152" cy="168" r="9"/>
    <circle cx="246" cy="156" r="11"/>
    <circle cx="232" cy="212" r="8"/>
    <circle cx="164" cy="214" r="7"/>
  </g>
</svg>
"""


def _gen_wav(args: list[str], out_path: Path) -> None:
    if out_path.exists():
        return
    out_path.parent.mkdir(parents=True, exist_ok=True)
    run_guarded(["ffmpeg", "-y", *args, "-ar", "48000", "-ac", "2", str(out_path)])


def ensure_shared_assets() -> None:
    objects_dir = ASSETS_SHARED_DIR / "objects"
    objects_dir.mkdir(parents=True, exist_ok=True)
    placeholders_dir = ASSETS_SHARED_DIR / "placeholders"
    placeholders_dir.mkdir(parents=True, exist_ok=True)
    (placeholders_dir / "clock_melting.svg").write_text(CLOCK_MELTING_SVG, encoding="utf-8")
    (placeholders_dir / "brain_memory.svg").write_text(BRAIN_MEMORY_SVG, encoding="utf-8")

    audio_dir = ASSETS_SHARED_DIR / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)

    # 1. Warm room tone (65s pink-ish low-passed noise)
    _gen_wav(
        [
            "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.04:duration=65",
            "-af", "lowpass=f=450,highpass=f=60",
        ],
        audio_dir / "room_tone.wav",
    )

    # 2. Soft whoosh transition SFX (0.9s filtered noise sweep)
    _gen_wav(
        [
            "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.35:duration=0.9",
            "-af", "bandpass=f=520:width_type=h:w=380,afade=t=in:ss=0:d=0.2,afade=t=out:st=0.45:d=0.45",
        ],
        audio_dir / "whoosh_soft.wav",
    )

    # 3. Warm acoustic-like ambient BGM pad loop (65s gentle warm chord pad)
    _gen_wav(
        [
            "-f", "lavfi", "-i", "sine=frequency=220:duration=65",
            "-f", "lavfi", "-i", "sine=frequency=277.18:duration=65",
            "-f", "lavfi", "-i", "sine=frequency=329.63:duration=65",
            "-filter_complex",
            "[0:a][1:a][2:a]amix=inputs=3:weights=0.4 0.3 0.3,lowpass=f=700,tremolo=f=0.25:d=0.35,volume=0.25,afade=t=in:ss=0:d=1.5,afade=t=out:st=63:d=2",
        ],
        audio_dir / "bgm_warm_lofi.wav",
    )

    # 4. Crisp paper flip SFX (0.35s)
    _gen_wav(
        [
            "-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.32:duration=0.35",
            "-af", "bandpass=f=1450:width_type=h:w=900,afade=t=in:ss=0:d=0.04,afade=t=out:st=0.14:d=0.21",
        ],
        audio_dir / "paper_flip.wav",
    )

    # 5. Warm wood pop SFX (0.22s)
    _gen_wav(
        [
            "-f", "lavfi", "-i", "sine=frequency=340:duration=0.22",
            "-af", "asetrate=48000*1.12,aresample=48000,afade=t=in:ss=0:d=0.01,afade=t=out:st=0.05:d=0.17,volume=0.45",
        ],
        audio_dir / "pop_wood.wav",
    )

    # 6. Warm sparkle reveal SFX (0.6s gentle harmonic chime)
    _gen_wav(
        [
            "-f", "lavfi", "-i", "sine=frequency=659.25:duration=0.6",
            "-f", "lavfi", "-i", "sine=frequency=987.77:duration=0.6",
            "-filter_complex",
            "[0:a][1:a]amix=inputs=2:weights=0.5 0.5,afade=t=in:ss=0:d=0.03,afade=t=out:st=0.15:d=0.45,volume=0.35",
        ],
        audio_dir / "sparkle_warm.wav",
    )

    # 7. Fallbacks for expanded thematic SFX bank (real CC0/MIT WAVs are preserved when present)
    extra_fallbacks = {
        "card_snap": ["-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.25:duration=0.18", "-af", "highpass=f=900,afade=t=out:st=0.04:d=0.14"],
        "brush_ink": ["-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.22:duration=0.25", "-af", "bandpass=f=1800:width_type=h:w=700,afade=t=out:st=0.06:d=0.19"],
        "whoosh_curtain": ["-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.3:duration=0.65", "-af", "bandpass=f=650:width_type=h:w=420,afade=t=in:ss=0:d=0.15,afade=t=out:st=0.25:d=0.40"],
        "coin_clink": ["-f", "lavfi", "-i", "sine=frequency=1318.5:duration=0.45", "-af", "afade=t=in:ss=0:d=0.01,afade=t=out:st=0.08:d=0.37,volume=0.35"],
        "scan_beep": ["-f", "lavfi", "-i", "sine=frequency=1046.5:duration=0.28", "-af", "afade=t=in:ss=0:d=0.01,afade=t=out:st=0.12:d=0.16,volume=0.30"],
        "notif_ping": ["-f", "lavfi", "-i", "sine=frequency=880:duration=0.45", "-af", "afade=t=in:ss=0:d=0.01,afade=t=out:st=0.10:d=0.35,volume=0.30"],
        "stamp_thud": ["-f", "lavfi", "-i", "sine=frequency=120:duration=0.22", "-af", "afade=t=in:ss=0:d=0.005,afade=t=out:st=0.04:d=0.18,volume=0.45"],
        "marker_swipe": ["-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.2:duration=0.28", "-af", "bandpass=f=1600:width_type=h:w=800,afade=t=in:ss=0:d=0.03,afade=t=out:st=0.12:d=0.16"],
        "marker_cross": ["-f", "lavfi", "-i", "sine=frequency=240:duration=0.35", "-af", "afade=t=in:ss=0:d=0.01,afade=t=out:st=0.10:d=0.25,volume=0.32"],
        "marker_circle": ["-f", "lavfi", "-i", "sine=frequency=740:duration=0.32", "-af", "afade=t=in:ss=0:d=0.01,afade=t=out:st=0.08:d=0.24,volume=0.32"],
        "glitch_cut": ["-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.24:duration=0.35", "-af", "bandpass=f=1100:width_type=h:w=600,afade=t=out:st=0.10:d=0.25"],
    }
    for sfx_name, ff_args in extra_fallbacks.items():
        _gen_wav(ff_args, audio_dir / f"{sfx_name}.wav")


if __name__ == "__main__":
    ensure_shared_assets()
    print(f"Shared assets siap di {ASSETS_SHARED_DIR}")
