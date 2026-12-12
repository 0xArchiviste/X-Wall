// X-Wall colour maths: parse, convert sRGB ⇄ oklch, measure WCAG contrast
// and fix a failing pair by moving lightness only (hue and chroma held), as
// the midas-touch better-colors skill prescribes.
(function (root, factory) {
  const mod = factory();
  if (typeof module === "object" && module.exports) module.exports = mod;
  else (root.XWall = root.XWall || {}).color = mod;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /** "#1d9bf0" | "rgb(29, 155, 240)" | "rgba(…)" → [r, g, b] in 0..1, or null. */
  function parse(input) {
    const s = String(input || "").trim();
    let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (m) {
      const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join("") : m[1];
      return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
    }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(s);
    if (m) {
      if (m[4] !== undefined && parseFloat(m[4]) === 0) return null; // transparent
      return [m[1], m[2], m[3]].map(v => Math.min(255, +v) / 255);
    }
    return null;
  }

  function toHex(rgb) {
    return "#" + rgb.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");
  }

  const toLinear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const toGamma = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

  function rgbToOklch([r, g, b]) {
    const [lr, lg, lb] = [r, g, b].map(toLinear);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [L, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
  }

  function oklchToRgb([L, C, H]) {
    const h = (H * Math.PI) / 180;
    const a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map(v => toGamma(Math.min(1, Math.max(0, v))));
  }

  function luminance(rgb) {
    const [r, g, b] = rgb.map(toLinear);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a, b) {
    const x = luminance(typeof a === "string" ? parse(a) : a);
    const y = luminance(typeof b === "string" ? parse(b) : b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  /**
   * Return `fg` (hex), with oklch lightness moved just far enough to reach
   * `min` contrast against every colour in `bgs`. Moves away from the
   * backgrounds: darker on light grounds, lighter on dark ones.
   */
  function ensureContrast(fg, bgs, min) {
    const list = [].concat(bgs).map(c => (typeof c === "string" ? parse(c) : c));
    let rgb = typeof fg === "string" ? parse(fg) : fg;
    const ok = c => list.every(bg => contrast(c, bg) >= min);
    if (ok(rgb)) return toHex(rgb);
    const lighten = list.reduce((s, bg) => s + luminance(bg), 0) / list.length < 0.18;
    const [L, C, H] = rgbToOklch(rgb);
    for (let i = 1; i <= 100; i++) {
      const nextL = lighten ? Math.min(1, L + i * 0.01) : Math.max(0, L - i * 0.01);
      // Ease chroma off near the ends, where sRGB can't carry it.
      const c = oklchToRgb([nextL, C * Math.min(1, 1.2 - Math.abs(nextL - 0.5)), H]);
      if (ok(c)) return toHex(c);
    }
    return lighten ? "#ffffff" : "#000000";
  }

  return { parse, toHex, rgbToOklch, oklchToRgb, luminance, contrast, ensureContrast };
});
