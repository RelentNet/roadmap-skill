# roadmap — a Claude Code skill

Create and maintain a project **build roadmap** as a single self-contained,
theme-aware HTML file in a fixed house design: an SVG timeline with a green
**shipped** track, an amber **NEXT** pointer, hollow **ahead** nodes, violet
**add-on** nodes, and small **revision satellites** branching above shipped
phases — plus a progress bar and cards for build packages, build log, add-ons,
critical path, and open follow-ups.

- **Create** — when no roadmap exists at the target path (default
  `docs/roadmap.html`), it gathers the project's phases (from you or the repo's
  docs / README / git history) and renders a new roadmap.
- **Update** — when one already exists, it reads the JSON model embedded in the
  file, applies your change (mark a phase shipped, add a revision or add-on,
  advance NEXT, add a build-log row, bump the date/%), and re-renders **in place**,
  re-spacing the nodes automatically so the design stays intact.

Output is fully self-contained (inline CSS/JS, no external assets) and renders in
both light and dark mode.

![Example roadmap](docs/example.png)

## Install

The skill is a plain folder — install it by copying it into your Claude Code
skills directory. It has **no dependencies** beyond `node` on your `PATH`.

**One-liner (personal — available in every project):**

```bash
git clone https://github.com/RelentNet/roadmap-skill.git && \
  cp -R roadmap-skill/roadmap ~/.claude/skills/roadmap
```

**Or use the install script** (personal by default, or `--project` for the
current repo's `.claude/skills/`):

```bash
git clone https://github.com/RelentNet/roadmap-skill.git
cd roadmap-skill
./install.sh            # → ~/.claude/skills/roadmap
./install.sh --project  # → ./.claude/skills/roadmap
```

> The install folder **must** be named `roadmap` — for a standalone skill the
> folder name is the invocation name (`/roadmap`).

Requirements: [Node.js](https://nodejs.org) (any modern version; the renderer is
zero-dependency, so there's no `npm install`).

## Use

Ask in natural language in any project — the skill triggers on things like:

- "create a roadmap for this project"
- "update the roadmap — mark P2 shipped and advance NEXT to P3"
- "add a P4.1 revision to the roadmap"
- "add a Web Clipper add-on before launch"
- "refresh docs/roadmap.html and bump the date"

or invoke it explicitly with `/roadmap`.

You can also drive the renderer directly:

```bash
node roadmap/scripts/render_roadmap.js render  <model.json> <output.html>  # model → HTML (embeds the model)
node roadmap/scripts/render_roadmap.js extract <input.html> [model.json]   # HTML  → embedded model
```

## How it works

A roadmap is described entirely by a **JSON model**. The renderer turns that model
into HTML **and embeds the model back into the file** in a
`<script type="application/json" id="roadmap-model">` block. Updates read the model
out, mutate it, and re-render — so updates never fight hand-tuned SVG math, and a
layout function evenly distributes N nodes across each track's fixed x-range.

- Full model schema: [`roadmap/references/data-model.md`](roadmap/references/data-model.md)
- A complete worked example: [`roadmap/assets/example-model.json`](roadmap/assets/example-model.json)
- Skill instructions: [`roadmap/SKILL.md`](roadmap/SKILL.md)
- Skill README (data model + palette override): [`roadmap/README.md`](roadmap/README.md)

## Palette override

The house palette is the default. Recolour by adding a `palette` object to the
model (any subset of `done` / `now` / `addon` / `defer`) — details in
[`roadmap/references/data-model.md`](roadmap/references/data-model.md). The
light/dark neutral tokens are set by the theme and aren't part of the override.

## Repo layout

```
.
├── README.md                    # this file
├── install.sh                   # copy the skill into your skills dir
├── docs/example.html            # rendered example (open in a browser)
└── roadmap/                      # the skill itself (this is what gets installed)
    ├── SKILL.md
    ├── README.md
    ├── scripts/render_roadmap.js
    ├── references/data-model.md
    └── assets/example-model.json
```

## License

MIT — see [`LICENSE`](LICENSE).
