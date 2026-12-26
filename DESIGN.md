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
  spring-snappy: { damping: 18, stiffness: 200, mass: 0.9 }
  stagger: 4f      # 0.167s between sibling elements (from code: VisualBeatsScene.tsx)
---

## Overview

`POVcast Motion` pairs cozy bamboo-saung storytelling between an elderly Indonesian grandfather (*Abah*) and his grandchild (*Ujang / Jang*) with crisp, nostalgic editorial motion graphics. The visual language favors warm paper tones, bold dark-brown ink outlines, and calm readable pacing over glossy neon or sterile corporate templates. When any choice is unclear, choose readability on mobile screens over decorative clutter.

## Canvas and Safe Area

- **Landscape (Long-Form, `from code`):** `1920×1080` at `24 fps` (`remotion-studio/src/Root.tsx`, `ep004` manifest).
- **Vertical (Shorts 2–3m, `from code`):** `1080×1920` at `24 fps` (`studio-web/server/acp/acpManager.ts`), 4–6 scenes (~220–300 words total).
- **Safe Area (`5%`, `from code` tokens):** Keep headlines, badges, progress bars, and subtitles inside `96px` horizontal and `54px` vertical margins on `1920×1080`. On `1080×1920`, subtitles sit at `SAFE_AREA.verticalBottom: 260px` (`~13.5%` clear of platform caption/controls), vertical cards/widgets sit at `top: 310..320` and `bottom: 440` (`note` at `bottom: 440`), `MiniHostPip` is `148×148` (`right` header inset `204`), and vertical `stamp_badge` sits at `top: 225/235, right: 48` (`28px`).

## Colors and Themes

