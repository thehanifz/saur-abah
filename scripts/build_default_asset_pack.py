#!/usr/bin/env python3
"""Generate modular PNG Asset Pack (studio, characters abah/cucu, story canvases).

Seluruh part karakter memiliki ukuran kanvas seragam (420x480) sehingga saat
Anda mengganti karakter Abah/Raka atau background studio dengan artwork PNG baru,
cukup timpa file di assets-shared/studio/ dan assets-shared/characters/{abah,cucu}/
serta sesuaikan koordinat di assets-shared/studio/layout.json tanpa edit kode.
"""

from __future__ import annotations

import json
import random
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

from pipeline_common import ASSETS_SHARED_DIR

CHAR_W, CHAR_H = 420, 480
CHAR_CX, CHAR_CY = 210, 210  # matches SVG origin inside 420x480


def _svg_to_png(svg_markup: str, out_png: Path, width: int, height: int) -> None:
    out_png.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False, encoding="utf-8") as tmp:
        tmp.write(svg_markup)
        tmp_path = Path(tmp.name)
    try:
        subprocess.run(
            [
                "rsvg-convert",
                "-w",
                str(width),
                "-h",
                str(height),
                str(tmp_path),
                "-o",
                str(out_png),
            ],
            check=True,
        )
    finally:
        tmp_path.unlink(missing_ok=True)


def _wrap_char_svg(inner: str) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {CHAR_W} {CHAR_H}">'
        f'<g transform="translate({CHAR_CX}, {CHAR_CY}) scale(1.25)">{inner}</g>'
        "</svg>"
    )


def _build_mouth_svg(viseme: str, lip_color: str) -> str:
    if viseme in ("A", "X"):
        return f'<path d="M -22 0 Q 0 5 22 0" stroke="{lip_color}" stroke-width="5" stroke-linecap="round" fill="none"/>'
    if viseme == "B":
        return (
            '<rect x="-20" y="-5" width="40" height="11" rx="5" fill="#3d1414"/>'
            '<rect x="-17" y="-4" width="34" height="4" rx="2" fill="#f8f5ef"/>'
            '<rect x="-16" y="2" width="32" height="3" rx="1.5" fill="#efe9dc"/>'
        )
    if viseme == "C":
        return (
            f'<path d="M -22 -4 Q 0 -8 22 -4 Q 20 14 0 16 Q -20 14 -22 -4 Z" fill="#4d1818" stroke="{lip_color}" stroke-width="3"/>'
            '<path d="M -16 -3 Q 0 -5 16 -3 L 14 2 Q 0 1 -14 2 Z" fill="#faf6ee"/>'
            '<ellipse cx="0" cy="11" rx="11" ry="4" fill="#c45c5c"/>'
        )
    if viseme == "D":
        return (
            f'<path d="M -21 -6 Q 0 -10 21 -6 Q 22 22 0 24 Q -22 22 -21 -6 Z" fill="#421212" stroke="{lip_color}" stroke-width="3"/>'
            '<path d="M -15 -5 Q 0 -7 15 -5 L 13 1 Q 0 0 -13 1 Z" fill="#faf6ee"/>'
            '<ellipse cx="0" cy="16" rx="12" ry="5" fill="#c96060"/>'
        )
    if viseme == "E":
        return (
            f'<ellipse cx="0" cy="4" rx="14" ry="11" fill="#491616" stroke="{lip_color}" stroke-width="3.5"/>'
            '<ellipse cx="0" cy="10" rx="8" ry="3.5" fill="#c45c5c"/>'
        )
    if viseme == "F":
        return f'<ellipse cx="0" cy="3" rx="9" ry="8" fill="#491616" stroke="{lip_color}" stroke-width="4"/>'
    if viseme == "G":
        return (
            f'<path d="M -20 -2 Q 0 -4 20 -2 Q 16 8 0 9 Q -16 8 -20 -2 Z" fill="#4d1818" stroke="{lip_color}" stroke-width="3"/>'
            '<rect x="-14" y="-2" width="28" height="5" rx="2" fill="#faf6ee"/>'
        )
    # H
    return (
        f'<path d="M -20 -4 Q 0 -7 20 -4 Q 18 14 0 15 Q -18 14 -20 -4 Z" fill="#491616" stroke="{lip_color}" stroke-width="3"/>'
        '<path d="M -12 9 Q 0 -1 12 9 Z" fill="#d97272"/>'
    )


