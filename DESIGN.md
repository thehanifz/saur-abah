---
name: POVcast Motion Video Design System
description: Warm nostalgic Indonesian 2D vector podcast & editorial motion-graphic look and motion rules for Remotion renders (`saur-abah`).
canvas:
  width: 1920
  height: 1080
  fps: 24
  safeMargin: 5%
colors:
  primary: "#993D22"
  accent: "#E0914D"
  ink: "#261B14"
  paper: "#F4ECDC"
  danger: "#C92A2A"
themes:
  paper-warm:
    surface: "#F1E4CD"
    on-surface: "#261B14"
    accent: "#993D22"
  sage-nostalgia:
    surface: "#E5ECDC"
    on-surface: "#1F2B24"
    accent: "#2C594D"
  sunset-sepia:
    surface: "#F2D5B7"
    on-surface: "#2B1A12"
    accent: "#8A391E"
  dark-editorial:
    surface: "#19221F"
    on-surface: "#F7EFE2"
    accent: "#E0914D"
typography:
  headline-xl:
    fontFamily: "Liberation Sans, DejaVu Sans, sans-serif"
    fontSize: 56px
    fontWeight: 800
    lineHeight: 1.12
  headline-md:
    fontFamily: "Liberation Sans, DejaVu Sans, sans-serif"
    fontSize: 36px
    fontWeight: 800
    lineHeight: 1.18
  body-md:
    fontFamily: "Liberation Sans, DejaVu Sans, sans-serif"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.32
  subtitle:
    fontFamily: "Liberation Sans, DejaVu Sans, sans-serif"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 1.28
  label-md:
    fontFamily: "Liberation Sans, DejaVu Sans, sans-serif"
    fontSize: 20px
    fontWeight: 800
    letterSpacing: 0.04em
rounded:
  sm: 12px
  md: 16px
  lg: 28px
  full: 9999px
motion:
  beat-min: 48f    # 2.0s at 24fps (from code: scripts/01_manifest.py)
  beat-max: 132f   # 5.5s at 24fps (from code: scripts/01_manifest.py)
  transition-snappy: 9f  # 0.375s at 24fps (from code: StudioPodcastScene.tsx)
  spring-snappy: { damping: 16, stiffness: 180 }
  stagger: 4f      # 0.167s between sibling elements (from code: VisualBeatsScene.tsx)
---

## Overview

`POVcast Motion` pairs cozy bamboo-saung storytelling between an elderly Indonesian grandfather (*Abah*) and his grandchild (*Ujang / Jang*) with crisp, nostalgic editorial motion graphics. The visual language favors warm paper tones, bold dark-brown ink outlines, and calm readable pacing over glossy neon or sterile corporate templates. When any choice is unclear, choose readability on mobile screens over decorative clutter.

## Canvas and Safe Area

- **Landscape (Long-Form, `from code`):** `1920×1080` at `24 fps` (`remotion-studio/src/Root.tsx`, `ep004` manifest).
- **Vertical (Shorts, `from code`):** `1080×1920` at `24 fps` (`studio-web/server/acp/acpManager.ts`).
- **Safe Area (`5%`, `from code` tokens):** Keep headlines, badges, progress bars, and subtitles inside `96px` horizontal and `54px` vertical margins on `1920×1080` (for `1080×1920`, keep bottom `15%` clear and headlines away from top/right platform chrome).
- **Document Mismatch Flag:** Older `skill_visual_director.md` prose mentions `30fps` in transition timing examples, whereas `Root.tsx` and manifests render at `24 fps`. Always compute frames at `24 fps`.

## Colors and Themes

- **Primary & Accent Roles:** `primary` (`#993D22`, warm terracotta-brick) highlights kickers, step badges, and callout pills on light surfaces (`~6.3:1` white-text contrast). `accent` (`#E0914D`, warm amber) leads on dark backgrounds (`~7.6:1` dark-ink contrast). `danger` (`#C92A2A`) is reserved exclusively for hand-drawn ink circles, cross-outs, and cut signals (`action_fx`).
- **`paper_warm` (`from code` + calibrated):** Warm vintage notebook cream (`#F1E4CD`) with ink `#261B14`, vertical binder margin line, subtle dot-grid, and warm morning bokeh. Default for everyday nostalgia & explanations.
- **`sage_nostalgia` (`from code` + calibrated):** Soft tea-garden sage (`#E5ECDC`) with ink `#1F2B24`, accent `#2C594D`, and layered curved village hills. Fits outdoor village, childhood, and serene reflection scenes.
- **`sunset_sepia` (`from code` + calibrated):** Late-afternoon amber-peach (`#F2D5B7`) with ink `#2B1A12`, accent `#8A391E`, glowing sun disk, and dusk hills. Fits memories, waiting, afternoon travel, and emotional beats.
- **`dark_editorial` (`from code` + calibrated):** Deep forest charcoal (`#19221F`) with warm cream ink `#F7EFE2`, drafting blueprint grid, and amber highlight `#E0914D`. Fits serious contrasts, urgent stories (telegrams), night settings, and key takeaways.
- **Studio Backdrop (`estimated` from `studio-saung-flat.jpg`):** Warm bamboo amber `#D7A36B`, foliage sage `#7FA468`, lantern glow `#FFD875`, dark timber outline `#6F4329`.
- **Contrast Rule:** Body/headline ink must maintain `>= 7:1` against card/canvas fills; kicker pills maintain `>= 6:1`; subtitles render `#FAF4EA` over `rgba(16, 11, 8, 0.90)` (`> 14:1`).

