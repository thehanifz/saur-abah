# Generating from a screenshot or image

The user shares a screenshot, mockup, or photo of a design. You can see it, so analyze it directly. There is no CSS to read, which means every value you give is an estimate. Say so.

## What to read from the image

1. **Colors**: identify the dominant surface, the text color, the one color used for the main action, and any accent. Estimate hex values by eye. If the image file is in the container and exact values matter, sample pixels (for example with Pillow: open the image, `getpixel` at points inside a button, background, and text) and report those instead. Mark sampled values as sampled and eyeballed values as approximate.
2. **Typography**: classify the family (geometric sans, humanist sans, serif, monospace) and name the closest common font, noting it is a guess. Estimate the relative scale: headline vs body vs label, and the weights. Do not claim an exact pixel size unless the screenshot's scale is known.
3. **Spacing and layout**: judge the rhythm (tight or airy), the apparent base unit (4px or 8px grids are common), column count, and content width.
4. **Shape and depth**: corner radius (sharp, slightly rounded, pill), whether cards use borders, shadows, or tint, and how many layers of depth there are.
5. **Components**: buttons, inputs, cards, and navigation, in terms of fill, border, radius, and how they differ between primary and secondary.
6. **Overall feel**: a plain-language summary that becomes the Overview section.

## Handling gaps

A single screenshot shows only some states and screens. Do not invent hover states, dark mode, or components that are not visible. Either omit them (list under `omitted`) or write a clearly labeled sensible default. Tell the user what the image did not cover.

## Cautions

- Compression and color profiles shift colors slightly. Round to clean values and do not claim precision you lack.
- If the image shows a recognizable brand, treat the result as an observation of public patterns, not official brand assets.
