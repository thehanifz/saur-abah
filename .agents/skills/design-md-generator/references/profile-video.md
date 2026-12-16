# Video and motion-graphic profile

Use this profile when the project outputs video: Remotion compositions, YouTube long-form, Reels/TikTok/Shorts, animated explainers, podcast-style animation. A web-UI DESIGN.md (buttons, inputs, navigation) does not describe a video's look, so this profile swaps those parts for canvas, scene themes, on-screen type, illustration style, characters, layouts, and motion.

Use `assets/template-video.md` as the skeleton.

## What replaces what

| UI profile | Video profile |
| --- | --- |
| Spacing scale, breakpoints | Canvas size, fps, safe area |
| Components | Scene layouts and on-screen elements (headline card, callout, stamp, subtitle) |
| Elevation | Layering and background treatment (parallax, grain, vignette) |
| Interaction states | Entrance, hold, and exit behavior |
| Motion (optional) | Motion (required), expressed in frames |

## Sections that matter for video

**Canvas and safe area.** Record width, height, fps, and aspect ratio. Read them from the project (a manifest's `resolution` and `fps`, or the Remotion `Composition` props). If two project documents disagree about fps, do not pick silently: use the value the code actually renders with and tell the user about the mismatch. Titles and subtitles stay inside a margin of roughly 5% from every edge. For vertical 9:16 video, also keep key content out of the bottom fifth and the far right edge, where platform buttons and captions commonly overlap.

**Colors and themes.** Videos usually switch between several background themes. Make each theme a named token with its own surface, text, and accent colors, and explain when to use it (for example a warm paper theme for nostalgia, a dark editorial theme for dramatic reveals). Check text contrast per theme. Text over busy illustration needs more contrast than text on a flat surface, so aim for 7:1 there.

**On-screen typography.** Video text is read at a glance, so it is larger and heavier than web text. Starting defaults for 1080p, to adjust from the project: headlines 72 to 120px, supporting text at least 36px, subtitles around 40 to 48px, at most two lines of roughly 42 characters. Prefer medium to bold weights, and avoid thin faces. Note the casing convention (all-caps headlines, sentence-case subtitles) and the headline length rule (for example 2 to 5 meaningful words). Pick fonts that cover the project's language fully, including its diacritics.

**Illustration style.** If assets are illustrated or AI-generated, the style must stay identical across episodes. Record the style as a short contract: flat vector or shaded, line weight, palette limit, background requirement for cutouts (for example solid white then background removal), and "no text inside images". If a generation pipeline keeps a fixed style suffix in code, say where it lives and do not restate it, so there is one source of truth.

**Characters.** For recurring characters, give name, role, age feel, speech style, voice reference, framing rules, and where the rigged layers or character sheet live. Link to those files, and do not paste their contents.

**Scene layouts.** List the named layouts the project supports and when each fits. Build the list from the project's own schema or enums (`layout`, `template`, `theme`, `transition`) so names match the code exactly.

**Motion.** Give durations in frames at the project's fps, and seconds in parentheses. Cover: beat length range, transition set with frame lengths, spring presets (damping, stiffness, mass), stagger between sibling elements, the continuous micro-motion rule (nothing fully static for longer than a set time), and entrance and exit patterns. Copy values from the code when they exist.

**Audio-visual hooks.** Briefly note the SFX naming per transition type and the subtitle sync style (for example word-level highlight). Keep it to names and relative loudness.

## Stay in your lane

DESIGN.md describes identity: what things look like and how they move. If the project already has documents for process (a director skill, a PRD, hardware guardrails, a TTS pipeline), do not copy their rules in. Reference them by file name in one line each. When the DESIGN.md you write would conflict with an existing rule, follow the existing rule and report the conflict to the user.

## Extracting from a project repository

Read these, in order of reliability:
1. Theme or constants files in the Remotion project (for example `theme.ts`, `constants`, `tailwind.config`).
2. Font loading code (`@remotion/google-fonts`, `loadFont`, `@font-face`).
3. Schema or type definitions and manifests: the enums for `theme`, `layout`, `transition`, `template`, and the sample manifest.
4. Existing docs, PRD, and skill files for stated style rules.
5. Image assets (character sheets, studio backgrounds): sample or look at them for palette and line style.

Mark each value as `from code` (exact) or `estimated` (from images or prose).

## Frontmatter extensions

The open DESIGN.md spec does not define `canvas`, `themes`, or `motion`. These keys are practical extensions for video. A strict linter may flag them. If the user needs strict compliance, move them into prose sections, and tell them you did that.

```yaml
canvas:
  width: 1920
  height: 1080
  fps: 30
  safeMargin: 5%
themes:
  paper-warm:
    surface: "#F4E9D8"
    on-surface: "#2B2118"
    accent: "#C8553D"
motion:
  beat-min: 90f   # 3.0s at 30fps
  beat-max: 165f  # 5.5s at 30fps
  transition-snappy: 8f
  spring-snappy: { damping: 16, stiffness: 180 }
  stagger: 5f
```

Frame values use the suffix `f`. The sample numbers above are placeholders for the format only. Always use the project's real values.
