---
name: roadmap
description: >-
  Create or update a styled, self-contained project-roadmap HTML file in the
  house "build roadmap" design — a themed SVG timeline (shipped / next / ahead /
  add-on tracks with revision satellites), a progress bar, and status / build-log
  / critical-path / follow-ups cards. Use this whenever the user wants to make,
  generate, build, refresh, or edit a roadmap, roadmap.html, project timeline,
  phase plan, or build-phases visual — e.g. "create a roadmap", "update the
  roadmap", "add a phase to the roadmap", "mark P2 shipped on the roadmap",
  "advance NEXT to P3", "add a revision / add-on", "bump the roadmap date",
  or "refresh docs/roadmap.html". Trigger even if the user doesn't say the word
  "roadmap" but clearly wants this shipped/next/ahead phase-timeline artifact.
  Both first-time creation and in-place updates of an existing roadmap go through
  this skill so the design and node spacing stay correct.
---

# Roadmap

Generate and maintain a project roadmap as a single self-contained HTML file in a
fixed house design: a theme-aware (light + dark) SVG timeline with a green
"shipped" track, an amber **NEXT** pointer, hollow "ahead" nodes, violet "add-on"
nodes, and small **revision satellites** that branch above a shipped phase — plus
a progress bar and a set of cards (build packages, build log, add-ons, critical
path, open follow-ups).

## The core idea: model in, HTML out

Everything is driven by a small **JSON model** (see `references/data-model.md`).
`scripts/render_roadmap.js` renders that model to HTML **and embeds the model back
into the file**. You never hand-write or hand-edit SVG coordinates — the script
lays out and evenly re-spaces the nodes for any phase count. This is what makes
updates robust: an update just reads the embedded model, mutates it, and
re-renders.

```
node scripts/render_roadmap.js render  <model.json> <output.html>   # model → HTML
node scripts/render_roadmap.js extract <input.html> [model.json]    # HTML  → embedded model
```

Find this skill's directory (the folder containing this SKILL.md) and use
`<skill_dir>/scripts/render_roadmap.js`. Requires `node` (any modern version, no
dependencies).

## First: decide create vs. update

Work out the **target path** (default `docs/roadmap.html`; honour any path the
user gives). Then check whether a file exists there.

- **File does NOT exist → CREATE** (build a new model from the project).
- **File EXISTS → UPDATE** (read its embedded model, mutate, re-render).

## CREATE flow

1. **Gather the phases.** Ask the user for the phase list, or infer it from the
   repo: look at `README`, `docs/` (especially anything like `*build-phases*`,
   `roadmap`, `plan/`), `CHANGELOG`, milestones, and recent git history. You need,
   per phase: a short `code` (P1, P2, P5a, CO, GF…), a `label`, and a `status`
   (`shipped` / `next` / `ahead` / `addon`). Capture any in-place `revisions` of
   shipped phases, recent PRs for the build log, add-on details, the critical
   path, and open follow-ups. If you can't determine something, ask rather than
   invent — a roadmap is a factual status artifact.
2. **Write the model** to a temp JSON file (e.g. the scratchpad). Use
   `assets/example-model.json` as a worked example of every field. Respect the
   two field kinds in `references/data-model.md`: SVG-text fields are plain text
   (literal `&`, no tags); HTML-prose fields take markup and `&amp;`.
   - Put the phase being built next as `status: "next"` and list it first among
     the non-shipped phases so it sits under the NEXT badge.
   - Set `meta.snapshot` to today's date and `meta.progress` to a sensible % (a
     reasonable default is shipped ÷ total, but use judgement).
3. **Render:** `node <skill_dir>/scripts/render_roadmap.js render <model.json> <target>`
   (create the target's directory first if needed).
4. **Verify** it opens and looks right (see *Verifying* below), then tell the user
   the path and give a one-line summary of what's on the timeline.

## UPDATE flow

1. **Extract the embedded model:**
   `node <skill_dir>/scripts/render_roadmap.js extract <target> <model.json>`.
   - If extraction fails (a hand-authored roadmap with no embedded model),
     reconstruct the model from the file's visible content and/or by asking the
     user, then proceed — the re-render will embed it going forward. Say so.
2. **Apply the requested change by editing the JSON**, e.g.:
   - *Mark a phase shipped* → set its `status` to `"shipped"` (it moves to the
     green track automatically) and give it a `Shipped` badge; usually add a
     build-log row.
   - *Advance NEXT* → change the old `next` phase to `shipped`, and set the new
     current phase's `status` to `"next"` (keep it first among non-shipped).
   - *Add a revision* → push `{ "code": "P4.1", "label": "…" }` onto the parent
     phase's `revisions` (parent should be `shipped`); add a matching build-log row.
   - *Add an add-on / new phase* → add a phase object with the right `status` and
     position in the array.
   - *Add a build-log row* → append to `buildLog.rows`.
   - *Bump date / progress* → update `meta.snapshot` and `meta.progress`, and
     refresh `meta.subtitle` / `meta.svgSubtitle` if they state counts.
3. **Re-render to the same path:**
   `node <skill_dir>/scripts/render_roadmap.js render <model.json> <target>`.
   The nodes re-space themselves; the design is preserved.
4. **Verify** and report what changed.

Keep the model file around only as a temp artifact — the source of truth is the
embedded model inside the HTML, so always `extract` fresh at the start of an
update rather than trusting a stale temp copy.

## Verifying

The output is self-contained HTML. To confirm the design survived, render a
screenshot (headless Chrome works well) in both themes; dark mode is driven by
`prefers-color-scheme`, so to force it for a check you can temporarily swap
`@media (prefers-color-scheme: dark){` for `@media all{` in a *copy*. Sanity-check
that node counts, the NEXT pointer, revision satellites, and the progress bar
match the model. Don't ship a roadmap you haven't at least opened.

## Palette override

The house palette is the default. To recolour, add a `palette` object to the
model (`done` / `now` / `addon` / `defer`) — see `references/data-model.md`. The
light/dark neutral tokens are fixed by the theme.

## Reference material

- `references/data-model.md` — the full model schema and the two field kinds.
  **Read this before writing or mutating a model.**
- `assets/example-model.json` — a complete example model that exercises every
  feature (single + stacked revisions, next / ahead / add-on / partial nodes,
  all cards); copy its structure.
