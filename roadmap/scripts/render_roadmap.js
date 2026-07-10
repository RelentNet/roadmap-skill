#!/usr/bin/env node
'use strict';
/*
 * render_roadmap.js — deterministic project-roadmap renderer.
 *
 * A roadmap is described entirely by a JSON *model* (see references/data-model.md).
 * This script renders that model to a self-contained, theme-aware HTML file whose
 * SVG timeline is laid out by math — never by hand-tuned coordinates — so updates
 * only ever touch the model, and the picture re-spaces itself when the phase count
 * changes.
 *
 * The model is embedded back into the output in a
 *   <script type="application/json" id="roadmap-model"> … </script>
 * block, so an update reads the model out of the existing file, mutates it, and
 * re-renders. Nothing downstream parses the SVG.
 *
 * Usage:
 *   node render_roadmap.js render  <model.json|-> [output.html]   # model -> HTML (stdout if no output)
 *   node render_roadmap.js extract <input.html>   [model.json]    # HTML -> embedded model (stdout if no output)
 *
 * Zero dependencies; Node >= 14.
 */

const fs = require('fs');

/* ------------------------------------------------------------------ *
 * Palette                                                            *
 * ------------------------------------------------------------------ */
const DEFAULT_PALETTE = { done: '#2f9e6b', now: '#e08a2b', addon: '#6b6fe0', defer: '#9aa0a6' };

/* ------------------------------------------------------------------ *
 * Geometry — lifted from the canonical reference design.             *
 * The two tracks live at fixed y with a fixed usable x-range; nodes  *
 * are distributed evenly across that range for any count N.          *
 * ------------------------------------------------------------------ */
const GEO = {
  width: 768,
  height: 410,
  done:  { y: 180, r: 13, x0: 64, x1: 730 }, // shipped track (green)
  ahead: { y: 310, r: 13, x0: 70, x1: 700 }, // next / ahead / add-on track
  codeDy: 3.5,   // baseline of the code label relative to node center
  nameDy: 25,    // baseline of the phase-name label relative to node center
  edgeMargin: 90 // a node whose x is within this of an edge gets side-anchored revision labels
};

/* ------------------------------------------------------------------ *
 * Small helpers                                                      *
 * ------------------------------------------------------------------ */

// Escape text destined for SVG <text> / XML content or HTML text nodes.
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Round to at most 2 decimals for compact coordinate output.
function n(x) { return String(Math.round(x * 100) / 100); }

// Evenly distribute `count` node centers across [x0, x1].
// One node sits at the midpoint; two or more span the full range.
function distribute(x0, x1, count) {
  if (count <= 0) return [];
  if (count === 1) return [Math.round((x0 + x1) / 2)];
  const step = (x1 - x0) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(x0 + step * i));
}

// Fields that legitimately carry author-supplied HTML are inserted raw;
// this coalesces a missing value to an empty string.
function raw(s) { return s == null ? '' : String(s); }

