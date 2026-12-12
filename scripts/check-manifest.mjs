// Validates manifest.json for both Chrome and Firefox MV3 and checks that
// every file it (and the popup) references exists.
import { readFileSync, existsSync } from "node:fs";
const root = new URL("../", import.meta.url);
const m = JSON.parse(readFileSync(new URL("manifest.json", root), "utf8"));
const problems = [];
const need = (cond, msg) => { if (!cond) problems.push(msg); };
need(m.manifest_version === 3, "manifest_version must be 3");
need(/^\d+\.\d+\.\d+$/.test(m.version), "version must be x.y.z");
need(m.browser_specific_settings?.gecko?.id, "Firefox needs browser_specific_settings.gecko.id");
need(!m.background, "no background script expected (keeps Chrome/Firefox parity simple)");
const files = new Set([...Object.values(m.icons || {}), ...Object.values(m.action?.default_icon || {}), m.action?.default_popup]);
for (const cs of m.content_scripts || []) for (const f of [...(cs.js || []), ...(cs.css || [])]) files.add(f);
const main = (m.content_scripts || []).find(c => c.world === "MAIN");
need(main && main.run_at === "document_start", "MAIN-world hook must run at document_start");
need(main && main.js.at(-1) === "src/page/hook.js", "hook.js must load after the shared modules");
const popup = readFileSync(new URL(m.action.default_popup, root), "utf8");
for (const [, ref] of popup.matchAll(/(?:src|href)="([^"#:]+)"/g)) files.add(new URL(ref, new URL(m.action.default_popup, root)).pathname.slice(new URL(root).pathname.length));
for (const f of files) need(existsSync(new URL(decodeURIComponent(f), root)), `missing file: ${f}`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`manifest ok (${files.size} referenced files present)`);
