---
name: <Product Name> Design System
description: <One sentence on the visual direction.>
colors:
  primary: "#000000"
  on-primary: "#FFFFFF"
  surface: "#FFFFFF"
  on-surface: "#111111"
  surface-muted: "#F5F5F5"
  outline: "#E0E0E0"
  accent: "#000000"
  danger: "#C0392B"
typography:
  display-lg:
    fontFamily: <Family>
    fontSize: 48px
    fontWeight: 700
    lineHeight: 1.1
  headline-md:
    fontFamily: <Family>
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.2
  body-md:
    fontFamily: <Family>
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: <Family>
    fontSize: 13px
    fontWeight: 600
    letterSpacing: 0.02em
rounded:
  sm: 4px
  md: 8px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 48px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    padding: 12px 20px
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: 24px
---

## Overview

<Two to four sentences: what the interface should feel like, and the tradeoff that defines it. This is the fallback when no rule below covers a case.>

## Colors

- **Primary (`primary`)**: <where it appears. Reserved for the single main action per screen.>
- **Surface (`surface`, `surface-muted`)**: <dominant background and how the muted tone is used.>
- **Text (`on-surface`)**: <body text color and contrast note.>
- **Accent (`accent`)**: <sparing use, for highlights only.>
- **Danger (`danger`)**: <errors and destructive actions only.>

Contrast: <note pairs that pass or fail AA.>

## Typography

<Families, fallback stack, and what each level is for. State size caps and heading weight.>

## Layout

<Max content width, grid, how the spacing scale is applied (for example: `md` between related elements, `xl` between sections), breakpoints if relevant.>

## Elevation and Depth

<One primary approach: borders, shadows, tint, or whitespace. Say what is not used.>

## Shapes

<Radius rules and any signature shape.>

## Components

- **Buttons**: <primary vs secondary, hover and focus behavior.>
- **Cards**: <separation method, padding.>
- **Inputs**: <border, focus ring.>
- **Navigation**: <style and placement.>

## Do's and Don'ts

- Do <concrete, checkable rule>.
- Do <concrete, checkable rule>.
- Don't <rule that blocks a common AI default, such as oversized headings or gradient backgrounds>.
- Don't <rule>.
- Don't <rule>.

## Motion (optional, delete if not needed)

Useful for Remotion videos and animated UI.

- **Durations**: <for example: micro 150ms, standard 300ms, scene transition 600ms. For video, also give frames at 30fps.>
- **Easing**: <for example: ease-out for entrances, ease-in for exits.>
- **Spring**: <for example: `{ damping: 200 }` for smooth, no bounce; `{ damping: 12 }` for playful bounce.>
- **Stagger**: <delay between sibling elements, for example 4 to 6 frames.>
- **Rule**: <for example: text fades and rises 20px; nothing spins or flashes.>
