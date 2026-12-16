---
name: <Channel or Series> Video Design System
description: <One sentence on the visual direction and mood of the videos.>
canvas:
  width: 1920
  height: 1080
  fps: 30
  safeMargin: 5%
colors:
  primary: "<hex>"
  accent: "<hex>"
  ink: "<hex>"
  paper: "<hex>"
  danger: "<hex>"
themes:
  <theme-name-1>:
    surface: "<hex>"
    on-surface: "<hex>"
    accent: "<hex>"
  <theme-name-2>:
    surface: "<hex>"
    on-surface: "<hex>"
    accent: "<hex>"
typography:
  headline-xl:
    fontFamily: <Family>
    fontSize: 104px
    fontWeight: 800
    lineHeight: 1.05
  headline-md:
    fontFamily: <Family>
    fontSize: 72px
    fontWeight: 700
    lineHeight: 1.1
  body-md:
    fontFamily: <Family>
    fontSize: 40px
    fontWeight: 500
    lineHeight: 1.25
  subtitle:
    fontFamily: <Family>
    fontSize: 44px
    fontWeight: 600
    lineHeight: 1.2
  label-md:
    fontFamily: <Family>
    fontSize: 32px
    fontWeight: 700
    letterSpacing: 0.04em
rounded:
  sm: 8px
  md: 16px
  full: 9999px
motion:
  beat-min: <frames>f
  beat-max: <frames>f
  transition-snappy: <frames>f
  spring-snappy: { damping: <n>, stiffness: <n> }
  stagger: <frames>f
---

## Overview

<Two to four sentences: what the videos should feel like, who watches them, and the tradeoff that defines the look (warm vs slick, dense vs airy).>

## Canvas and Safe Area

<Resolution, fps, aspect ratio, and where each came from (code or doc). Margin rule for titles and subtitles. For vertical formats, the zones to keep clear. Flag any fps mismatch between project documents.>

## Colors and Themes

<Palette roles. Then one line per theme: when to use it and what mood it carries. Contrast note per theme.>

## Typography

<Families and fallback, casing convention, headline length rule, subtitle rules (lines, characters per line, sync style).>

## Illustration Style

<Style contract for assets: flat or shaded, line weight, palette limit, cutout background rule, no text inside images. Point to where the generation style lives in code.>

## Characters

<One short entry per recurring character: name, role, speech style, framing rules, where the character sheet lives.>

## Scene Layouts

<Named layouts and when each fits. Use the exact names from the project's schema.>

## Motion

<Beat length, transitions in frames, spring presets, stagger, the continuous micro-motion rule, entrance and exit patterns. Seconds in parentheses.>

## Audio-Visual Hooks

<SFX naming per transition type, relative loudness, subtitle highlight sync. Keep it short.>

## Related Documents

<One line per existing project document that covers process or pacing, for example a director skill or PRD. Do not copy their rules here.>

## Do's and Don'ts

- Do <checkable rule>.
- Do <checkable rule>.
- Don't <rule that blocks a common AI default, such as a static frame or an oversized title>.
- Don't <rule>.
- Don't <rule>.
