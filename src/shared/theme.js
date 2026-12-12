// X-Wall theme: semantic tokens built from X's own palette.
//
// Primitives are X's three display modes (Light, Dim, Lights out) and its six
// accent colours. build(mode, accent) maps them onto the role tokens the
// popup uses. Every pair is held to WCAG by colour.ensureContrast, which only
// moves lightness: where X's own value falls short (its Lights out secondary
// grey, or blue focus rings on white), X-Wall darkens or lightens it just
// enough. scripts/check-contrast.mjs audits all 18 mode × accent builds.
(function (root, factory) {
  const color = typeof module === "object" && module.exports ? require("./color.js") : root.XWall.color;
  const mod = factory(color);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else (root.XWall = root.XWall || {}).theme = mod;
})(typeof globalThis !== "undefined" ? globalThis : this, function (color) {
  "use strict";

  // X's display modes, as x.com renders them.
  const MODES = {
    light: {
      page: "#ffffff", surface: "#f7f9f9", control: "#eff3f4", controlHover: "#e1e8ed", controlActive: "#d6dee3",
      separator: "#eff3f4", input: "#cfd9de", text: "#0f1419", secondary: "#536471", inverseBg: "#0f1419", inverseText: "#ffffff",
    },
    dim: {
      page: "#15202b", surface: "#1e2732", control: "#273340", controlHover: "#2f3d4b", controlActive: "#374655",
      separator: "#38444d", input: "#38444d", text: "#f7f9f9", secondary: "#8b98a5", inverseBg: "#eff3f4", inverseText: "#0f1419",
    },
    dark: {
      page: "#000000", surface: "#16181c", control: "#202327", controlHover: "#2a2d32", controlActive: "#33363b",
      separator: "#2f3336", input: "#333639", text: "#e7e9ea", secondary: "#71767b", inverseBg: "#eff3f4", inverseText: "#0f1419",
    },
  };

  // X's accent choices (Settings → Display → Color).
  const ACCENTS = {
    blue: "#1d9bf0",
    yellow: "#ffd400",
    pink: "#f91880",
    purple: "#7856ff",
    orange: "#ff7a00",
    green: "#00ba7c",
  };

  /** Nearest X mode for a page background colour. */
  function modeFromBackground(bg) {
    const rgb = color.parse(bg);
    if (!rgb) return null;
    let best = null, dist = Infinity;
    for (const [name, m] of Object.entries(MODES)) {
      const ref = color.parse(m.page);
      const d = ref.reduce((s, v, i) => s + (v - rgb[i]) ** 2, 0);
      if (d < dist) { dist = d; best = name; }
    }
    return best;
  }

  /** Snap a sampled colour to X's nearest accent when it is close to one. */
  function snapAccent(sample) {
    const rgb = color.parse(sample);
    if (!rgb) return null;
    const [, c] = color.rgbToOklch(rgb);
    if (c < 0.05) return null; // grey: not an accent
    let best = null, dist = Infinity;
    for (const hex of Object.values(ACCENTS)) {
      const ref = color.parse(hex);
      const d = ref.reduce((s, v, i) => s + (v - rgb[i]) ** 2, 0);
      if (d < dist) { dist = d; best = hex; }
    }
    return dist < 0.06 ? best : color.toHex(rgb);
  }

  /** Semantic tokens for a mode + accent. Values are hex strings. */
  function build(mode, accent) {
    const m = MODES[mode] || MODES.light;
    const a = color.parse(accent) ? accent : ACCENTS.blue;
    const grounds = [m.page, m.surface];
    const isLight = mode === "light" || !MODES[mode];

    const accentSolid = color.ensureContrast(a, [...grounds, m.control], 3);
    return {
      "--color-bg-page": m.page,
      "--color-bg-surface": m.surface,
      "--color-bg-control": m.control,
      "--color-bg-control-hover": m.controlHover,
      "--color-bg-control-active": m.controlActive,
      "--color-border-separator": m.separator,
      "--color-border-input": color.ensureContrast(m.input, grounds, 3),
      "--color-text-primary": color.ensureContrast(m.text, [...grounds, m.controlHover], 4.5),
      "--color-text-secondary": color.ensureContrast(m.secondary, [...grounds, m.control], 4.5),
      "--color-bg-inverse": m.inverseBg,
      "--color-text-inverse": m.inverseText,
      // X's own pattern: the main call to action is ink-on-paper, not accent.
      "--color-action-bg": m.inverseBg,
      "--color-action-bg-hover": isLight ? "#272c30" : "#d7dbdc",
      "--color-action-text": m.inverseText,
      "--color-accent-solid": accentSolid,
      "--color-accent-text": color.ensureContrast(a, grounds, 4.5),
      "--color-focus-ring": accentSolid,
      "--color-switch-off": color.ensureContrast(m.secondary, grounds, 3),
      "--color-switch-knob": "#ffffff",
      "--shadow-border": isLight
        ? "0px 0px 0px 1px rgb(0 0 0 / 0.06), 0px 1px 2px -1px rgb(0 0 0 / 0.06), 0px 2px 4px 0px rgb(0 0 0 / 0.04)"
        : "0 0 0 1px rgb(255 255 255 / 0.08)",
      "--shadow-border-hover": isLight
        ? "0px 0px 0px 1px rgb(0 0 0 / 0.08), 0px 1px 2px -1px rgb(0 0 0 / 0.08), 0px 2px 4px 0px rgb(0 0 0 / 0.06)"
        : "0 0 0 1px rgb(255 255 255 / 0.13)",
    };
  }

  /** The pairs the UI renders: [foreground token, background token, minimum, what]. */
  const PAIRS = [
    ["--color-text-primary", "--color-bg-page", 4.5, "body text on page"],
    ["--color-text-primary", "--color-bg-surface", 4.5, "rule name on surface"],
    ["--color-text-secondary", "--color-bg-page", 4.5, "hints on page"],
    ["--color-text-secondary", "--color-bg-surface", 4.5, "captions on surface"],
    ["--color-text-secondary", "--color-bg-control", 4.5, "unselected segment"],
    ["--color-text-primary", "--color-bg-control-hover", 4.5, "chip text"],
    ["--color-text-primary", "--color-bg-control", 4.5, "quiet button label"],
    ["--color-text-inverse", "--color-bg-inverse", 4.5, "block chip / undo bar"],
    ["--color-action-text", "--color-action-bg", 4.5, "primary button label"],
    ["--color-action-text", "--color-action-bg-hover", 4.5, "primary button label (hover)"],
    ["--color-accent-solid", "--color-bg-page", 3, "switch on / slider on page"],
    ["--color-accent-solid", "--color-bg-surface", 3, "checkbox / slider on surface"],
    ["--color-focus-ring", "--color-bg-control", 3, "focus ring on controls"],
    ["--color-border-input", "--color-bg-surface", 3, "input border"],
    ["--color-switch-off", "--color-bg-page", 3, "switch track off"],
  ];

  return { MODES, ACCENTS, PAIRS, build, modeFromBackground, snapAccent };
});
