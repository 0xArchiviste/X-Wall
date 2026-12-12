// Measures every text/control pair the popup and in-feed note render, in
// both themes, against WCAG 2.2 (4.5:1 text, 3:1 non-text). Exit 1 on failure.
import { readFileSync } from "node:fs";
import { parseOklch, contrast } from "./color.mjs";

function tokens(css, block) {
  const out = {};
  for (const m of block.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
function resolve(map, name, seen = 0) {
  const v = map[name];
  if (!v) throw new Error(`missing ${name}`);
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  return ref ? resolve(map, ref[1], seen + 1) : v;
}

const css = readFileSync(new URL("../popup/tokens.css", import.meta.url), "utf8");
const light = tokens(css, css.split("@media (prefers-color-scheme: dark)")[0]);
const dark = { ...light, ...tokens(css, css.split("@media (prefers-color-scheme: dark)")[1]) };

// [foreground, background, minimum, what]
const PAIRS = [
  ["--color-text-primary", "--color-bg-page", 4.5, "body text on page"],
  ["--color-text-secondary", "--color-bg-page", 4.5, "hints and summary on page"],
  ["--color-text-primary", "--color-bg-surface", 4.5, "rule name on surface"],
  ["--color-text-secondary", "--color-bg-surface", 4.5, "rule kind on surface"],
  ["--color-text-secondary", "--color-bg-control", 4.5, "segmented label (unselected)"],
  ["--color-text-primary", "--color-bg-control-hover", 4.5, "chip text (fewer / more)"],
  ["--color-text-inverse", "--color-bg-inverse", 4.5, "block chip / undo bar"],
  ["--color-text-on-accent", "--color-accent-solid", 4.5, "primary button label"],
  ["--color-text-on-accent", "--color-accent-solid-hover", 4.5, "primary button label (hover)"],
  ["--color-text-primary", "--color-bg-control", 4.5, "quiet button label"],
  ["--color-focus-ring", "--color-bg-page", 3, "focus ring on page"],
  ["--color-focus-ring", "--color-bg-surface", 3, "focus ring on surface"],
  ["--color-accent-solid", "--color-bg-surface", 3, "switch on / slider fill"],
  ["--color-border-input", "--color-bg-surface", 3, "input border"],
  ["--color-switch-off", "--color-bg-page", 3, "switch track off"],
];

// In-feed note, rendered on x.com's own backgrounds.
const feed = readFileSync(new URL("../src/content/feed.css", import.meta.url), "utf8");
const feedLight = tokens(feed, feed.split('html[data-xwall-theme="dark"]')[0]);
const feedDark = tokens(feed, feed.split('html[data-xwall-theme="dark"]')[1]);
const X_BG = { white: [1, 1, 1], dim: [21 / 255, 32 / 255, 43 / 255], black: [0, 0, 0] };

let failed = 0;
function report(theme, what, ratio, min) {
  const ok = ratio >= min;
  if (!ok) failed++;
  console.log(`${ok ? "pass" : "FAIL"}  ${theme.padEnd(5)} ${ratio.toFixed(2).padStart(5)}:1 (min ${min})  ${what}`);
}
for (const [theme, map] of [["light", light], ["dark", dark]]) {
  for (const [fg, bg, min, what] of PAIRS) {
    report(theme, what, contrast(parseOklch(resolve(map, fg)), parseOklch(resolve(map, bg))), min);
  }
}
report("feed", "note text on x.com white", contrast(parseOklch(feedLight["--xw-text"]), X_BG.white), 4.5);
report("feed", "Show label on its button (light)", contrast(parseOklch(feedLight["--xw-btn-text"]), parseOklch(feedLight["--xw-btn-bg"])), 4.5);
report("feed", "focus ring on x.com white", contrast(parseOklch(feedLight["--xw-focus"]), X_BG.white), 3);
for (const bg of ["dim", "black"]) {
  report("feed", `note text on x.com ${bg}`, contrast(parseOklch(feedDark["--xw-text"]), X_BG[bg]), 4.5);
  report("feed", `focus ring on x.com ${bg}`, contrast(parseOklch(feedDark["--xw-focus"]), X_BG[bg]), 3);
}
report("feed", "Show label on its button (dark)", contrast(parseOklch(feedDark["--xw-btn-text"]), parseOklch(feedDark["--xw-btn-bg"])), 4.5);

console.log(failed ? `\n${failed} pair(s) below minimum` : "\nall pairs pass");
process.exit(failed ? 1 : 0);
