# Roadmap data model

The roadmap is fully described by one JSON object. `scripts/render_roadmap.js`
turns it into a self-contained HTML file and embeds the same object back into
that file (in a `<script type="application/json" id="roadmap-model">` block).
Updates read the model out, mutate it, and re-render — nothing ever parses the SVG.

## Top-level shape

```jsonc
{
  "meta":   { … },          // titles, snapshot, progress, subtitle, chips, footer
  "phases": [ … ],          // ordered; the ONLY thing that drives the timeline
  "tableNote":     "…",     // optional HTML note under the Build-packages table
  "buildPackagesTitle": "…",// optional; defaults to "Build packages"
  "buildLog":      { … },   // optional card
  "addons":        { … },   // optional card
  "criticalPath":  { … },   // optional card
  "followUps":     { … },   // optional card
  "palette":       { … }    // optional colour override
}
```

Every card except the timeline + Build-packages table is optional: omit the key
and the card disappears.

## Two kinds of string field — this matters

- **SVG-text fields** render inside `<svg><text>`, which cannot contain markup.
  They are **escaped**: write plain text, a literal `&`, and **no HTML tags**.
  These are: `meta.svgTitle`, `meta.svgSubtitle`, `meta.desc`, every phase/revision
  `code`, and every phase `short`.
- **HTML-prose fields** render into the HTML body and may contain markup
  (`<em>`, `<strong>`, `<code>`, `<span style>`, …). Write standard HTML and use
  `&amp;` for a literal ampersand. Everything not in the list above is HTML-prose:
  `meta.title`, `meta.subtitle`, `meta.chips`, `meta.footer`, phase `label` /
  `statusLabel`, revision `label` / `statusLabel`, all card titles/notes,
  `criticalPath` step labels, `followUps` items, `buildLog` `what`/`note`, `addons`.

## `meta`

| key          | kind  | notes |
|--------------|-------|-------|
| `title`      | HTML  | `<h1>` and (stripped) the `<title>` tag |
| `svgTitle`   | SVG   | big title inside the visual; defaults to plain-text `title` |
| `svgSubtitle`| SVG   | small grey line under the SVG title |
| `desc`       | SVG   | accessible `<desc>` alt-text for the whole picture |
| `snapshot`   | text  | snapshot date, e.g. `"2026-07-08"` (surface it in `subtitle` yourself) |
| `progress`   | number| 0–100; drives the progress bar and the `~NN%` label |
| `subtitle`   | HTML  | the `<p class="sub">` line under the h1 |
| `chips`      | HTML[]| pill chips under the subtitle |
| `footer`     | HTML  | centred `.note` at the very bottom |

## `phases` — the heart of the model

An **ordered** array. Order is preserved within each track, so list phases in the
sequence you want them drawn. Each phase:

```jsonc
{
  "code":  "P4",                 // SVG+table token, e.g. "P1", "P5a", "CO", "GF"
  "label": "Calendar Integration <em>(auto meeting pipeline)</em>", // HTML, table
  "short": "Calendar",           // SVG node caption; defaults to 1st word of label
  "status": "shipped",           // shipped | next | ahead | addon
  "statusLabel": "Shipped & live", // HTML; overrides the default badge text
  "partial": false,              // optional; ahead phase only partly done
  "emphasis": false,             // optional; draw the ahead caption in primary colour
  "revisions": [ … ]             // optional; in-place revisions, drawn as satellites
}
```

### `status` → where it lands and how it looks

| status    | track | node                                   | default badge   |
|-----------|-------|----------------------------------------|-----------------|
| `shipped` | done (green, top)  | filled green disc          | `Shipped`       |
| `next`    | ahead (bottom)     | orange disc + ring + NEXT badge | `Up next`  |
| `ahead`   | ahead              | hollow, grey ring          | `Not started`   |
| `addon`   | ahead              | hollow, violet ring        | `Add-on`        |

- Put the phase you're actively building next as `status: "next"` — it should be
  the first non-shipped phase in the list so it renders at the left of the ahead
  track under the NEXT badge. There should be at most one `next`.
- `partial: true` (on an `ahead` phase) renders the badge as the amber "Partial"
  pill and appends a `*` to the SVG caption, and adds `(* = partial)` to the legend.
- `emphasis: true` draws an ahead phase's caption in the primary text colour
  (used in the reference for the freshly-briefed "Contacts" phase).

### `revisions` — in-place changes to an already-shipped phase

Revisions are small dots that branch **above** their parent phase on the done
track, and `↳`-prefixed rows in the Build-packages table. Only shipped phases
should carry them.

```jsonc
"revisions": [
  { "code": "P4.1", "label": "Meetings-first orgs · multi-domain clients · reconcile" }
  // statusLabel optional; defaults to "Revision — shipped"
]
```

Layout is automatic: one revision sits as a slightly larger dot with a centred
label; two or more stack upward with edge-safe labels (anchored inward when the
parent is near the right/left edge, exactly like `P6B.1`/`P6B.2` in the reference).

## `buildLog`

```jsonc
{
  "title": "Build log — steps & revisions (this week, 2026-07-05 → 08)",
  "rows": [ { "pr": "#7", "step": "P4", "what": "…HTML…" } ],
  "note": "…HTML…"
}
```

## `addons`

```jsonc
{
  "title": "New add-ons (before P10)",
  "items": [ { "html": "<strong style=\"color:var(--addon)\">WC · Web Clipper</strong> — …" } ],
  "note": "…HTML…"
}
```

## `criticalPath`

```jsonc
{
  "title": "Critical path from here",
  "steps": [ { "label": "P7 Sharing" }, { "label": "Web Clipper", "addon": true } ],
  "note": "…HTML…"
}
```

`addon: true` tints that step violet. A step may also be a bare string.

## `followUps`

```jsonc
{ "title": "Open follow-ups (non-blocking)", "items": [ "…HTML…", "…HTML…" ] }
```

## `palette` (optional override)

Defaults reproduce the house design. Override any subset:

```jsonc
"palette": {
  "done":  "#2f9e6b",   // shipped / progress / revision green
  "now":   "#e08a2b",   // NEXT / up-next amber
  "addon": "#6b6fe0",   // add-on violet
  "defer": "#9aa0a6"    // reserved / deferred grey
}
```

The light/dark neutral tokens (backgrounds, text, borders) are fixed by the
theme and are not part of the palette override.

## Geometry (informational)

`viewBox 0 0 768 410`. Done track at y=180 across x∈[64,730]; ahead track at
y=310 across x∈[70,700]; nodes are distributed evenly across those ranges for any
count, so adding or removing a phase re-spaces everything automatically. You never
edit coordinates — only the model.
