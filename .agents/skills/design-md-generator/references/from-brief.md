# Generating from a brief

The user describes a brand or mood in words. There is no ground truth to extract, so you are designing. Make confident choices, and keep them coherent.

## What to pin down

If the brief leaves these open, decide them yourself and state the assumption in your reply, rather than interrogating the user. Ask a question only if a wrong guess would waste the whole file (for example, you cannot tell if it is for a bank or a game).

- **Audience and product type**: sets formality, density, and trust signals.
- **Mood**: two or three adjectives. Translate each into a concrete choice (see below).
- **Theme**: light, dark, or both. Pick one as the default.
- **Existing assets**: a logo color, a font they already use, a competitor they admire. Honor these exactly.

## Translating mood into tokens

| Mood word | Typical choices |
| --- | --- |
| Calm, trustworthy | Blue or green primary, generous whitespace, 8px radii, light weights for body |
| Bold, energetic | Saturated primary, heavy headings, tight tracking, large contrast between sizes |
| Premium, editorial | Serif headlines, restrained palette, thin borders, wide margins |
| Technical, terminal | Dark surface, monospace accents, one neon accent, 1px borders, small radii |
| Friendly, playful | Rounded 16px+ radii, warm palette, rounded sans, softer contrast |

Treat this as a starting point. Avoid defaulting every request to purple gradients and large soft shadows.

## Building the palette

1. Choose `primary` first. Everything else supports it.
2. Add `surface` and `on-surface` with strong contrast (4.5:1 or better).
3. Add one `accent` at most, used sparingly. Add `danger`, and `success` if the product needs it.
4. Check each text/background pair that the system uses.

## Picking type

Pick one family for most systems, two at most (a display face plus a text face). Prefer widely available families (Inter, system UI stack, Georgia, a Google Font) so the output works for the user without licensing trouble. Always include a fallback stack in prose.