def build_character_pack(speaker: str, out_dir: Path) -> None:
    is_abah = speaker == "abah"
    skin = "#eab994" if is_abah else "#f1c7a4"
    skin_shadow = "#d8a27b" if is_abah else "#dfae88"
    shirt = "#8b4a2b" if is_abah else "#355e53"
    collar = "#b56e45" if is_abah else "#4a7a6d"
    lip_color = "#7d4537" if is_abah else "#8a4c42"

    # 1. Body
    body_inner = (
        f'<path d="M -145 240 C -145 125, -95 95, 0 95 C 95 95, 145 125, 145 240 Z" fill="{shirt}"/>'
        f'<path d="M -36 96 L 0 142 L 36 96 Z" fill="{collar}"/>'
        + (
            '<path d="M -18 142 L -18 240 M 18 142 L 18 240" stroke="#6b341b" stroke-width="3" opacity="0.5"/>'
            if is_abah
            else '<path d="M -42 98 Q 0 124 42 98" stroke="#e8dfd1" stroke-width="5" fill="none" opacity="0.7"/>'
        )
        + f'<rect x="-26" y="54" width="52" height="54" rx="20" fill="{skin_shadow}"/>'
    )
    _svg_to_png(_wrap_char_svg(body_inner), out_dir / "body.png", CHAR_W, CHAR_H)

    # 2. Head (without eyes & mouth)
    hair_hat = (
        '<path d="M -78 -35 C -82 -70, -64 -92, -45 -96 L -45 -45 Z" fill="#c9ccd1"/>'
        '<path d="M 78 -35 C 82 -70, 64 -92, 45 -96 L 45 -45 Z" fill="#c9ccd1"/>'
        '<path d="M -76 -58 C -72 -118, -45 -134, 0 -134 C 45 -134, 72 -118, 76 -58 Z" fill="#2f2521"/>'
        '<path d="M -76 -58 Q 0 -48 76 -58" stroke="#c99b52" stroke-width="4" fill="none"/>'
        if is_abah
        else '<path d="M -80 -38 C -84 -102, -45 -128, 8 -124 C 58 -121, 86 -90, 80 -36 C 64 -68, 28 -78, -8 -74 C -42 -70, -68 -58, -80 -38 Z" fill="#2b2625"/>'
    )
    eyebrows = (
        '<path d="M -48 -38 Q -30 -46 -12 -39" stroke="#d8dade" stroke-width="7" stroke-linecap="round" fill="none"/>'
        '<path d="M 12 -39 Q 30 -46 48 -38" stroke="#d8dade" stroke-width="7" stroke-linecap="round" fill="none"/>'
        if is_abah
        else '<path d="M -46 -36 Q -28 -43 -12 -36" stroke="#2b2625" stroke-width="6" stroke-linecap="round" fill="none"/>'
        '<path d="M 12 -36 Q 28 -43 46 -36" stroke="#2b2625" stroke-width="6" stroke-linecap="round" fill="none"/>'
    )
    glasses_mustache = (
        '<g stroke="#5c4738" stroke-width="3.5" fill="none">'
        '<circle cx="-28" cy="-16" r="20"/><circle cx="28" cy="-16" r="20"/>'
        '<path d="M -8 -16 Q 0 -20 8 -16"/></g>'
        '<path d="M -32 24 Q -15 14 0 21 Q 15 14 32 24 Q 16 32 0 27 Q -16 32 -32 24 Z" fill="#d9dce0"/>'
        if is_abah
        else ""
    )
    head_inner = (
        f'<ellipse cx="-82" cy="-10" rx="14" ry="22" fill="{skin_shadow}"/>'
        f'<ellipse cx="82" cy="-10" rx="14" ry="22" fill="{skin_shadow}"/>'
        f'<rect x="-78" y="-105" width="156" height="175" rx="72" fill="{skin}"/>'
        + hair_hat
        + eyebrows
        + f'<path d="M 0 -10 Q 8 10 -2 16" stroke="{skin_shadow}" stroke-width="4" stroke-linecap="round" fill="none"/>'
        + glasses_mustache
    )
    _svg_to_png(_wrap_char_svg(head_inner), out_dir / "head.png", CHAR_W, CHAR_H)

    # 3. Eyes (open / closed)
    pupil_dx = 2 if is_abah else -2
    eyes_open = (
        '<g transform="translate(-28, -16)">'
        '<ellipse cx="0" cy="0" rx="11" ry="13" fill="#ffffff"/>'
        f'<circle cx="{pupil_dx}" cy="0" r="6" fill="#261f1d"/>'
        f'<circle cx="{pupil_dx + 2}" cy="-2" r="2" fill="#ffffff"/></g>'
        '<g transform="translate(28, -16)">'
        '<ellipse cx="0" cy="0" rx="11" ry="13" fill="#ffffff"/>'
        f'<circle cx="{pupil_dx}" cy="0" r="6" fill="#261f1d"/>'
        f'<circle cx="{pupil_dx + 2}" cy="-2" r="2" fill="#ffffff"/></g>'
    )
    eyes_closed = (
        '<path d="M -40 -16 Q -28 -10 -16 -16" stroke="#4a3529" stroke-width="4" stroke-linecap="round" fill="none"/>'
        '<path d="M 16 -16 Q 28 -10 40 -16" stroke="#4a3529" stroke-width="4" stroke-linecap="round" fill="none"/>'
    )
    _svg_to_png(_wrap_char_svg(eyes_open), out_dir / "eyes_open.png", CHAR_W, CHAR_H)
    _svg_to_png(_wrap_char_svg(eyes_closed), out_dir / "eyes_closed.png", CHAR_W, CHAR_H)

    # 4. Mouth visemes A-H & X
    mouth_y = 40 if is_abah else 36
    for viseme in ("A", "B", "C", "D", "E", "F", "G", "H", "X"):
        mouth_inner = f'<g transform="translate(0, {mouth_y})">{_build_mouth_svg(viseme, lip_color)}</g>'
        _svg_to_png(_wrap_char_svg(mouth_inner), out_dir / f"mouth_{viseme}.png", CHAR_W, CHAR_H)


