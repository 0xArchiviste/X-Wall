// Audits every theme X-Wall can render: the popup in each X mode × accent,
// and the in-feed note on each X background. WCAG 2.2: 4.5:1 text, 3:1
// non-text. Exit 1 on any failure.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const color = require("../src/shared/color.js");
const theme = require("../src/shared/theme.js");

let failed = 0, checked = 0;
const fails = [];
function check(label, fg, bg, min) {
  checked++;
  const r = color.contrast(fg, bg);
  if (r < min) { failed++; fails.push(`FAIL ${r.toFixed(2)}:1 (min ${min})  ${label}  ${fg} on ${bg}`); }
  return r;
}

// Popup: 3 modes × 6 accents.
for (const mode of Object.keys(theme.MODES)) {
  for (const [name, accent] of Object.entries(theme.ACCENTS)) {
    const t = theme.build(mode, accent);
    for (const [fg, bg, min, what] of theme.PAIRS) check(`${mode}/${name}: ${what}`, t[fg], t[bg], min);
  }
}

// In-feed note: tokens declared per data-xwall-theme block in feed.css.
const feed = readFileSync(new URL("../src/content/feed.css", import.meta.url), "utf8");
const blocks = {};
for (const m of feed.matchAll(/data-xwall-theme="(\w+)"\][^{]*\{([^}]*)\}/g)) {
  blocks[m[1]] = Object.fromEntries([...m[2].matchAll(/(--xw-[\w-]+):\s*([^;]+);/g)].map(x => [x[1], x[2].trim()]));
}
for (const mode of ["light", "dim", "dark"]) {
  const b = blocks[mode];
  if (!b) { failed++; fails.push(`FAIL feed.css has no ${mode} block`); continue; }
  const page = theme.MODES[mode].page;
  check(`feed/${mode}: note text`, b["--xw-text"], page, 4.5);
  check(`feed/${mode}: Show label`, b["--xw-btn-text"], b["--xw-btn-bg"], 4.5);
  check(`feed/${mode}: Show label (hover)`, b["--xw-btn-text"], b["--xw-btn-bg-hover"], 4.5);
}

console.log(fails.join("\n"));
console.log(`${checked - failed}/${checked} pairs pass across ${Object.keys(theme.MODES).length} X modes × ${Object.keys(theme.ACCENTS).length} accents + in-feed note`);
process.exit(failed ? 1 : 0);