## Typography

- **Font Stack (`from code` + host `fc-list`):** `"Liberation Sans", "DejaVu Sans", sans-serif` (offline-guaranteed on CasaOS Chromium without network font loading).
- **Hierarchy & Casing:**
  - `headline-xl` (`56px`, weight `800`): Scene beat titles in Sentence/Title Case, strictly **2–5 meaningful words** (never broken mid-phrase).
  - `headline-md` (`36px`, weight `800`): Split-comparison column headers & stamp badges (ALL CAPS allowed on stamps/kickers only).
  - `body-md` (`32px`, weight `600`): Editorial card numbered points (`1..3` points max per card).
  - `subtitle` (`36px`, weight `600`, max width `1040px` landscape / `86%` vertical): Short anti-spoiler phrases (<= 5–6 words / <= 42 chars per cue, Sentence case, zero speaker prefix, synced via `faster-whisper`).
  - `label-md` (`20px`, weight `800`, letter-spacing `0.04em`): Top kicker badge (`ALL CAPS`) & episode title badge.

## Illustration Style

- **Visual Identity (`from code`):** Flat 2D warm editorial vector illustration, bold saturated warm tones (terracotta, forest sage, ochre, cream), dark warm-brown outlines (`~8–12px` at `1024×1024`), generous outer padding, crisp transparent RGBA cutout, and **zero gibberish text or watermarks inside raster images**.
- **Static Prompt Suffix Source:** `STYLE_SUFFIX` and solid `#FFFFFF` isolation live centrally in [kaggle-worker/burst_kernel.py](kaggle-worker/burst_kernel.py); do not duplicate the suffix inside manifests or here.
- **Crisp SVG Exceptions:** Dense numeric grids or tiny text (e.g., `CalendarDec2026SVG` inside `VisualBeatsScene.tsx`) and action annotations (`action_fx`) render directly in local Remotion vector SVG rather than raster diffusion.

## Characters

- **Abah (`from code`: `AbahSvgRig.tsx`):** 75-year-old Sundanese-Indonesian grandfather; terracotta-brown Sundanese koko/pangsi shirt (`#6E472B`, collar `#EFE3D3`), dark Sundanese **Makutawangsa / iket kepala** (`#26201D` with gold batik trim `#C99B52` & side knot), round glasses with lens shine, thick white eyebrows & mustache; seated 3/4 facing right (`translate(465, 595)` inside `SaungStudioSvg`, camera closeup `pan [430, 35] zoom 1.85x`). Articulated FK arm supports `rest`, `explain`, `sip_tea`, `wave`, `thumbs_up`. Speak rules live in `skill_voice_director_tts.md`.
- **Cucu / Jang (`from code`: `CucuSvgRig.tsx`):** Early-20s co-host; sage-green tee (`#3D6B52`) with open warm-ochre overshirt (`#B87D4B`), dark jambul hair; seated 3/4 facing left (`translate(1455, 600)` inside `SaungStudioSvg`, camera closeup `pan [-430, 35] zoom 1.85x`).

## Scene Layouts

