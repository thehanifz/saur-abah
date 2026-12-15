#!/usr/bin/env python3
"""Safely validate, re-encode, and optionally remove near-white background on uploaded assets via Pillow."""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

from PIL import Image


def strip_white_background(img: Image.Image, threshold: int = 242) -> Image.Image:
    """Edge flood-fill transparency removal for near-white studio/vector backgrounds (no ML libs)."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    def _is_white(x: int, y: int) -> bool:
        r, g, b, a = px[x, y]
        return a == 0 or (r >= threshold and g >= threshold and b >= threshold)

    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(1, h - 1):
        q.append((0, y))
        q.append((w - 1, y))

    while q:
        cx, cy = q.popleft()
        idx = cy * w + cx
        if visited[idx] or not _is_white(cx, cy):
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
    return rgba


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate & normalize uploaded visual asset to clean RGBA PNG")
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--remove-bg", action="store_true")
    args = parser.parse_args()

    with Image.open(args.input) as probe:
        probe.verify()

    with Image.open(args.input) as raw:
        img = raw.convert("RGBA")
        if max(img.size) > 1536:
            img.thumbnail((1536, 1536), Image.Resampling.LANCZOS)
        if args.remove_bg:
            img = strip_white_background(img)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        img.save(args.output, format="PNG")


if __name__ == "__main__":
    main()