- **Primary & Accent Roles:** `primary` (`#993D22`, warm terracotta-brick) highlights kickers, step badges, and callout pills on light surfaces (`~6.3:1` white-text contrast). `accent` (`#E0914D`, warm amber) leads on dark backgrounds (`~7.6:1` dark-ink contrast). `danger` (`#C92A2A`) is reserved exclusively for hand-drawn ink circles, cross-outs, and cut signals (`action_fx`).
- **`paper_warm` (`from code` + calibrated):** Warm vintage notebook cream (`#F1E4CD`) with ink `#261B14`, vertical binder margin line, subtle dot-grid, and warm morning bokeh. Default for everyday nostalgia & explanations.
- **`sage_nostalgia` (`from code` + calibrated):** Soft tea-garden sage (`#E5ECDC`) with ink `#1F2B24`, accent `#2C594D`, and layered curved village hills. Fits outdoor village, childhood, and serene reflection scenes.
- **`sunset_sepia` (`from code` + calibrated):** Late-afternoon amber-peach (`#F2D5B7`) with ink `#2B1A12`, accent `#8A391E`, glowing sun disk, and dusk hills. Fits memories, waiting, afternoon travel, and emotional beats.
- **`dark_editorial` (`from code` + calibrated):** Deep forest charcoal (`#19221F`) with warm cream ink `#F7EFE2`, drafting blueprint grid, and amber highlight `#E0914D`. Fits serious contrasts, urgent stories (telegrams), night settings, and key takeaways.
- **Studio Backdrop (`from code`: `SaungIllustration.tsx`):** Detailed cel-shaded illustration `remotion-studio/public/saung/latar.jpg` (`1920×1080`): woven bamboo walls, thatched eaves, armless rattan chairs (backrest only), wooden tea table, lush green garden in warm daylight. Live vector layers on top: flickering lantern glow, `POVCAST MOTION` hanging sign, floating dust, soft vignette. The two table cups (`cangkir_*.png`) are cut from the `badan_pegang` art so they match the cup being drunk. No microphones: the scene reads as an ordinary chat. A replacement backdrop must keep both chairs armless (the hosts' thighs angle toward the camera and would cut through armrests), plus both chairs, the table, and the horizon in the same positions.
- **Contrast Rule:** Body/headline ink must maintain `>= 7:1` against card/canvas fills; kicker pills maintain `>= 6:1`; subtitles render `#FAF4EA` over `rgba(16, 11, 8, 0.90)` (`> 14:1`).

## Typography

- **Font Stack (`from code` + host `fc-list`):** `"Liberation Sans", "DejaVu Sans", sans-serif` (offline-guaranteed on CasaOS Chromium without network font loading).
- **Hierarchy & Casing:**
  - `headline-xl` (`56px`, weight `800`): Scene beat titles in Sentence/Title Case, strictly **2–5 meaningful words** (never broken mid-phrase).
  - `headline-md` (`36px`, weight `800`): Split-comparison column headers & stamp badges (ALL CAPS allowed on stamps/kickers only).
  - `body-md` (`32px`, weight `600`): Editorial card numbered points (`1..3` points max per card).
  - `subtitle` (`36px` landscape / `50px` vertical, weight `600`, max width `1080px` landscape / `88%` vertical): Short anti-spoiler phrases (<= 5–6 words / <= 42 chars per cue, Sentence case, zero speaker prefix, synced via `faster-whisper`).
  - `label-md` (`20px`, weight `800`, letter-spacing `0.04em`): Top kicker badge (`ALL CAPS`) & episode title badge.

## Illustration Style

- **Visual Identity (`from code`):** Flat 2D warm editorial vector illustration, dark warm-brown outlines (`~8–12px` at `1024×1024`), generous outer padding, crisp transparent RGBA cutout, and **zero gibberish text or watermarks inside raster images**. General editorial assets may use terracotta, forest sage, ochre, and cream; the Saung hosts use the dedicated pastel costume palette specified below.
- **Static Prompt Suffix Source:** `STYLE_SUFFIX` and solid `#FFFFFF` isolation live centrally in [kaggle-worker/burst_kernel.py](kaggle-worker/burst_kernel.py); do not duplicate the suffix inside manifests or here.
- **Crisp SVG Exceptions:** Dense numeric grids or tiny text (e.g., `CalendarDec2026SVG` inside `VisualBeatsScene.tsx`) and action annotations (`action_fx`) render directly in local Remotion vector SVG rather than raster diffusion.

## Characters

- **Rendering (`from code`: `HostIllustration.tsx`, `hostPose.ts`, `hostSprites.ts`):** Hosts are layered raster illustrations in `remotion-studio/public/characters/{abah,cucu}/`, composited inside the SVG saung. Whole-body poses (`badan_*`, `seruput`) and expressions (`kepala_*`) are chosen independently; four mouth openings (`mulut_*`) follow Rhubarb visemes and `kedip` handles blinking. Limbs are never bent in code: a new gesture needs a new illustration aligned to the same `1344×756` canvas. Head nod stays within `±1.2deg`; breathing is `±0.4%`.
- **Looking at the camera (`from code`: `hostPose.ts`, `hostSprites.ts`):** `look_at_camera: true` on a dialogue line swaps the speaker to the front-facing `*_kamera` sprites (head, neck, four mouths, blink) for that line; both swaps are hidden by a blink. The listener stays in 3/4 view, laughter returns to 3/4, and there is a single front-facing expression. Use on at most 1–2 lines per episode, only for lines addressed to the audience.
- **Abah:** 75-year-old Sundanese-Indonesian grandfather; cream collarless koko (`#E8DCC4`), dark batik **iket kepala** with thin gold trim and side knot, round glasses, thick white eyebrows & mustache, brown ceramic cup; seated 3/4 facing right. Speak rules live in `skill_voice_director_tts.md`.
- **Cucu / Jang:** Early-20s co-host; cream tee (`#F1E6D0`) with open slate-blue overshirt (`#4C7C93`), short dark hair with a slight quiff, cream cup; seated 3/4 facing left.

## Scene Layouts

Exact schema enum values (`scripts/pipeline_common.py`, `remotion-studio/src/types.ts`):
- **`studio_podcast` (`StudioPodcastScene.tsx` / `SaungStudioSvg.tsx`):** illustrated bamboo saung with illustrated hosts seated in its armless rattan chairs, plus illustrated table cups, a vector sign, and lantern glow. In `speaker_locked` mode, the active speaker receives a close-up by default and the nearest upcoming/previous speaker is held during dialogue gaps; explicit `camera_focus: "wide"` or a named close-up overrides this. Landscape uses `1.12x` wide / `1.85x` close-up; vertical uses `1.38x` (Abah) / `1.25x` (Cucu) close-up to keep the host inside the `9:16` slice. Close-up to close-up is a hard cut; moves to/from `wide` ease over `9f`; every shot pushes in `1%` per second (max `8%`). On lines `>= 5.5s` the camera may cut away for `2.4s` to the listener sipping tea (automatic, never over the end of the line, max once per `25s` per host). Includes Rhubarb lip-sync, eye blink, whole-pose switching, and table mugs that hide while a host holds the cup. Required at opening, closing, and every 2–3 motion scenes.
- **`editorial_card` (`VisualBeatsScene.tsx`):** Two-column balanced card (`rounded: 28px`) alternating asset pedestal left/right per beat with `1–3` numbered `card_points[]`.
- **`split_contrast` (`VisualBeatsScene.tsx`):** Side-by-side comparison (`contrast_left` green border `#356659` vs `contrast_right` terracotta `#993D22`), zero invented percentage bars.
- **`center_callout` (`VisualBeatsScene.tsx`):** Enriched single circular pedestal (`420px`) with soft halo, `callout` pill, and optional `note` ribbon.
- **`studio_cutback` (`VisualBeatsScene.tsx`):** Mid-scene full-screen cutback to the Saung hosts for reactions/punchlines; **`pip_speaker: true`** shows `MiniHostPip` (`176×176`, rounded `24px`) top-right with live Rhubarb lip-sync.
- **6 New 2D Editorial SVG Layouts (`VisualBeatsScene.tsx` / `components/widgets/`):**
  - **`vox_collage` (`PaperCutoutFrame`):** `frame_style: "cutout"` paper border (`#FAF4EA`), micro-tilt, warm layered paper shadows, and `HighlighterHeadline` (`highlight_word`).
  - **`blueprint_callout` (`LeaderCalloutDiagram`):** Borderless focal SVG/asset paired with animated elbow leader-lines and label pills (`callouts[]`).
  - **`diagram_flow` / `process_flow` (`CauseEffectFlow`):** Step-by-step cause-and-effect boxes connected by animated SVG arrows (`flow_nodes[]`).
  - **`map_route` (`MapRouteWidget`):** Pure-SVG editorial map with `route_stops[]` and progressive dashed crimson route path (zero WebGL/Mapbox).
  - **`timeline_track` (`TimelineTrackWidget`):** Horizontal (16:9) / vertical (9:16) milestone track (`milestones[]`) illuminating sequentially.
  - **`quote_highlight` (`QuoteHighlightCard`):** Large editorial quote card with ink quotation mark accents and keyword highlight sweep.
- **`object_3d` (`components/three/Object3D.tsx`, `Object3DCanvas.tsx`):** The only WebGL layout. One toon-shaded prop (`model_3d: "koin" | "teko"`) spins in and sways on the standard circular pedestal: three flat shade steps, `#261B14` inverted-hull outline, palette colors, flat ground ellipse, no realtime shadows. Chosen per beat with `render_mode: "3d"` (default 2D; the saved 2D `layout`/`elements` are kept for switching back). Max 2 beats per scene. Rendered with `--gl=angle-egl` (iGPU, `swangle` fallback); every other scene keeps its usual renderer. Hosts, saung, text, maps, and diagrams stay 2D.
- **`action_fx` Overlay (`from code`):** Word-timed SVG animations (`draw_circle`, `cross_out`, `signal_cut`, `rain_drops`, `coin_drop`, `highlight_arrow`, `highlighter_swipe`).
- **`HookTeaserScene` Cold-Open (`from code`: `components/hook/HookTeaserScene.tsx`):** Automatic pre-`s01` black-and-white teaser (`16:9` & `9:16`) selecting **1–2 dialogue clips (`<= 20.0s` total)** from `climax`/`story` scenes (skipping `s01`, `intro`, `closing`, single-scene episodes, and episodes with an explicit `hook_source_scene_id`). A top-level manifest `hook_line_ids` (1–2 `line_id`, played in the listed order, any scene) overrides the automatic pick. Reuses source audio/visemes/beats/subtitles via nested `<Sequence>` offsets with zero extra TTS. Renders plain monochrome (`grayscale(1) contrast(1.14) brightness(0.94)`), subtle dark edge vignette, and warm-white `#FAF4EA` flash transitions (`4–5f`) between clips and into `s01` (zero extra teaser text labels).

## Motion

- **Beat Duration (`from code`):** `48f`–`132f` (`2.0s–5.5s` at `24fps`).
- **Camera & Entrance:** Camera speaker-lock ease `9f` (`0.375s`); spring preset `{ damping: 18, stiffness: 200, mass: 0.9 }` (source: `components/motion/motionPrimitives.ts`; `DESIGN_MOTION.springSnappy` in `theme.ts` is unused) settling within `6f–10f` (pop `{ damping: 14, stiffness: 240, mass: 0.85 }`); sibling element stagger `4f`; `action_fx` draw sweep `13f` (`0.55s`).
- **Continuous Micro-Motion:** Backdrop subtle scale drift `1.0 → 1.035` over every beat (`bgDriftScale`), floating bokeh (`Math.sin(frame * 0.028)`), host breathing `±0.4%` and head nod within `±1.2deg` (`HostIllustration.tsx`).

## Audio-Visual Hooks

- **Curated 15-SFX Catalog (`assets-shared/audio/`, 48kHz CC0/MIT) & `1.2s` Anti-Clutter Cooldown:**
  - *Transitions & Paper:* `whoosh_soft`, `paper_flip`, `card_snap`, `brush_ink`, `whoosh_curtain`, `pop_wood`, `sparkle_warm`.
  - *Actions & Thematic:* `coin_clink`, `scan_beep`, `notif_ping`, `stamp_thud`, `marker_swipe`, `marker_cross`, `marker_circle`, `glitch_cut`.
  - Auto-mapped across `beat.transition` (`~0.14`), `highlight_at_sec` (`marker_swipe`, `~0.18`), `stamp_badge.appear_at_sec` (`stamp_thud`, `~0.20`), and `action_fx.trigger_sec` (`~0.22`) with a minimum `1.2s` cooldown between consecutive SFX triggers.
- **Sync Rule:** `sync_keyword` on beats, elements, and `action_fx` binds entrance/draw triggers to `word_timings.json` (`faster-whisper`) so visuals never spoil punchlines early.

## Related Documents

- [panduan-muse.md](panduan-muse.md) — Entrypoint checklist, Do's/Don'ts, and ready-to-use AI partner prompt.
- [character_lock.md](character_lock.md) — Locked personalities, speech cadence, and dialogue guardrails for Abah & Ujang.
- [.agents/skills/editorial-svg-motion/SKILL.md](.agents/skills/editorial-svg-motion/SKILL.md) — 24fps editorial SVG motion tokens, 9f transitions, and the `object_3d`-only WebGL rule.
- [system_constraints_hardware_guardrails.md](system_constraints_hardware_guardrails.md) — CasaOS 2-core/6 GB limits, `safe_run.sh`, and Kaggle T4 constraints.
- [prd_cerita_dari_abah.md](prd_cerita_dari_abah.md) — 5-stage pipeline architecture and episode schema overview.
- [pengaturan_generate_naskah_dan_voice.md](pengaturan_generate_naskah_dan_voice.md) — Muse script pacing (`14–16` scenes, `1` WAV/scene) and TTS settings.
- [skill_voice_director_tts.md](skill_voice_director_tts.md) — Character voice rules, Sunda-Indonesian dialect, and phonetic `tts_text` formatting.
- [skill_visual_director.md](skill_visual_director.md) — 5 Visual Laws, asset decomposition, and noun/action coverage rules.
- [.agents/skills/kaggle-burst-operations/SKILL.md](.agents/skills/kaggle-burst-operations/SKILL.md) — Kaggle Dual-T4 execution, `3m QUEUED` auto-reset, and troubleshooting.

## Do's and Don'ts

- **Do** import all palette, theme, safe-margin, radius, and typography tokens from `remotion-studio/src/theme.ts` so Preview and Render stay unified.
- **Do** keep every title, top progress rail, badge, and subtitle strictly inside the `5%` safe margin (`96px` horizontal, `54px` vertical on 1080p).
- **Do** alternate themes (`paper_warm` / `sage_nostalgia` / `sunset_sepia` / `dark_editorial`) and layouts (`editorial_card` / `split_contrast` / `studio_cutback`) so no scene becomes a monotonous single-PNG slideshow.
- **Don't** leave any frame fully static for longer than `132f` (`5.5s` at `24fps`), and don't exceed `3` consecutive `motion_graphic` scenes without a Saung return.
- **Don't** duplicate `note` and `el.callout` with identical text on the same beat, and don't invent percentage bars outside `data_comparison`.
- **Don't** render calendar grids or dense numeric labels via SDXL — always use local Remotion SVG components when exact text matters.