// Convert an HTML-prose field to plain text (strip tags, decode the common
// entities) for contexts that cannot contain markup — <title> and SVG <text>.
function htmlToText(s) {
  return String(s == null ? '' : s)
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/* ------------------------------------------------------------------ *
 * Model normalisation                                                *
 * ------------------------------------------------------------------ */
function normalize(model) {
  const m = JSON.parse(JSON.stringify(model || {}));
  m.meta = m.meta || {};
  m.phases = Array.isArray(m.phases) ? m.phases : [];
  m.palette = Object.assign({}, DEFAULT_PALETTE, m.palette || {});
  for (const p of m.phases) {
    p.revisions = Array.isArray(p.revisions) ? p.revisions : [];
    if (!p.status) p.status = 'ahead';
  }
  return m;
}

// A phase belongs to the shipped (done) track or the ahead track.
function isShipped(p) { return p.status === 'shipped'; }

// Short label for the SVG node; fall back to the first word of the full label
// (with any trailing markup / punctuation stripped).
function shortLabel(p) {
  if (p.short) return p.short;
  const plain = String(p.label || p.code || '')
    .replace(/<[^>]*>/g, '')   // strip HTML
    .replace(/[—–-].*$/, '')   // drop anything after a dash
    .trim();
  return plain.split(/\s+/)[0] || p.code || '';
}

/* ------------------------------------------------------------------ *
 * SVG: revision satellites                                           *
 * ------------------------------------------------------------------ *
 * Revisions hang above their parent phase on the done track as small
 * dots on a dashed green branch. One revision sits a little higher as
 * an r=8 dot with a centred label; two or more stack upward as r=7
 * dots. Labels are edge-safe: a parent near the right/left edge gets
 * its labels anchored to the inside so they never clip the viewBox.  */
function revisionParts(px, revisions, P) {
  const parentCy = GEO.done.y;                 // 180
  const parentTop = parentCy - GEO.done.r;     // 167
  const K = revisions.length;
  const connectors = [];
  const circles = [];
  const labels = [];
  if (K === 0) return { connectors, circles, labels };

  const nearRight = px > GEO.width - GEO.edgeMargin;
  const nearLeft = px < GEO.edgeMargin;

  let r, cys, connectorTop;
  if (K === 1) {
    r = 8;
    cys = [parentCy - 38];               // 142
    connectorTop = cys[0] + r;           // 150 — stub up to the dot
  } else {
    r = 7;
    cys = [];
    for (let i = 0; i < K; i++) cys.push(parentCy - 30 - 24 * i); // 150,126,102,…
    connectorTop = cys[K - 1] - (r + 1); // run the branch through all dots
  }

  connectors.push(`<line x1="${px}" y1="${parentTop}" x2="${px}" y2="${connectorTop}"/>`);
  for (const cy of cys) circles.push(`<circle cx="${px}" cy="${cy}" r="${r}"/>`);

  const sideAnchored = K >= 2 || nearRight || nearLeft;
  revisions.forEach((rev, i) => {
    const cy = cys[i];
    const code = esc(rev.code || '');
    if (!sideAnchored) {
      // centred above the dot
      labels.push(`<text x="${px}" y="${cy - (r + 7)}" text-anchor="middle">${code}</text>`);
    } else if (nearRight) {
      labels.push(`<text x="${px - (r + 4)}" y="${cy + 3}" text-anchor="end">${code}</text>`);
    } else {
      labels.push(`<text x="${px + (r + 4)}" y="${cy + 3}" text-anchor="start">${code}</text>`);
    }
  });

  return { connectors, circles, labels };
}

/* ------------------------------------------------------------------ *
 * SVG builder                                                        *
 * ------------------------------------------------------------------ */
function buildSvg(m) {
  const P = m.palette;
  const meta = m.meta;

  const shipped = m.phases.filter(isShipped);
  const ahead = m.phases.filter(p => !isShipped(p));

  const doneXs = distribute(GEO.done.x0, GEO.done.x1, shipped.length);
  const aheadXs = distribute(GEO.ahead.x0, GEO.ahead.x1, ahead.length);

  const out = [];
  const svgTitle = meta.svgTitle != null ? meta.svgTitle : htmlToText(meta.title || 'Roadmap');
  out.push(`<svg viewBox="0 0 ${GEO.width} ${GEO.height}" xmlns="http://www.w3.org/2000/svg" role="img" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">`);
  out.push(`<title>${esc(svgTitle)}</title>`);
  if (meta.desc) out.push(`<desc>${esc(meta.desc)}</desc>`);

  /* header: title, subtitle, progress bar */
  out.push(`<text x="24" y="34" font-size="22" font-weight="700" fill="var(--color-text-primary)">${esc(svgTitle)}</text>`);
  if (meta.svgSubtitle) out.push(`<text x="24" y="57" font-size="13" fill="var(--color-text-secondary)">${esc(meta.svgSubtitle)}</text>`);
  const pct = Math.max(0, Math.min(100, Number(meta.progress) || 0));
  out.push(`<text x="744" y="78" font-size="11" text-anchor="end" fill="var(--color-text-secondary)">~${pct}%</text>`);
  out.push(`<rect x="24" y="84" width="720" height="6" rx="3" fill="var(--color-border-secondary)" opacity="0.5"/>`);
  out.push(`<rect x="24" y="84" width="${n(720 * pct / 100)}" height="6" rx="3" fill="${P.done}"/>`);

  /* tracks */
  if (shipped.length) {
    const first = doneXs[0], last = doneXs[doneXs.length - 1];
    if (shipped.length >= 2) out.push(`<line x1="${first}" y1="${GEO.done.y}" x2="${last}" y2="${GEO.done.y}" stroke="${P.done}" stroke-width="3"/>`);
    if (ahead.length) {
      const aStart = aheadXs[0];
      out.push(`<path d="M${last},${GEO.done.y} C${last},250 ${aStart},250 ${aStart},${GEO.ahead.y}" fill="none" stroke="var(--color-border-secondary)" stroke-width="2.5"/>`);
    }
  }
  if (ahead.length) {
    const first = aheadXs[0], last = aheadXs[aheadXs.length - 1];
    const firstIsNext = ahead[0].status === 'next';
    if (firstIsNext && ahead.length >= 1) {
      out.push(`<line x1="${first}" y1="${GEO.ahead.y}" x2="${first + 12}" y2="${GEO.ahead.y}" stroke="${P.now}" stroke-width="3"/>`);
      if (ahead.length >= 2) out.push(`<line x1="${first + 12}" y1="${GEO.ahead.y}" x2="${last}" y2="${GEO.ahead.y}" stroke="var(--color-border-secondary)" stroke-width="2.5"/>`);
    } else if (ahead.length >= 2) {
      out.push(`<line x1="${first}" y1="${GEO.ahead.y}" x2="${last}" y2="${GEO.ahead.y}" stroke="var(--color-border-secondary)" stroke-width="2.5"/>`);
    }
  }

  /* done nodes */
  if (shipped.length) {
    out.push(`<g fill="${P.done}">`);
    shipped.forEach((p, i) => out.push(`<circle cx="${doneXs[i]}" cy="${GEO.done.y}" r="${GEO.done.r}"/>`));
    out.push(`</g>`);
    out.push(`<g font-size="9.5" font-weight="700" fill="#ffffff" text-anchor="middle">`);
    shipped.forEach((p, i) => out.push(`<text x="${doneXs[i]}" y="${GEO.done.y + GEO.codeDy}">${esc(p.code)}</text>`));
    out.push(`</g>`);
    out.push(`<g font-size="10" fill="var(--color-text-secondary)" text-anchor="middle">`);
    shipped.forEach((p, i) => out.push(`<text x="${doneXs[i]}" y="${GEO.done.y + GEO.nameDy}">${esc(shortLabel(p))}</text>`));
    out.push(`</g>`);

    /* revisions */
    const connectors = [], circles = [], labels = [];
    shipped.forEach((p, i) => {
      const rp = revisionParts(doneXs[i], p.revisions, P);
      connectors.push(...rp.connectors);
      circles.push(...rp.circles);
      labels.push(...rp.labels);
    });
    if (circles.length) {
      out.push(`<g stroke="${P.done}" stroke-width="1.5" stroke-dasharray="2 2">${connectors.join('')}</g>`);
      out.push(`<g fill="${P.done}">${circles.join('')}</g>`);
      out.push(`<g font-size="9.5" font-weight="700" fill="${P.done}">${labels.join('')}</g>`);
    }
  }

  /* ahead nodes: next / ahead / addon */
  if (ahead.length) {
    ahead.forEach((p, i) => {
      const x = aheadXs[i];
      if (p.status === 'next') {
        out.push(`<circle cx="${x}" cy="${GEO.ahead.y}" r="19" fill="none" stroke="${P.now}" stroke-width="2" opacity="0.4"/>`);
        out.push(`<circle cx="${x}" cy="${GEO.ahead.y}" r="${GEO.ahead.r}" fill="${P.now}"/>`);
        out.push(`<text x="${x}" y="${GEO.ahead.y + GEO.codeDy}" font-size="9.5" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(p.code)}</text>`);
        out.push(`<rect x="${x - 18}" y="266" width="36" height="17" rx="8.5" fill="${P.now}"/>`);
        out.push(`<text x="${x}" y="278.5" font-size="9.5" font-weight="700" fill="#ffffff" text-anchor="middle">NEXT</text>`);
      } else if (p.status === 'addon') {
        out.push(`<circle cx="${x}" cy="${GEO.ahead.y}" r="${GEO.ahead.r}" fill="var(--color-background-primary)" stroke="${P.addon}" stroke-width="2.5"/>`);
      } else {
        out.push(`<circle cx="${x}" cy="${GEO.ahead.y}" r="${GEO.ahead.r}" fill="var(--color-background-primary)" stroke="var(--color-border-secondary)" stroke-width="2"/>`);
      }
    });
    /* code labels */
    ahead.forEach((p, i) => {
      if (p.status === 'next') return; // already drawn (white, above)
      const x = aheadXs[i];
      const fill = p.status === 'addon' ? P.addon : 'var(--color-text-secondary)';
      out.push(`<text x="${x}" y="${GEO.ahead.y + GEO.codeDy}" font-size="9" font-weight="700" fill="${fill}" text-anchor="middle">${esc(p.code)}</text>`);
    });
    /* name labels */
    ahead.forEach((p, i) => {
      const x = aheadXs[i];
      let fill = 'var(--color-text-secondary)', weight = '';
      if (p.status === 'next' || p.emphasis) { fill = 'var(--color-text-primary)'; weight = ' font-weight="600"'; }
      else if (p.status === 'addon') { fill = P.addon; weight = ' font-weight="600"'; }
      const name = esc(shortLabel(p)) + (p.partial ? '*' : '');
      out.push(`<text x="${x}" y="${GEO.ahead.y + GEO.nameDy}" font-size="10.5" fill="${fill}"${weight} text-anchor="middle">${name}</text>`);
    });
  }

  /* legend — fixed positions, palette-aware */
  const hasRev = shipped.some(p => p.revisions.length);
  const hasAddon = ahead.some(p => p.status === 'addon');
  const hasPartial = m.phases.some(p => p.partial);
  out.push(`<g font-size="11" fill="var(--color-text-secondary)">`);
  out.push(`<circle cx="110" cy="388" r="6" fill="${P.done}"/><text x="122" y="392">Shipped &amp; live</text>`);
  if (hasRev) out.push(`<circle cx="232" cy="388" r="4" fill="${P.done}"/><text x="241" y="392">Revision</text>`);
  out.push(`<circle cx="330" cy="388" r="6" fill="${P.now}"/><text x="342" y="392">Up next</text>`);
  out.push(`<circle cx="420" cy="388" r="6" fill="var(--color-background-primary)" stroke="var(--color-border-secondary)" stroke-width="2"/><text x="432" y="392">Ahead</text>`);
  if (hasAddon) out.push(`<circle cx="500" cy="388" r="6" fill="var(--color-background-primary)" stroke="${P.addon}" stroke-width="2.5"/><text x="512" y="392">Add-on</text>`);
  if (hasPartial) out.push(`<text x="580" y="392">(* = partial)</text>`);
  out.push(`</g>`);

  out.push(`</svg>`);
  return out.join('\n    ');
}

/* ------------------------------------------------------------------ *
 * HTML sections                                                      *
 * ------------------------------------------------------------------ */
function badgeFor(p) {
  if (p.partial) return { cls: 'b-partial', text: p.statusLabel || 'Partial' };
  switch (p.status) {
    case 'shipped': return { cls: 'b-done', text: p.statusLabel || 'Shipped' };
    case 'next': return { cls: 'b-now', text: p.statusLabel || 'Up next' };
    case 'addon': return { cls: 'b-addon', text: p.statusLabel || 'Add-on' };
    default: return { cls: 'b-todo', text: p.statusLabel || 'Not started' };
  }
}

function statusTable(m) {
  const title = m.buildPackagesTitle || 'Build packages';
  const rows = [];
  for (const p of m.phases) {
    const b = badgeFor(p);
    rows.push(`        <tr><td class="code">${esc(p.code)}</td><td>${raw(p.label)}</td><td><span class="badge ${b.cls}">${raw(b.text)}</span></td></tr>`);
    for (const rev of p.revisions) {
      rows.push(`        <tr><td class="code">↳ ${esc(rev.code)}</td><td>${raw(rev.label)}</td><td><span class="badge b-done">${raw(rev.statusLabel || 'Revision — shipped')}</span></td></tr>`);
    }
  }
  const note = m.tableNote ? `\n    <p style="font-size:13px;color:var(--color-text-secondary);margin:14px 0 0;">${raw(m.tableNote)}</p>` : '';
  return `  <div class="card">
    <h2>${raw(title)}</h2>
    <table>
      <thead><tr><th>#</th><th>Phase</th><th>Status</th></tr></thead>
      <tbody>
${rows.join('\n')}
      </tbody>
    </table>${note}
  </div>`;
}

function buildLog(m) {
  const bl = m.buildLog;
  if (!bl || !Array.isArray(bl.rows) || !bl.rows.length) return '';
  const rows = bl.rows.map(r =>
    `        <tr><td class="code">${esc(r.pr)}</td><td>${esc(r.step)}</td><td>${raw(r.what)}</td></tr>`
  ).join('\n');
  const note = bl.note ? `\n    <p style="font-size:13px;color:var(--color-text-secondary);margin:12px 0 0;">${raw(bl.note)}</p>` : '';
  return `  <div class="card">
    <h2>${raw(bl.title || 'Build log')}</h2>
    <table>
      <thead><tr><th>PR</th><th>Step</th><th>What shipped</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>${note}
  </div>`;
}

function addonsCard(m) {
  const a = m.addons;
  if (!a || !Array.isArray(a.items) || !a.items.length) return '';
  const items = a.items.map(it => `    <p style="margin:0 0 6px;">${raw(it.html != null ? it.html : it)}</p>`).join('\n');
  const note = a.note ? `\n    <p style="margin:0;font-size:13.5px;color:var(--color-text-secondary);">${raw(a.note)}</p>` : '';
  return `  <div class="card">
    <h2>${raw(a.title || 'New add-ons')}</h2>
${items}${note}
  </div>`;
}

function criticalPath(m) {
  const c = m.criticalPath;
  if (!c || !Array.isArray(c.steps) || !c.steps.length) return '';
  const steps = c.steps.map(s => {
    const label = typeof s === 'string' ? s : s.label;
    const cls = (typeof s === 'object' && s.addon) ? ' class="addon"' : '';
    return `<b${cls}>${raw(label)}</b>`;
  }).join(' → ');
  const note = c.note ? `\n    <p style="font-size:13.5px;color:var(--color-text-secondary);margin:6px 0 0;">${raw(c.note)}</p>` : '';
  return `  <div class="card">
    <h2>${raw(c.title || 'Critical path from here')}</h2>
    <p class="path">${steps}</p>${note}
  </div>`;
}

function followUps(m) {
  const f = m.followUps;
  if (!f || !Array.isArray(f.items) || !f.items.length) return '';
  const items = f.items.map(it => `      <li>${raw(it)}</li>`).join('\n');
  return `  <div class="card">
    <h2>${raw(f.title || 'Open follow-ups')}</h2>
    <ul>
${items}
    </ul>
  </div>`;
}

/* ------------------------------------------------------------------ *
 * Page assembly                                                      *
 * ------------------------------------------------------------------ */
function render(model) {
  const m = normalize(model);
  const P = m.palette;
  const meta = m.meta;

  const chips = Array.isArray(meta.chips) && meta.chips.length
    ? `    <div class="chips">\n${meta.chips.map(c => `      <span class="chip">${raw(c)}</span>`).join('\n')}\n    </div>\n`
    : '';

  const sections = [statusTable(m), buildLog(m), addonsCard(m), criticalPath(m), followUps(m)].filter(Boolean);
  const footer = meta.footer ? `  <p class="note">${raw(meta.footer)}</p>\n` : '';

  const modelJson = JSON.stringify(m, null, 2).replace(/<\//g, '<\\/');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(htmlToText(meta.title || 'Build Roadmap'))}</title>
<style>
  :root{
    --color-text-primary:#1b1d21;
    --color-text-secondary:#5a616b;
    --color-background-primary:#ffffff;
    --color-border-secondary:#d6d9de;
    --page-bg:#f6f7f9;
    --card-bg:#ffffff;
    --done:${P.done};
    --now:${P.now};
    --addon:${P.addon};
    --defer:${P.defer};
    --row-alt:#fafbfc;
  }
  @media (prefers-color-scheme: dark){
    :root{
      --color-text-primary:#ececee;
      --color-text-secondary:#a0a5ad;
      --color-background-primary:#23262b;
      --color-border-secondary:#3a3f47;
      --page-bg:#16181c;
      --card-bg:#1e2127;
      --row-alt:#22262c;
    }
  }
  *{box-sizing:border-box;}
  body{
    margin:0;padding:40px 20px;background:var(--page-bg);
    color:var(--color-text-primary);
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
    line-height:1.55;
  }
  .wrap{max-width:880px;margin:0 auto;}
  header.doc{margin-bottom:8px;}
  h1{font-size:28px;margin:0 0 4px;letter-spacing:-0.01em;}
  .sub{color:var(--color-text-secondary);font-size:14px;margin:0 0 12px;}
  .chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 26px;}
  .chip{font-size:12.5px;font-weight:600;padding:3px 11px;border-radius:999px;background:rgba(47,158,107,.15);color:var(--done);}
  .card{
    background:var(--card-bg);border:1px solid var(--color-border-secondary);
    border-radius:14px;padding:22px 24px;margin:0 0 22px;
  }
  .card.viz{padding:14px;}
  h2{font-size:16px;margin:0 0 14px;letter-spacing:.02em;text-transform:uppercase;color:var(--color-text-secondary);font-weight:700;}
  svg{display:block;width:100%;height:auto;}
  table{width:100%;border-collapse:collapse;font-size:14px;}
  th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--color-border-secondary);}
  th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--color-text-secondary);}
  tbody tr:nth-child(odd){background:var(--row-alt);}
  td.code{font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums;}
  .badge{display:inline-block;font-size:12px;font-weight:600;padding:2px 9px;border-radius:999px;white-space:nowrap;}
  .b-done{background:rgba(47,158,107,.15);color:var(--done);}
  .b-now{background:rgba(224,138,43,.18);color:var(--now);}
  .b-addon{background:rgba(107,111,224,.15);color:var(--addon);}
  .b-todo{border:1px solid var(--color-border-secondary);color:var(--color-text-secondary);}
  .b-partial{background:rgba(224,138,43,.10);color:var(--now);border:1px solid rgba(224,138,43,.35);}
  ul{margin:0;padding-left:20px;}
  li{margin:7px 0;}
  .path{font-size:15px;line-height:2;}
  .path b{background:rgba(224,138,43,.14);padding:1px 7px;border-radius:6px;}
  .path b.addon{background:rgba(107,111,224,.16);}
  .note{font-size:13px;color:var(--color-text-secondary);margin-top:20px;text-align:center;}
  code{background:var(--row-alt);padding:1px 5px;border-radius:5px;font-size:.9em;}
