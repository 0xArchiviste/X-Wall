// Renders icons/icon-{16,32,48,128}.png: an ink tile with an offset brick
// course in the accent green. No dependencies (hand-rolled PNG encoder).
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const { oklchToRgb } = createRequire(import.meta.url)("../src/shared/color.js");

const INK = oklchToRgb([0.22, 0.012, 255]).map(v => Math.round(v * 255));
const BRICK = oklchToRgb([0.74, 0.12, 165]).map(v => Math.round(v * 255));

function crc32(buf) {
  let c, crc = ~0;
  for (const byte of buf) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// Shapes in a 0..1 unit square.
const inRoundRect = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
// Three courses of bricks, alternate rows offset by half a brick.
const ROWS = [[0.22, 0.38], [0.42, 0.58], [0.62, 0.78]];
const GAP = 0.05, LEFT = 0.18, RIGHT = 0.82;
function bricks(row) {
  const w = RIGHT - LEFT;
  const offset = row % 2 === 1;
  const edges = offset ? [LEFT, LEFT + w * 0.25, LEFT + w * 0.75, RIGHT] : [LEFT, LEFT + w * 0.5, RIGHT];
  const out = [];
  for (let i = 0; i < edges.length - 1; i++) out.push([edges[i] + (i ? GAP / 2 : 0), edges[i + 1] - (i < edges.length - 2 ? GAP / 2 : 0)]);
  return out;
}
function sample(x, y) {
  if (!inRoundRect(x, y, 0.02, 0.02, 0.98, 0.98, 0.22)) return null;
  for (let r = 0; r < ROWS.length; r++) {
    const [y0, y1] = ROWS[r];
    for (const [x0, x1] of bricks(r)) if (inRoundRect(x, y, x0, y0, x1, y1, 0.025)) return BRICK;
  }
  return INK;
}

mkdirSync(new URL("../icons/", import.meta.url), { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const SS = 4;
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const c = sample((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
    }
    const i = (py * size + px) * 4;
    if (a) { buf[i] = r / a; buf[i + 1] = g / a; buf[i + 2] = b / a; buf[i + 3] = Math.round((a / (SS * SS)) * 255); }
  }
  writeFileSync(new URL(`../icons/icon-${size}.png`, import.meta.url), png(size, buf));
}
console.log("icons written");
