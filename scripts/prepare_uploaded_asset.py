#!/usr/bin/env python3
"""Safely validate, re-encode, and optionally remove near-white background on uploaded assets via Pillow."""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

from PIL import Image, ImageFilter


def refine_cutout_edges(rgba: Image.Image, erode_px: int = 1) -> Image.Image:
    """Erode outermost 1-2px alpha fringe and decontaminate pale gray/white border halos."""
    img = rgba.convert("RGBA")
    w, h = img.size
    r_ch, g_ch, b_ch, a_ch = img.split()
    for _ in range(max(0, erode_px)):
        a_ch = a_ch.filter(ImageFilter.MinFilter(3))

    out = Image.merge("RGBA", (r_ch, g_ch, b_ch, a_ch))
    px = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 28:
                px[x, y] = (r, g, b, 0)
                continue
            if a < 235:
                c_max = max(r, g, b)
                c_min = min(r, g, b)
                if (c_max - c_min) <= 28 and c_min >= 185:
                    px[x, y] = (r, g, b, 0)
                    continue
                af = a / 255.0
                denom = max(af, 0.15)
                nr = max(0, min(255, int(round((r - (1.0 - af) * 255.0) / denom))))
                ng = max(0, min(255, int(round((g - (1.0 - af) * 255.0) / denom))))
                nb = max(0, min(255, int(round((b - (1.0 - af) * 255.0) / denom))))
                px[x, y] = (nr, ng, nb, a)
    return out


def strip_white_background(
    img: Image.Image,
    threshold: int = 236,
    erode_px: int = 1,
) -> Image.Image:
    """Edge flood-fill transparency removal + alpha fringe erosion for near-white/gray backgrounds."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    def _is_bg(x: int, y: int) -> bool:
        r, g, b, a = px[x, y]
        if a == 0:
            return True
        c_max = max(r, g, b)
        c_min = min(r, g, b)
        return r >= threshold and g >= threshold and b >= threshold and (c_max - c_min) <= 26

    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(1, h - 1):
        q.append((0, y))
        q.append((w - 1, y))

    while q:
        cx, cy = q.popleft()
        idx = cy * w + cx
        if visited[idx] or not _is_bg(cx, cy):
            continue
        visited[idx] = 1
        r, g, b, _ = px[cx, cy]
        px[cx, cy] = (r, g, b, 0)
        if cx > 0:
            q.append((cx - 1, cy))
        if cx + 1 < w:
            q.append((cx + 1, cy))
        if cy > 0:
            q.append((cx, cy - 1))
        if cy + 1 < h:
            q.append((cx, cy + 1))

    return refine_cutout_edges(rgba, erode_px=erode_px)


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate & normalize uploaded visual asset to clean RGBA PNG")
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--remove-bg", action="store_true")
    parser.add_argument("--erode-px", type=int, default=1)
    args = parser.parse_args()

    with Image.open(args.input) as probe:
        probe.verify()

    with Image.open(args.input) as raw:
        img = raw.convert("RGBA")
        if max(img.size) > 1536:
            img.thumbnail((1536, 1536), Image.Resampling.LANCZOS)
        if args.remove_bg:
            img = strip_white_background(img, erode_px=max(0, args.erode_px))
        args.output.parent.mkdir(parents=True, exist_ok=True)
        img.save(args.output, format="PNG")


if __name__ == "__main__":
    main()
