# Generating from a website URL

Use `web_fetch` on the URL the user gave. Do not guess or construct other URLs: the fetch tool only opens URLs that the user provided or that appeared in earlier fetch or search results.

## What to look for in the fetched page

Real values beat guesses, so hunt for them first:

1. **CSS custom properties**: look for `:root { --color-primary: ... }` style blocks, either inline in `<style>` tags or in a linked stylesheet. These are the best source because they are the design tokens the site's own authors defined.
2. **Linked stylesheets**: if the page lists `<link rel="stylesheet" href="...">` URLs, those URLs now appear in the fetched result, so you can `web_fetch` the main one. Large bundled files may be truncated; search within what you get for `--` variables, `font-family`, `border-radius`, and repeated hex values.
3. **Font declarations**: `font-family` stacks, `@font-face`, and Google Fonts links reveal the typefaces. Record the first family and the fallbacks.
4. **Meta tags**: `<meta name="theme-color">` often gives the brand's primary or surface color.
5. **Repeated values**: a hex color or radius that appears many times is a system value. One that appears once is likely incidental.
6. **Rendered structure**: headings, buttons, and card markup show hierarchy and which components exist.

## If the fetch returns little

Many modern sites render with JavaScript, so the fetched text may have little CSS or content. When that happens:
- Say plainly what you could and could not retrieve.
- Use what you found (meta theme color, fonts, any visible variables) and mark everything else as inferred.
- Offer a better route: ask the user for a screenshot of the page, and switch to `references/from-visual.md`. That usually gives a more faithful result than guessing from sparse HTML.
- If the user has a design tool or the site's brand page, ask for the official palette and fonts.

## Turning findings into tokens

- Map the site's variable names onto the standard role names (`primary`, `surface`, `on-surface`, `accent`, `danger`). Mention the original names in prose if they help.
- Collapse near-duplicates (`#1a7f5a` and `#1b7f5b`) into one token.
- Reduce to a usable typography scale: pick the headline, body, and label levels that the site actually uses.
- Derive the spacing scale from repeated padding and gap values.
- Describe the depth model by what you see: borders, shadows, or flat tints.

## Cautions

- Add a note that the file captures publicly observable design patterns for reference and development, and is not an official brand asset. Do not present it as endorsed by the brand.
- Do not copy copyrighted text, images, or proprietary font files. Naming a font is fine. Bundling one is not.
- Keep any quoted CSS to the values themselves. Summarize everything else in your own words.

## When the URL is a code repository (GitHub and similar)

A repository page is a file listing, not a rendered design, so look for the project's own style sources instead of CSS on a page.

1. Fetch the repository page. File and folder links in the result are now fetchable. Prefer blob pages of the specific files you need.
2. Read, in this order: theme or constants files, font loading code, schema or manifest definitions (enums for theme, layout, transition), then README, PRD, and any skill or style documents.
3. Do not try to read the whole repo. Pick the few files that define look and motion, and say which ones you read.
4. If the fetch is rate limited or a file is not reachable, say so, and ask the user to paste the file contents or attach a screenshot.
5. For video projects, follow `references/profile-video.md`.
6. Existing documents in the repo may already contain style rules. Reference them and do not duplicate them in the DESIGN.md.
