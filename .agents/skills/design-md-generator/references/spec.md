# DESIGN.md format reference

DESIGN.md has two parts: optional YAML frontmatter holding structured design tokens, then a markdown body in a fixed section order. The format was introduced with Google Stitch and is documented in the open `google-labs-code/design.md` spec. It is young and may change, so if the user points to a newer spec, follow theirs.

The tokens are the normative values. The prose explains how to apply them.

## Frontmatter

```yaml
---
name: Product Name Design System
description: One sentence on the visual direction.
colors:
  primary: "#1A7F5A"
  on-primary: "#FFFFFF"
  surface: "#FFFFFF"
  on-surface: "#14201B"
  accent: "#F2B134"
  danger: "#C0392B"
typography:
  headline-lg:
    fontFamily: Inter
    fontSize: 40px
    fontWeight: 700
    lineHeight: 1.15
  body-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: Inter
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
  xl: 40px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    padding: 12px 20px
---
```

Rules:
- Valid units are `px`, `em`, `rem`. Quote hex colors.
- Inside `components`, reference other tokens with `{group.name}` (for example `{typography.label-md}`). Every reference must resolve.
- Token names are lowercase with hyphens. Typography names use `role-size` (`headline-lg`, `body-md`, `label-sm`). Most systems have 9 to 15 typography levels; a compact file can use 5 to 8.
- If a section is intentionally absent, list it under an `omitted` array so linters do not warn (for example `omitted: [components]`).
- Tokens convert easily to and from `tokens.json`, Figma variables, and Tailwind theme config. Keep the structure plain so that stays true.

## Body sections, in this order

Use `##` headings. Skip a section only when it genuinely does not apply.

1. **Overview**: two to four sentences on what the interface should feel like and the tradeoffs that define it (dense vs airy, playful vs serious). This is the fallback guidance when no rule covers a case.
2. **Colors**: each palette with its role. `primary` is required. State which color is the dominant surface and which is reserved for primary action. Mention contrast constraints.
3. **Typography**: families, the scale, and what each level is for. Say how heavy headings feel and any size caps.
4. **Layout**: grid, max content width, spacing scale and how it is applied, breakpoints if relevant.
5. **Elevation and Depth**: how layers are separated: shadows, borders, tint, or whitespace. Pick one primary approach.
6. **Shapes**: corner radius rules and any signature shapes.
7. **Components**: the handful of components that define the look (buttons, inputs, cards, nav). Describe states (hover, focus, disabled) briefly.
8. **Do's and Don'ts**: five to ten concrete, checkable rules. Prefer rules that block common AI defaults.
9. **Motion** (optional extension): durations, easing, and spring settings. Useful for video (Remotion) and animated UI. See the template.

## Writing guidance per section

- Prefer "Cards are separated by a 1px border in `outline`, never by shadow" over "Cards feel light".
- Give numbers where a number is possible, and a reason where it is not.
- Prose may use descriptive color names that map to token names, so long as the mapping is clear.

## Profile extensions

The open spec covers UI design systems. For video, `references/profile-video.md` adds optional `canvas`, `themes`, and `motion` keys and swaps the Components section for Scene Layouts. These keys are extensions, so a strict linter may flag them. If strict compliance is needed, move them into prose.