Exact schema enum values (`scripts/pipeline_common.py`, `remotion-studio/src/types.ts`):
- **`studio_podcast` (`StudioPodcastScene.tsx` / `SaungStudioSvg.tsx`):** 4-layer parallax pure-SVG bamboo saung (`0.28x` sunset rice fields, `0.94x` 1-point perspective bamboo saung, `1.00x` rattan chairs + articulated `AbahSvgRig`/`CucuSvgRig`, `1.07x` wood table + boom mics + gorengan + steaming tea), speaker-locked `9f` camera (`1.0x` wide / `1.85x` closeup), Rhubarb lip-sync, eye blink, and FK arm gimmicks. Required at opening, closing, and every 2–3 motion scenes.
- **`editorial_card` (`VisualBeatsScene.tsx`):** Two-column balanced card (`rounded: 28px`) alternating asset pedestal left/right per beat with `1–3` numbered `card_points[]`.
- **`multi_element` (`VisualBeatsScene.tsx`):** Two or three paired/sequenced asset pedestals (`rounded: 32px`, `350px` box on 1080p) with staggered `4f` reveal.
- **`split_contrast` (`VisualBeatsScene.tsx`):** Side-by-side comparison (`contrast_left` green border `#356659` vs `contrast_right` terracotta `#993D22`), zero invented percentage bars.
- **`center_callout` (`VisualBeatsScene.tsx`):** Enriched single circular pedestal (`420px`) with soft halo, `callout` pill, and optional `note` ribbon.
- **`studio_cutback` (`VisualBeatsScene.tsx`):** Mid-scene full-screen cutback to the Saung hosts for reactions/punchlines; **`pip_speaker: true`** shows `MiniHostPip` (`176×176`, rounded `24px`) top-right with live Rhubarb lip-sync.
- **`action_fx` Overlay (`from code`):** Word-timed SVG animations (`draw_circle`, `cross_out`, `signal_cut`, `rain_drops`, `coin_drop`, `highlight_arrow`).

## Motion

- **Beat Duration (`from code`):** `48f`–`132f` (`2.0s–5.5s` at `24fps`).
- **Camera & Entrance:** Camera speaker-lock ease `9f` (`0.375s`); spring preset `{ damping: 16, stiffness: 180 }` settling within `6f–10f`; sibling element stagger `4f`; `action_fx` draw sweep `13f` (`0.55s`).
- **Continuous Micro-Motion:** Backdrop subtle scale drift `1.0 → 1.035` over every beat (`bgDriftScale`), floating bokeh (`Math.sin(frame * 0.028)`), idle breathing `Math.sin(frame * 0.12) * 2.5px`, speaking nod `Math.sin(frame * 0.42) * 2.0deg`.

## Audio-Visual Hooks

- **Beat SFX (`VisualBeatsScene.tsx`, `from code`):** `paper_flip`, `pop_wood`, `sparkle_warm`, `whoosh_soft` played at `volume=0.251` (`~-12 dB`), alongside scene intro `sfx_in`.
- **Sync Rule:** `sync_keyword` on beats, elements, and `action_fx` binds entrance/draw triggers to `word_timings.json` (`faster-whisper`) so visuals never spoil punchlines early.

## Related Documents

- [panduan-muse.md](panduan-muse.md) — Entrypoint checklist, Do's/Don'ts, and ready-to-use AI partner prompt.
- [system_constraints_hardware_guardrails.md](system_constraints_hardware_guardrails.md) — CasaOS 2-core/6 GB limits, `safe_run.sh`, and Kaggle T4 constraints.
- [prd_cerita_dari_abah.md](prd_cerita_dari_abah.md) — 5-stage pipeline architecture and episode schema overview.
- [pengaturan_generate_naskah_dan_voice.md](pengaturan_generate_naskah_dan_voice.md) — Muse script pacing (`14–16` scenes, `1` WAV/scene) and TTS settings.
- [skill_voice_director_tts.md](skill_voice_director_tts.md) — Character voice rules, Sunda-Indonesian dialect, and phonetic `tts_text` formatting.
- [skill_visual_director.md](skill_visual_director.md) — 5 Visual Laws, asset decomposition, and noun/action coverage rules.
- [.agents/skills/kaggle-burst-operations/SKILL.md](.agents/skills/kaggle-burst-operations/SKILL.md) — Kaggle Dual-T4 execution, `30m QUEUED` auto-reset, and troubleshooting.

## Do's and Don'ts

- **Do** import all palette, theme, safe-margin, radius, and typography tokens from `remotion-studio/src/theme.ts` so Preview and Render stay unified.
- **Do** keep every title, top progress rail, badge, and subtitle strictly inside the `5%` safe margin (`96px` horizontal, `54px` vertical on 1080p).
- **Do** alternate themes (`paper_warm` / `sage_nostalgia` / `sunset_sepia` / `dark_editorial`) and layouts (`editorial_card` / `multi_element` / `split_contrast` / `studio_cutback`) so no scene becomes a monotonous single-PNG slideshow.
- **Don't** leave any frame fully static for longer than `132f` (`5.5s` at `24fps`), and don't exceed `3` consecutive `motion_graphic` scenes without a Saung return.
- **Don't** duplicate `note` and `el.callout` with identical text on the same beat, and don't invent percentage bars outside `data_comparison`.
- **Don't** render calendar grids or dense numeric labels via SDXL — always use local Remotion SVG components when exact text matters.