</style>
</head>
<body>
<div class="wrap">
  <header class="doc">
    <h1>${raw(meta.title || 'Build Roadmap')}</h1>
${meta.subtitle ? `    <p class="sub">${raw(meta.subtitle)}</p>\n` : ''}${chips}  </header>

  <!-- ============ ROADMAP VISUAL ============ -->
  <div class="card viz">
    ${buildSvg(m)}
  </div>

${sections.join('\n\n')}

${footer}</div>
<script type="application/json" id="roadmap-model">
${modelJson}
</script>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ *
 * Extract embedded model from a rendered file                        *
 * ------------------------------------------------------------------ */
function extract(html) {
  const m = html.match(/<script[^>]*id=["']roadmap-model["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  const json = m[1].replace(/<\\\//g, '</').trim();
  return JSON.parse(json);
}

/* ------------------------------------------------------------------ *
 * CLI                                                                *
 * ------------------------------------------------------------------ */
function readInput(path) {
  if (path === '-' || path == null) return fs.readFileSync(0, 'utf8');
  return fs.readFileSync(path, 'utf8');
}

function main() {
  const [cmd, input, output] = process.argv.slice(2);
  if (cmd === 'render') {
    const model = JSON.parse(readInput(input));
    const html = render(model);
    if (output) { fs.writeFileSync(output, html); process.stderr.write(`Wrote ${output}\n`); }
    else process.stdout.write(html);
    return;
  }
  if (cmd === 'extract') {
    const html = readInput(input);
    const model = extract(html);
    if (model == null) { process.stderr.write('No embedded roadmap-model found.\n'); process.exit(2); }
    const json = JSON.stringify(model, null, 2);
    if (output) { fs.writeFileSync(output, json); process.stderr.write(`Wrote ${output}\n`); }
    else process.stdout.write(json + '\n');
    return;
  }
  process.stderr.write(
    'render_roadmap.js — deterministic roadmap renderer\n\n' +
    'Usage:\n' +
    '  node render_roadmap.js render  <model.json|-> [output.html]\n' +
    '  node render_roadmap.js extract <input.html>   [model.json]\n'
  );
  process.exit(cmd ? 1 : 0);
}

if (require.main === module) main();
module.exports = { render, extract, normalize, distribute, revisionParts, buildSvg };
