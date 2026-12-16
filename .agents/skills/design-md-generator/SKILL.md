---
name: design-md-generator
description: Generate a DESIGN.md file (a plain-markdown design system document that AI agents read before building UI or video) from a short brief, a screenshot, a website URL, or a project repository. Covers two profiles, web/app UI and video or motion graphics (Remotion, YouTube, Reels/TikTok, animated explainers). Use this skill whenever the user mentions DESIGN.md, design.md, "desain.md", a design system or style guide for AI agents, extracting a website's or project's style and design tokens, or wants colors, typography, themes, illustration style, and motion settings kept consistent across generated UI, landing pages, slides, or videos. Trigger even if the user only says "bikin design system dari website ini" or "buatkan style guide untuk channel gue", without naming the file.
---

# DESIGN.md Generator

A DESIGN.md is a markdown file that tells an AI agent how a product or video series should look and feel: exact values (tokens) plus the judgment behind them. Agents read it before generating, so output stays consistent across sessions and tools. It sits next to `AGENTS.md` (how to build) and `CLAUDE.md` (project conventions); DESIGN.md covers how it should look and move.

Your job is to produce one good, compact DESIGN.md from whatever the user gives you.

## Workflow

1. **Choose the profile.**
   - **UI profile**: websites, apps, dashboards, landing pages. Use `assets/template.md`.
   - **Video profile**: anything rendered as video (Remotion, YouTube, Reels, animated explainers). Read `references/profile-video.md` and use `assets/template-video.md`. A UI template does not describe a video's look, so do not use it for video work.
   If the output type is unclear, ask one short question.
2. **Identify the input** and read the matching reference:
   - **Brief** (the user describes a vibe): `references/from-brief.md`
   - **Screenshot or image**: `references/from-visual.md`
   - **URL or code repository**: `references/from-url.md`
3. **Read the project's existing documents first, if any** (README, PRD, director or style skills, schema files). They hold rules you must respect, and they show what DESIGN.md should leave out.
4. **Gather evidence.** Collect real values wherever possible.
5. **Write the file** from the template and `references/spec.md`.
6. **Check it** against the checklist below.
7. **Deliver** `DESIGN.md` directly to the active workspace root (`/mnt/nvme/saur-abah/DESIGN.md` or `<workspace>/DESIGN.md`) using `write_file`. Add a short summary of the design direction, list what you estimated, and list any conflicts or gaps you found in the project's documents.

## Principles

**Tokens are the facts, prose is the judgment.** Tokens say what (`primary: "#1A7F5A"`). Prose says how it is used. Write both, because prose without tokens is vague, and tokens without prose get scattered at random.

**Be honest about certainty.** Never invent a value and present it as extracted. Mark each as exact (from code or CSS) or estimated (from an image or a brief). A wrong value stated confidently gets copied everywhere.

**Keep it short and decisive.** The file loads into the agent's context on every task, so length costs attention. Aim for roughly 80 to 200 lines. Cover the choices that change how output looks.

**Stay in your lane.** DESIGN.md describes identity: look and motion. Process, pacing, pipeline, hardware, and voice rules belong in the project's own documents. Reference those by file name in one line each and do not copy them. If your draft would contradict an existing rule, follow the existing rule and tell the user.

**Write rules that block the usual AI defaults.** Agents drift toward oversized headings, dramatic spacing, purple gradients, and shadows on everything. In video they drift toward static frames and slideshow pacing. Add specific, testable rules that counter the habits relevant to this system.

**Name colors by role, not only by look.** `primary`, `surface`, `on-surface`, `accent`, `danger` tell the agent when to use each.

## Quality checklist

- Frontmatter is valid YAML and every `{reference}` resolves to an existing token.
- A `primary` color is defined, and other palettes have stated roles.
- Text/background pairs in use have adequate contrast (4.5:1 for body text; 7:1 for video text over busy art). Flag any failing pair.
- Typography levels have roles, not only sizes.
- UI profile: spacing scale and how it is applied. Video profile: canvas, fps, safe area, themes, and motion in frames.
- Do's and Don'ts are concrete and checkable.
- Estimated values are marked, and any mismatch between project documents is reported.
- Nothing is padded or copied from other documents.

## Output notes

- File name is `DESIGN.md` unless the user asks otherwise.
- The DESIGN.md is written in English because agents and tools read it most reliably, but on-screen text examples can use the project's own language. Reply to the user in their language.
- For a third-party website or repo, note that the file records publicly observable patterns for reference and is not an official brand asset. For the user's own project this note is unnecessary.
- Offer to apply the DESIGN.md next (a landing page, a deck, or Remotion scenes), reading it first.
