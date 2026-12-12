const test = require("node:test");
const assert = require("node:assert/strict");
const color = require("../src/shared/color.js");
const theme = require("../src/shared/theme.js");

test("X's backgrounds map to its three display modes", () => {
  assert.equal(theme.modeFromBackground("rgb(255, 255, 255)"), "light");
  assert.equal(theme.modeFromBackground("rgb(21, 32, 43)"), "dim");
  assert.equal(theme.modeFromBackground("rgb(0, 0, 0)"), "dark");
  assert.equal(theme.modeFromBackground("rgba(0, 0, 0, 0)"), null);
});

test("sampled accents snap to X's palette; greys are ignored", () => {
  assert.equal(theme.snapAccent("rgb(29, 155, 240)"), "#1d9bf0");
  assert.equal(theme.snapAccent("rgb(250, 26, 130)"), "#f91880");
  assert.equal(theme.snapAccent("rgb(83, 100, 113)"), null);
});

test("every build meets its contrast minimums", () => {
  for (const mode of Object.keys(theme.MODES)) for (const accent of Object.values(theme.ACCENTS)) {
    const t = theme.build(mode, accent);
    for (const [fg, bg, min, what] of theme.PAIRS) {
      assert.ok(color.contrast(t[fg], t[bg]) >= min, `${mode} ${accent} ${what}`);
    }
  }
});

test("X's own values are kept where they already pass", () => {
  const t = theme.build("dim", "#1d9bf0");
  assert.equal(t["--color-bg-page"], "#15202b");
  assert.equal(t["--color-text-primary"], "#f7f9f9");
  assert.equal(theme.build("dark", "#00ba7c")["--color-accent-solid"], "#00ba7c");
});

test("ensureContrast moves lightness only as far as needed", () => {
  const fixed = color.ensureContrast("#ffd400", ["#ffffff"], 3);
  assert.ok(color.contrast(fixed, "#ffffff") >= 3);
  assert.ok(color.contrast(fixed, "#ffffff") < 3.4);
  const [, , h1] = color.rgbToOklch(color.parse("#ffd400"));
  const [, , h2] = color.rgbToOklch(color.parse(fixed));
  // better-colors treats hues within 15° as the same colour.
  assert.ok(Math.abs(h1 - h2) < 15, `hue drift ${h1} → ${h2}`);
});