def build_studio_pack(studio_dir: Path) -> None:
    studio_dir.mkdir(parents=True, exist_ok=True)
    slats = "".join(
        f'<rect x="{80 + i * 102}" y="60" width="32" height="760" rx="4" fill="#4a3022"/>'
        for i in range(18)
    )
    bg_svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">
  <defs>
    <radialGradient id="warmLamp" cx="50%" cy="18%" r="65%">
      <stop offset="0%" stop-color="#ffcf87" stop-opacity="0.42"/>
      <stop offset="45%" stop-color="#d97f38" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#1d1410" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2a1d17"/>
      <stop offset="100%" stop-color="#17100c"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#wallGrad)"/>
  <g opacity="0.28">{slats}</g>
  <g transform="translate(960, 185)">
    <rect x="-215" y="-46" width="430" height="88" rx="18" fill="#231712" stroke="#d99b52" stroke-width="3" opacity="0.9"/>
    <text x="0" y="10" text-anchor="middle" fill="#f6d59f" font-size="34" font-weight="700" font-family="DejaVu Sans, sans-serif" letter-spacing="2">CERITA DARI ABAH</text>
  </g>
  <g transform="translate(830, 310)" opacity="0.85">
    <rect x="0" y="0" width="260" height="14" rx="4" fill="#5b3a27"/>
    <rect x="24" y="-68" width="22" height="68" rx="3" fill="#9c4f38"/>
    <rect x="50" y="-80" width="24" height="80" rx="3" fill="#c48f45"/>
    <rect x="78" y="-60" width="20" height="60" rx="3" fill="#4a6f62"/>
    <rect x="190" y="-40" width="44" height="40" rx="6" fill="#9e5a3c"/>
    <path d="M 212 -40 Q 192 -82 178 -68 Q 198 -48 212 -40 Z" fill="#4f7a56"/>
    <path d="M 212 -40 Q 214 -92 228 -78 Q 222 -52 212 -40 Z" fill="#639168"/>
  </g>
  <rect width="1920" height="1080" fill="url(#warmLamp)"/>
  <line x1="960" y1="0" x2="960" y2="75" stroke="#110c0a" stroke-width="6"/>
  <path d="M 905 110 L 930 72 L 990 72 L 1015 110 Z" fill="#2b211c"/>
  <ellipse cx="960" cy="112" rx="30" ry="9" fill="#ffe1a8"/>
