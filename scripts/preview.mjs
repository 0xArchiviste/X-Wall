// Dev preview for the popup outside the extension: serves the repo and
// injects an in-memory chrome.storage shim with demo data into popup.html.
// Usage: node scripts/preview.mjs [port]  →  http://localhost:PORT/popup/popup.html[?mode=dim&accent=%23f91880]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const port = Number(process.argv[2] || 5180);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };

const SHIM = `<script>
(() => {
  const now = Date.now();
  const data = {
    xwallSettings: { rules: [
      { id: "a", type: "country", value: "IN", weight: 0 },
      { id: "b", type: "city", value: "Bengaluru", weight: 100 },
      { id: "c", type: "country", value: "JP", weight: 250 },
      { id: "d", type: "text", value: "South Asia", weight: 40 },
      { id: "e", type: "keyword", value: "crypto giveaway", weight: 0 }
    ] },
    xwallStats: { since: now - 3 * 864e5, total: 1284, byReason: {}, recent: [
      { handle: "chai_and_code", reason: "India", at: now - 40e3 },
      { handle: "delhi_markets_live", reason: "India", at: now - 6 * 60e3 },
      { handle: "southasia_wire", reason: "South Asia", at: now - 50 * 60e3 },
      { handle: "unverified_acct_2291", reason: "pending", at: now - 3 * 3600e3 }
    ] },
    xwallUsers: Object.fromEntries(Array.from({ length: 412 }, (_, i) => ["u" + i, { bt: 1 }]))
  };
  // ?mode=light|dim|dark&accent=%23f91880 simulates the look read from x.com.
  const q = new URLSearchParams(location.search);
  if (q.get("mode")) data.xwallLook = { mode: q.get("mode"), accent: q.get("accent") || "#1d9bf0", faces: [] };
  const listeners = [];
  const clone = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
  window.chrome = { storage: { local: {
    async get(keys) { const ks = typeof keys === "string" ? [keys] : keys; const o = {}; for (const k of ks) if (k in data) o[k] = clone(data[k]); return o; },
    async set(obj) { const changes = {}; for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: data[k], newValue: clone(v) }; data[k] = clone(v); } listeners.forEach(f => f(changes, "local")); },
    async remove(keys) { const ks = typeof keys === "string" ? [keys] : keys; const changes = {}; for (const k of ks) { changes[k] = { oldValue: data[k] }; delete data[k]; } listeners.forEach(f => f(changes, "local")); }
  }, onChanged: { addListener: f => listeners.push(f) } } };
})();
</script>`;

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const file = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    let body = await readFile(file);
    if (url.pathname === "/popup/popup.html") body = Buffer.from(String(body).replace("<head>", "<head>" + SHIM));
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(port, "127.0.0.1", () => console.log("preview on http://localhost:" + port + "/popup/popup.html"));
