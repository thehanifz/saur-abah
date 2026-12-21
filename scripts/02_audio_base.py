#!/usr/bin/env python3
"""Stage 2 — Expressive Base Audio Generator (Gemini 3.8 Flash TTS + Edge TTS fallback).

Mengikuti standar Muse (pengaturan_generate_naskah_dan_voice.md) & skill_voice_director_tts.md:
- Default model: gemini-3.8-flash-tts (temperature 1.0)
- Speaker permanen: Abah (Algenib), Cucu (Puck)
- Satu suara satu style: kolom style tetap per karakter, tag [emosi] ditaruh di teks dialog
- Fallback otomatis ke Edge TTS (dan mengaktifkan needs_rvc=True) jika Google API gagal
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import io
import json
import os
import re
import sys
import time
import wave
from pathlib import Path
from typing import Any

import edge_tts
from google import genai

from pipeline_common import (
    clean_subtitle_text,
    get_display_text,
    get_episode_dir,
    get_runtime_profile,
    get_tts_text,
    load_manifest,
    run_guarded,
    update_status,
)

DEFAULT_MODEL = "gemini-3.8-flash-tts"
DEFAULT_TEMPERATURE = 1.0
TARGET_SAMPLE_RATE = 24000
TARGET_CHANNELS = 1
TARGET_SAMPLE_WIDTH = 2  # 16-bit PCM

DEFAULT_VOICE_PROFILES: dict[str, dict[str, str]] = {
    "Abah": {
        "voice": "Algenib",
        "base_style": (
            "Very old 75-year-old Indonesian grandfather, warm subtle Sundanese-Indonesian "
            "Bandung intonation, weathered raspy voice, slightly breathy, slow unhurried storytelling pace. "
            "Natural spoken Indonesian, expressive but not theatrical."
        ),
    },
    "Cucu": {
        "voice": "Puck",
        "base_style": (
            "Energetic casual Indonesian young man in his early 20s, light conversational "
            "Bandung-Indonesian cadence, bright and lively podcast co-host rhythm. "
            "Natural spoken Indonesian, expressive but not theatrical."
        ),
    },
}

EMOTION_TAG_MAP: dict[str, str] = {
    "warm": "[warm]",
    "curious": "[curious]",
    "complaining": "[complaining, animated]",
    "nostalgic": "[nostalgic, warm]",
    "surprised": "[surprised]",
    "thoughtful": "[thoughtful]",
    "reflective": "[thoughtful, soft]",
    "mischievous": "[playful, chuckling]",
    "laughing": "[laughing]",
    "closing": "[warm, closing]",
}

_INLINE_TAG_SUBS = (
    (re.compile(r"<\s*laugh\s*>", re.I), "[laughs]"),
    (re.compile(r"<\s*sigh\s*>", re.I), "[sighs]"),
    (re.compile(r"<\s*gasp\s*>", re.I), "[gasps]"),
    (re.compile(r"<\s*short\s+pause\s*>", re.I), "[short pause]"),
)

EDGE_VOICE_PROFILES = {
    "abah": {"voice": "id-ID-ArdiNeural", "rate": "-6%", "pitch": "-10Hz"},
    "cucu": {"voice": "id-ID-ArdiNeural", "rate": "+6%", "pitch": "+8Hz"},
}


def normalize_speaker(raw_speaker: str) -> str:
    key = raw_speaker.strip().lower()
    if key in ("abah", "kakek"):
        return "Abah"
    if key in ("cucu", "raka", "ujang", "jang"):
        return "Cucu"
    return raw_speaker.strip().title()


def build_line_style(
    speaker: str,
    line_dict: dict[str, Any],
    profiles: dict[str, dict[str, str]],
) -> str:
    """Satu suara satu style: kembalikan style tetap pembicara tanpa mencampur emotion."""
    del line_dict
    return profiles[speaker]["base_style"]


_DIRECTION_WORDS_RE = re.compile(
    r"\b(complaining|animated|animatif|warm|curious|nostalgic|surprised|thoughtful|"
    r"reflective|mischievous|playful|chuckling|laugh(?:ing|s)?|sigh(?:ing|s)?|"
    r"gasp(?:ing|s)?|short\s+pause|neutral|nada(?:nya)?|gaya|ekspresi|emosi|"
    r"kesal|hangat|santai|pelan|berbisik|tertawa|senyum)\b",
    re.I,
)
_LEADING_STYLE_PREFIX_RE = re.compile(
    r"^(?:(?:(?:complaining|animated|animatif|warm|curious|nostalgic|surprised|thoughtful|"
    r"reflective|mischievous|playful|chuckling|neutral)"
    r"\s*[/,|]\s*(?:complaining|animated|animatif|warm|curious|nostalgic|surprised|"
    r"thoughtful|reflective|mischievous|playful|chuckling|neutral)+(?:\s*[:\-–—]\s*|\s+))"
    r"|(?:(?:complaining|animated|animatif|warm|curious|nostalgic|surprised|thoughtful|"
    r"reflective|mischievous|playful|chuckling|neutral|abah|cucu|jang)\s*[:\-–—]\s*))",
    re.I,
)


def sanitize_tts_directions(raw: str) -> str:
    """Hapus label emosi dalam tanda kurung (...) dan prefix gaya nyasar pada tts_text."""
    text = raw.strip()
    text = re.sub(
        r"\(\s*([^()]{1,80})\s*\)",
        lambda m: " " if _DIRECTION_WORDS_RE.search(m.group(1)) else m.group(0),
        text,
    )
    text = re.sub(r"^\s*\([^()]{1,60}\)\s*", "", text)
    prev = None
    while text != prev:
        prev = text
        text = _LEADING_STYLE_PREFIX_RE.sub("", text).strip()
    return re.sub(r"\s{2,}", " ", text).strip()


def format_muse_tts_text(line_dict: dict[str, Any]) -> str:
    """Normalisasi tag vokal ke kurung siku & sisipkan [emosi] di awal baris bila belum ada."""
    text = sanitize_tts_directions(get_tts_text(line_dict))
    if not text:
        return ""
    has_leading_bracket = text.lstrip().startswith("[")
    for pat, repl in _INLINE_TAG_SUBS:
        text = pat.sub(repl, text)
    if not has_leading_bracket:
        short_emotion = (line_dict.get("emotion") or "").strip().lower()
        tag = EMOTION_TAG_MAP.get(short_emotion)
        if not tag and short_emotion and short_emotion != "neutral":
            tag = f"[{short_emotion}]"
        if tag:
            text = f"{tag} {text}"
    return re.sub(r"\s{2,}", " ", text).strip()


def build_content_blocks(
    lines: list[dict[str, Any]],
    profiles: dict[str, dict[str, str]],
) -> list[dict[str, Any]]:
    content_blocks: list[dict[str, Any]] = []
    for line in lines:
        text = format_muse_tts_text(line)
        if not text:
            continue
        speaker = normalize_speaker(line["speaker"])
        if speaker not in profiles:
            raise ValueError(f"Speaker '{speaker}' tidak ada di voice_profiles")
        full_style = build_line_style(speaker, line, profiles)
        content_blocks.append(
            {
                "type": "text",
                "text": text,
                "annotations": [
                    {
                        "type": "speech_metadata",
                        "speaker": speaker,
                        "style": full_style,
                    }
                ],
            }
        )
    return content_blocks


def extract_audio_bytes(interaction: Any) -> bytes:
    output_audio = getattr(interaction, "output_audio", None)
    if output_audio is not None and getattr(output_audio, "data", None) is not None:
        data = output_audio.data
        return base64.b64decode(data) if isinstance(data, str) else bytes(data)

    for item in getattr(interaction, "outputs", []) or []:
        if getattr(item, "type", None) == "audio" and getattr(item, "data", None):
            data = item.data
            return base64.b64decode(data) if isinstance(data, str) else bytes(data)

    raise RuntimeError("Response API tidak mengandung output audio yang valid.")


def inspect_wav(wav_path: Path) -> dict[str, Any]:
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        channels = wf.getnchannels()
        duration_sec = round(frames / float(rate), 3)
    sha256 = hashlib.sha256(wav_path.read_bytes()).hexdigest()[:16]
    return {
        "sample_rate": rate,
        "channels": channels,
        "duration_sec": duration_sec,
        "sha256": sha256,
    }


def ensure_wav_24k_mono(raw_bytes: bytes, output_path: Path) -> dict[str, Any]:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    is_riff = raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE"

    if not is_riff:
        with wave.open(str(output_path), "wb") as wf:
            wf.setnchannels(TARGET_CHANNELS)
            wf.setsampwidth(TARGET_SAMPLE_WIDTH)
            wf.setframerate(TARGET_SAMPLE_RATE)
            wf.writeframes(raw_bytes)
    else:
        with wave.open(io.BytesIO(raw_bytes), "rb") as wf:
            sr = wf.getframerate()
            ch = wf.getnchannels()
            sw = wf.getsampwidth()

        if sr == TARGET_SAMPLE_RATE and ch == TARGET_CHANNELS and sw == TARGET_SAMPLE_WIDTH:
            output_path.write_bytes(raw_bytes)
        else:
            tmp_path = output_path.with_suffix(".tmp.wav")
            tmp_path.write_bytes(raw_bytes)
            try:
                run_guarded(
                    [
                        "ffmpeg",
                        "-y",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-threads",
                        str(get_runtime_profile().ffmpeg_threads),
                        "-i",
                        str(tmp_path),
                        "-ar",
                        str(TARGET_SAMPLE_RATE),
                        "-ac",
                        str(TARGET_CHANNELS),
                        "-sample_fmt",
                        "s16",
                        str(output_path),
                    ]
                )
            finally:
                tmp_path.unlink(missing_ok=True)

    return inspect_wav(output_path)


def synthesize_gemini_with_retry(
    client: genai.Client,
    model: str,
    temperature: float,
    content_blocks: list[dict[str, Any]],
    profiles: dict[str, dict[str, str]],
    max_retries: int = 2,
) -> bytes:
    speakers_cfg = [
        {"speaker": name, "voice": cfg["voice"]}
        for name, cfg in profiles.items()
    ]

    for attempt in range(1, max_retries + 1):
        try:
            interaction = client.interactions.create(
                model=model,
                input=[{"type": "user_input", "content": content_blocks}],
                response_format={"type": "audio"},
                generation_config={
                    "temperature": temperature,
                    "speech_config": {"speakers": speakers_cfg},
                },
            )
            return extract_audio_bytes(interaction)
        except Exception as exc:
            err_str = str(exc)
            is_retryable = any(
                code in err_str.lower()
                for code in ("429", "resource_exhausted", "500", "503", "timeout", "unavailable", "timed out")
            )
            if not is_retryable or attempt == max_retries:
                raise
            wait_sec = min(10, 3 * attempt)
            print(
                f"  [RETRY {attempt}/{max_retries}] Gemini API sibuk ({err_str[:80]}). "
                f"Tunggu {wait_sec}s...",
                flush=True,
            )
            time.sleep(wait_sec)

    raise RuntimeError("Gagal memanggil Gemini TTS API setelah seluruh retry.")


async def synthesize_edge_line(text: str, speaker: str, mp3_path: Path) -> list[dict]:
    clean_text = clean_subtitle_text(text)
    profile = EDGE_VOICE_PROFILES[speaker]
    communicate = edge_tts.Communicate(
        text=clean_text,
        voice=profile["voice"],
        rate=profile["rate"],
        pitch=profile["pitch"],
        boundary="WordBoundary",
    )
    words: list[dict] = []
    audio_chunks = bytearray()
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            audio_chunks.extend(chunk["data"])
        elif chunk["type"] == "WordBoundary":
            start_sec = chunk["offset"] / 10_000_000.0
            dur_sec = chunk["duration"] / 10_000_000.0
            words.append(
                {
                    "word": chunk["text"],
                    "startSec": round(start_sec, 4),
                    "endSec": round(start_sec + dur_sec, 4),
                }
            )
    mp3_path.write_bytes(bytes(audio_chunks))
    return words


def convert_mp3_to_24k_mono(mp3_path: Path, wav_path: Path) -> dict[str, Any]:
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    run_guarded(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-threads",
            str(get_runtime_profile().ffmpeg_threads),
            "-i",
            str(mp3_path),
            "-ar",
            str(TARGET_SAMPLE_RATE),
            "-ac",
            str(TARGET_CHANNELS),
            "-sample_fmt",
            "s16",
            str(wav_path),
        ]
    )
    return inspect_wav(wav_path)


def resolve_episode_id(args: argparse.Namespace) -> str:
    if args.episode_id:
        return args.episode_id
    if args.episode:
        ep_path = Path(args.episode).resolve()
        return ep_path.name
    raise SystemExit("ERROR: wajib isi --episode-id <id> atau --episode <path>")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Stage 2: Generate audio WAV 24kHz mono (Gemini 3.8 Flash TTS + Edge TTS fallback)."
    )
    parser.add_argument("--episode-id", help="ID episode di bawah episodes/")
    parser.add_argument("--episode", help="Path folder episode (kompatibel skill)")
    parser.add_argument("--scene", help="Render ulang 1 scene spesifik (mis. s02)")
    parser.add_argument("--force", action="store_true", help="Timpa WAV yang sudah ada")
    parser.add_argument("--dry-run", action="store_true", help="Validasi manifest tanpa panggil API")
    parser.add_argument(
        "--engine",
        choices=["auto", "gemini", "edge"],
        default="auto",
        help="Pilih mesin TTS (default: auto = Gemini primer, Edge fallback)",
    )
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--temperature", type=float, default=DEFAULT_TEMPERATURE)
    parser.add_argument("--delay", type=float, default=2.0, help="Jeda antar-request Gemini (detik)")
    args = parser.parse_args()

    episode_id = resolve_episode_id(args)
    ep_dir, manifest = load_manifest(episode_id)
    fps = manifest.fps

    # Ensure directory exists even if invoked via --episode
    if get_episode_dir(episode_id) != ep_dir:
        raise RuntimeError("Path episode tidak valid")

    profiles = {k: dict(v) for k, v in DEFAULT_VOICE_PROFILES.items()}
    for spk, cfg in (manifest.voice_profiles or {}).items():
        norm_spk = normalize_speaker(spk)
        profiles.setdefault(norm_spk, {})
        profiles[norm_spk].update(cfg)

    audio_raw_dir = ep_dir / "audio" / "raw"
    audio_raw_dir.mkdir(parents=True, exist_ok=True)
    timings_path = ep_dir / "timings.json"
    audio_manifest_path = ep_dir / "audio" / "audio_manifest.json"

    existing_timings: dict = {}
    if timings_path.is_file():
        existing_timings = json.loads(timings_path.read_text(encoding="utf-8"))

    use_gemini = args.engine in ("auto", "gemini")
    client: genai.Client | None = None
    if not args.dry_run and use_gemini:
        if os.environ.get("GEMINI_API_KEY"):
            client = genai.Client(http_options={"api_version": "v1beta", "timeout": 35000})
        elif args.engine == "gemini":
            print("[ERROR] GEMINI_API_KEY belum diset di .env atau environment.", file=sys.stderr, flush=True)
            return 1
        else:
            print("[WARN] GEMINI_API_KEY kosong; langsung memakai fallback Edge TTS.", flush=True)
            use_gemini = False

    timings_scenes: dict[str, Any] = dict(existing_timings.get("scenes", {}))
    audio_manifest_scenes: list[dict[str, Any]] = []
    any_edge_fallback = False

    total_lines_work = sum(
        len(s.dialogues)
        for s in manifest.scenes
        if not args.scene or s.scene_id == args.scene
    )
    done_lines_work = 0

    print(f"=== Stage 2 Audio Base: {manifest.episode_id} ({total_lines_work} baris dialog) ===", flush=True)

    for idx, scene in enumerate(manifest.scenes, start=1):
        if args.scene and scene.scene_id != args.scene:
            continue

        line_dicts = [line.model_dump() for line in scene.dialogues]
        unique_speakers = {line.speaker for line in scene.dialogues}
        # Opsi A: multi-speaker studio disintesis per baris; mono-speaker cutaway 1 WAV per scene
        per_line_mode = scene.type == "studio_podcast" or len(unique_speakers) > 1

        if args.dry_run:
            mode_label = "per-baris (studio/multi-speaker)" if per_line_mode else "per-scene (mono-speaker)"
            print(f"\n[DRY-RUN] {scene.scene_id} [{scene.type}] mode={mode_label}:")
            for block in build_content_blocks(line_dicts, profiles):
                meta = block["annotations"][0]
                print(f"  - {meta['speaker']} | style: {meta['style']}")
                print(f"    text : {block['text']}")
            continue

        scene_cursor = 0.0
        scene_lines_out: list[dict[str, Any]] = []
        existing_scene_lines = {
            item["line_id"]: item
            for item in timings_scenes.get(scene.scene_id, {}).get("lines", [])
        }

        def synth_line_edge(line_d: dict[str, Any], out_wav: Path) -> tuple[dict[str, Any], list[dict]]:
            nonlocal any_edge_fallback
            any_edge_fallback = True
            mp3_tmp = out_wav.with_suffix(".mp3")
            words = asyncio.run(synthesize_edge_line(get_tts_text(line_d), line_d["speaker"], mp3_tmp))
            meta = convert_mp3_to_24k_mono(mp3_tmp, out_wav)
            mp3_tmp.unlink(missing_ok=True)
            return meta, words

        if not per_line_mode and use_gemini and client is not None:
            # Single Gemini TTS call for the whole mono-speaker scene
            scene_wav = audio_raw_dir / f"{scene.scene_id}.wav"
            can_skip = (
                not args.force
                and not args.scene
                and scene_wav.is_file()
                and scene_wav.stat().st_size > 1024
                and len(existing_scene_lines) == len(line_dicts)
                and all(
                    (
                        existing_scene_lines.get(ld["line_id"], {}).get("tts_text")
                        or existing_scene_lines.get(ld["line_id"], {}).get("text")
                    )
                    == get_tts_text(ld)
                    for ld in line_dicts
                )
            )
            if can_skip:
                meta = inspect_wav(scene_wav)
                print(f"[{idx}/{len(manifest.scenes)}] {scene.scene_id}: SKIP ({meta['duration_sec']}s)", flush=True)
                scene_lines_out = [existing_scene_lines[ld["line_id"]] for ld in line_dicts]
                scene_cursor = float(timings_scenes[scene.scene_id]["duration_sec"])
                done_lines_work += len(line_dicts)
                print(f"[PROGRESS {done_lines_work}/{max(1, total_lines_work)}] {scene.scene_id} siap (cache)", flush=True)
            else:
                try:
                    blocks = build_content_blocks(line_dicts, profiles)
                    raw_audio = synthesize_gemini_with_retry(
                        client=client,
                        model=args.model,
                        temperature=args.temperature,
                        content_blocks=blocks,
                        profiles=profiles,
                    )
                    meta = ensure_wav_24k_mono(raw_audio, scene_wav)
                    total_dur = meta["duration_sec"]
                    total_chars = max(1, sum(len(get_tts_text(ld)) for ld in line_dicts))
                    cursor = 0.0
                    for li, ld in enumerate(line_dicts):
                        tts_val = get_tts_text(ld)
                        disp_val = get_display_text(ld)
                        share = total_dur * (len(tts_val) / total_chars)
                        end_s = total_dur if li == len(line_dicts) - 1 else round(cursor + share, 4)
                        scene_lines_out.append(
                            {
                                "line_id": ld["line_id"],
                                "speaker": ld["speaker"],
                                "text": disp_val,
                                "tts_text": tts_val,
                                "display_text": disp_val,
                                "emotion": ld.get("emotion", "neutral"),
                                "emotion_style": ld.get("emotion_style"),
                                "camera_focus": ld.get("camera_focus"),
                                "wav_file": str(scene_wav.relative_to(ep_dir)),
                                "play_audio": li == 0,
                                "tts_engine": "gemini_tts",
                                "duration_sec": round(end_s - cursor, 4),
                                "pause_after_ms": ld.get("pause_after_ms", 350),
                                "start_sec": round(cursor, 4),
                                "end_sec": round(end_s, 4),
                                "words": [],
                            }
                        )
                        cursor = end_s
                    scene_cursor = max(1.0, total_dur + 0.35)
                    done_lines_work += len(line_dicts)
                    print(
                        f"[{idx}/{len(manifest.scenes)}] {scene.scene_id} (Gemini mono-scene): "
                        f"OK ({total_dur}s)",
                        flush=True,
                    )
                    print(f"[PROGRESS {done_lines_work}/{max(1, total_lines_work)}] {scene.scene_id} selesai ({total_dur}s)", flush=True)
                    if args.delay > 0 and idx < len(manifest.scenes):
                        time.sleep(args.delay)
                except Exception as exc:
                    if args.engine == "gemini":
                        raise
                    print(f"  [WARN] Gemini TTS gagal di {scene.scene_id} ({exc}); fallback ke Edge TTS...", flush=True)
                    # Fall through to per-line Edge fallback below
                    scene_lines_out = []

        if not scene_lines_out:
            # Per-line synthesis (studio_podcast multi-speaker, Edge mode, or Gemini fallback)
            for ld in line_dicts:
                line_wav = audio_raw_dir / f"{scene.scene_id}_{ld['line_id']}.wav"
                cached = existing_scene_lines.get(ld["line_id"])
                if (
                    not args.force
                    and not args.scene
                    and line_wav.is_file()
                    and line_wav.stat().st_size > 1024
                    and cached
                    and (cached.get("tts_text") or cached.get("text")) == get_tts_text(ld)
                ):
                    meta = inspect_wav(line_wav)
                    words = cached.get("words", [])
                    engine_used = cached.get("tts_engine", "gemini_tts")
                    if engine_used == "edge_tts_fallback":
                        any_edge_fallback = True
                    print(f"  [SKIP] {scene.scene_id}/{ld['line_id']} ({meta['duration_sec']}s)", flush=True)
                    done_lines_work += 1
                    print(f"[PROGRESS {done_lines_work}/{max(1, total_lines_work)}] {scene.scene_id}/{ld['line_id']} siap (cache)", flush=True)
                else:
                    words = []
                    engine_used = "edge_tts_fallback"
                    if use_gemini and client is not None:
                        try:
                            blocks = build_content_blocks([ld], profiles)
                            raw_audio = synthesize_gemini_with_retry(
                                client=client,
                                model=args.model,
                                temperature=args.temperature,
                                content_blocks=blocks,
                                profiles=profiles,
                            )
                            meta = ensure_wav_24k_mono(raw_audio, line_wav)
                            engine_used = "gemini_tts"
                            if args.delay > 0:
                                time.sleep(args.delay)
                        except Exception as exc:
                            if args.engine == "gemini":
                                raise
                            print(
                                f"  [WARN] Gemini TTS gagal di {ld['line_id']} ({exc}); "
                                "fallback ke Edge TTS...",
                                flush=True,
                            )
                            meta, words = synth_line_edge(ld, line_wav)
                    else:
                        meta, words = synth_line_edge(ld, line_wav)

                    print(
                        f"  [OK]   {scene.scene_id}/{ld['line_id']} ({ld['speaker']}, "
                        f"{engine_used}, {meta['duration_sec']}s)",
                        flush=True,
                    )
                    done_lines_work += 1
                    print(
                        f"[PROGRESS {done_lines_work}/{max(1, total_lines_work)}] "
                        f"Suara {scene.scene_id}/{ld['line_id']} selesai ({engine_used})",
                        flush=True,
                    )

                dur_sec = float(meta["duration_sec"])
                start_sec = round(scene_cursor, 4)
                end_sec = round(scene_cursor + dur_sec, 4)
                pause_ms = int(ld.get("pause_after_ms", 350))
                scene_cursor = end_sec + (pause_ms / 1000.0)

                scene_lines_out.append(
                    {
                        "line_id": ld["line_id"],
                        "speaker": ld["speaker"],
                        "text": get_display_text(ld),
                        "tts_text": get_tts_text(ld),
                        "display_text": get_display_text(ld),
                        "emotion": ld.get("emotion", "neutral"),
                        "emotion_style": ld.get("emotion_style"),
                        "camera_focus": ld.get("camera_focus"),
                        "wav_file": str(line_wav.relative_to(ep_dir)),
                        "play_audio": True,
                        "tts_engine": engine_used,
                        "duration_sec": round(dur_sec, 4),
                        "pause_after_ms": pause_ms,
                        "start_sec": start_sec,
                        "end_sec": end_sec,
                        "words": words,
                    }
                )

        scene_duration = round(max(1.0, scene_cursor), 4)
        timings_scenes[scene.scene_id] = {
            "duration_sec": scene_duration,
            "lines": scene_lines_out,
        }
        audio_manifest_scenes.append(
            {
                "scene_id": scene.scene_id,
                "type": scene.type,
                "duration_sec": scene_duration,
                "duration_frames": int(round(scene_duration * fps)),
                "sample_rate": TARGET_SAMPLE_RATE,
                "channels": TARGET_CHANNELS,
                "lines": [
                    {
                        "line_id": sl["line_id"],
                        "wav_path": sl["wav_file"],
                        "tts_engine": sl["tts_engine"],
                    }
                    for sl in scene_lines_out
                ],
            }
        )

    if args.dry_run:
        print("\n[DRY-RUN SELESAI] Manifest valid.")
        return 0

    ordered_timings = {
        s.scene_id: timings_scenes[s.scene_id]
        for s in manifest.scenes
        if s.scene_id in timings_scenes
    }
    total_duration = round(
        sum(float(v["duration_sec"]) for v in ordered_timings.values()), 4
    )

    timings_payload = {
        "episode_id": manifest.episode_id,
        "tts_engine": "edge_tts_fallback" if any_edge_fallback else "gemini_tts",
        "needs_rvc": any_edge_fallback,
        "scenes": ordered_timings,
        "total_duration_sec": total_duration,
    }
    timings_path.write_text(
        json.dumps(timings_payload, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    audio_manifest_payload = {
        "episode_id": manifest.episode_id,
        "model": args.model if not any_edge_fallback else "edge-tts-fallback",
        "temperature": args.temperature,
        "fps": fps,
        "sample_rate": TARGET_SAMPLE_RATE,
        "channels": TARGET_CHANNELS,
        "needs_rvc": any_edge_fallback,
        "total_duration_sec": total_duration,
        "total_frames": sum(
            int(round(float(v["duration_sec"]) * fps))
            for v in ordered_timings.values()
        ),
        "scenes": audio_manifest_scenes,
    }
    audio_manifest_path.write_text(
        json.dumps(audio_manifest_payload, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    update_status(
        ep_dir,
        "02_audio_base",
        {
            "status": "done",
            "tts_engine": timings_payload["tts_engine"],
            "needs_rvc": any_edge_fallback,
            "total_duration_sec": total_duration,
        },
    )
    print(
        f"\n[DONE] Total durasi episode: {total_duration:.2f}s | "
        f"engine={timings_payload['tts_engine']} | needs_rvc={any_edge_fallback}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