</svg>"""
    _svg_to_png(bg_svg, studio_dir / "bg.png", 1920, 1080)

    desk_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="deskGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#5c3a24"/>
      <stop offset="100%" stop-color="#3b2314"/>
    </linearGradient>
  </defs>
  <rect x="140" y="785" width="1640" height="36" rx="10" fill="url(#deskGrad)"/>
  <rect x="170" y="821" width="1580" height="260" fill="#2b1a10"/>
  <g transform="translate(690, 785)">
    <rect x="-26" y="-8" width="52" height="10" rx="4" fill="#222"/>
    <path d="M 0 -8 L -18 -95 L -42 -125" stroke="#2c2c2c" stroke-width="8" fill="none" stroke-linecap="round"/>
    <rect x="-62" y="-148" width="34" height="54" rx="15" fill="#3a3a3a" transform="rotate(-35 -45 -121)"/>
  </g>
  <g transform="translate(1230, 785)">
    <rect x="-26" y="-8" width="52" height="10" rx="4" fill="#222"/>
    <path d="M 0 -8 L 18 -95 L 42 -125" stroke="#2c2c2c" stroke-width="8" fill="none" stroke-linecap="round"/>
    <rect x="28" y="-148" width="34" height="54" rx="15" fill="#3a3a3a" transform="rotate(35 45 -121)"/>
  </g>
  <g transform="translate(835, 750)">
    <rect x="0" y="0" width="36" height="35" rx="6" fill="#e6d6bf"/>
    <path d="M 36 8 C 48 8, 48 27, 36 27" stroke="#e6d6bf" stroke-width="5" fill="none"/>
  </g>
  <g transform="translate(1055, 750)">
    <rect x="0" y="0" width="36" height="35" rx="6" fill="#c47449"/>
    <path d="M 36 8 C 48 8, 48 27, 36 27" stroke="#c47449" stroke-width="5" fill="none"/>
  </g>
</svg>"""
    _svg_to_png(desk_svg, studio_dir / "desk_fg.png", 1920, 1080)

    layout = {
        "canvas": [1920, 1080],
        "characters": {
            "abah": {"center_x": 560, "center_y": 548, "scale": 1.05},
            "cucu": {"center_x": 1360, "center_y": 548, "scale": 1.05},
        },
        "cameras": {
            "wide": {"cx": 960, "cy": 540, "zoom": 1.0},
            "closeup_abah": {"cx": 580, "cy": 500, "zoom": 1.62},
            "closeup_cucu": {"cx": 1340, "cy": 500, "zoom": 1.62},
        },
    }
    (studio_dir / "layout.json").write_text(
        json.dumps(layout, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )


def build_story_canvases(story_dir: Path) -> None:
    story_dir.mkdir(parents=True, exist_ok=True)
    # 1. Warm editorial paper texture
    rng = random.Random(42)
    paper = Image.new("RGB", (1920, 1080), (245, 238, 224))
    draw = ImageDraw.Draw(paper, "RGBA")
    # Subtle grid
    for x in range(0, 1920, 80):
        draw.line([(x, 0), (x, 1080)], fill=(208, 192, 165, 65), width=2)
    for y in range(0, 1080, 80):
        draw.line([(0, y), (1920, y)], fill=(208, 192, 165, 65), width=2)
    # Subtle warm paper grain dots
    for _ in range(4500):
        px = rng.randint(0, 1919)
        py = rng.randint(0, 1079)
        shade = rng.randint(185, 225)
        draw.point((px, py), fill=(shade, shade - 12, shade - 28, 70))
    # Soft warm frame border
    draw.rectangle([28, 28, 1892, 1052], outline=(196, 174, 140, 110), width=3)
    paper.save(story_dir / "paper_warm.png", format="PNG")

    # 2. Dark warm editorial canvas
    dark_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">
  <defs>
    <radialGradient id="g" cx="35%" cy="48%" r="60%">
      <stop offset="0%" stop-color="#3a453f"/>
      <stop offset="60%" stop-color="#222a27"/>
      <stop offset="100%" stop-color="#171d1b"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#g)"/>
  <rect x="28" y="28" width="1864" height="1024" fill="none" stroke="#d99b52" stroke-opacity="0.18" stroke-width="3" rx="22"/>
</svg>"""
    _svg_to_png(dark_svg, story_dir / "dark_editorial.png", 1920, 1080)


def main() -> None:
    build_studio_pack(ASSETS_SHARED_DIR / "studio")
    build_character_pack("abah", ASSETS_SHARED_DIR / "characters" / "abah")
    build_character_pack("cucu", ASSETS_SHARED_DIR / "characters" / "cucu")
    build_story_canvases(ASSETS_SHARED_DIR / "story")
    print(f"[OK] Default Asset Pack siap di {ASSETS_SHARED_DIR}")


if __name__ == "__main__":
    main()
