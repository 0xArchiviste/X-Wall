// X-Wall page hook. Runs in the page's own JS world (MAIN) at document_start
// so it can wrap fetch/XHR before x.com's app makes its first request.
//
// Three layers:
//   1. Response layer: rewrite timeline GraphQL payloads (drop / thin /
//      promote) before React renders them.
//   2. Resolver: look up "Account based in" for unknown authors through the
//      user's own session, slowly, honouring X's rate-limit headers.
//   3. DOM layer: when an author resolves after their post is already on
//      screen, hide (or reveal) that post in place.
//
// Storage lives in the extension; src/content/bridge.js relays it here via
// window.postMessage.
(() => {
  "use strict";
  const XW = globalThis.XWall;
  if (!XW || XW.hooked) return;
  XW.hooked = true;
  const { rules, timeline, theme: xtheme, color } = XW;

  const CHANNEL = "xwall";
  const LOOKUP_GAP_MS = 1600;
  const RATE_LIMIT_FALLBACK_MS = 5 * 60 * 1000;
  const QUEUE_MAX = 300;
  const MAX_ATTEMPTS = 3;
  // Public web-client bearer (identifies x.com's web app, not the user). We
  // prefer the one x.com itself sends, captured from its own requests.
  const FALLBACK_BEARER = "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";
  // Operation hashes rotate with deploys. Learned ids (from x.com's own
  // traffic or its JS bundle) are tried first; these are a last resort.
  const FALLBACK_ABOUT_IDS = ["zs_jFPFT78rBpXv9Z3U2YQ", "XRqGa7EeokUU5kppkh13EA", "zUnx-DLN9dkwOkNhTLySjg"];

  let settings = null;
  let resolveReady;
  const ready = new Promise(r => { resolveReady = r; });

  // handle → { l: location, f: following, b: basedIn|null, bt: lookup time, t: last seen }
  const users = new Map();
  const dirty = new Set();

  // ---------- bridge ----------
  function send(type, payload) {
    window.postMessage({ channel: CHANNEL, dir: "to-bridge", type, payload }, location.origin);
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.channel !== CHANNEL || e.data.dir !== "to-page") return;
    const { type, payload } = e.data;
    if (type === "init" || type === "settings") {
      settings = rules.withDefaults(payload.settings);
      if (payload.users) {
        for (const [h, v] of Object.entries(payload.users)) {
          if (!users.has(h)) users.set(h, v);
        }
      }
      resolveReady();
      scheduleScan();
    } else if (type === "users-cleared") {
      users.clear();
      scheduleScan();
    }
  });
  send("hello");

  setInterval(() => {
    if (!dirty.size) return;
    const out = {};
    for (const h of dirty) out[h] = users.get(h);
    dirty.clear();
    send("users", out);
  }, 3000);

  // ---------- user cache ----------
  function remember(u) {
    if (!u || !u.handle) return;
    const prev = users.get(u.handle) || {};
    const next = { ...prev, t: Date.now() };
    if (typeof u.location === "string") next.l = u.location.slice(0, 120);
    if (typeof u.following === "boolean") next.f = u.following;
    if (typeof u.basedIn === "string") { next.b = u.basedIn; next.bt = Date.now(); }
    const changed = next.l !== prev.l || next.f !== prev.f || next.b !== prev.b;
    users.set(u.handle, next);
    if (changed || !prev.t || Date.now() - prev.t > 864e5) dirty.add(u.handle);
    if (next.b !== prev.b) scheduleScan();
  }

  function view(handle, fresh) {
    const c = users.get(handle) || {};
    return {
      handle,
      location: fresh && typeof fresh.location === "string" ? fresh.location : c.l,
      following: fresh && typeof fresh.following === "boolean" ? fresh.following : c.f,
      basedIn: fresh && typeof fresh.basedIn === "string" ? fresh.basedIn : c.bt ? (c.b ?? "") : undefined,
    };
  }

  function decidePost(post, scope) {
    const user = post.author ? view(post.author.handle, post.author) : null;
    const retweeter = post.retweeter ? view(post.retweeter.handle, post.retweeter) : null;
    const d = rules.decide({ user, retweeter, postId: post.postId, text: post.text, scope }, settings);
    if (d.pending && user) enqueue(user.handle);
    return d;
  }

  // ---------- stats ----------
  const counted = new Set();
  let statDelta = {};
  let recent = [];
  function countHidden(d, handle, postId) {
    if (!postId || counted.has(postId)) return;
    counted.add(postId);
    if (counted.size > 5000) counted.clear();
    const key = d.reason || "Other";
    statDelta[key] = (statDelta[key] || 0) + 1;
    recent.push({ handle, reason: key, weight: d.weight, at: Date.now() });
  }
  setInterval(() => {
    if (!Object.keys(statDelta).length) return;
    send("stats", { delta: statDelta, recent });
    statDelta = {};
    recent = [];
  }, 3000);

  // ---------- auth + operation ids, learned from x.com's own traffic ----------
  let bearer = null;
  const learnedAboutIds = [];
  let preferredAboutId = null;
  function noteUrl(url) {
    const m = /\/i\/api\/graphql\/([\w-]{8,})\/AboutAccountQuery/.exec(String(url || ""));
    if (m && !learnedAboutIds.includes(m[1])) learnedAboutIds.unshift(m[1]);
  }
  function noteAuth(value) {
    if (typeof value === "string" && /^Bearer\s+\S{40,}/.test(value)) bearer = value.replace(/^Bearer\s+/, "");
  }
  function noteHeaders(headers) {
    try {
      if (!headers) return;
      if (typeof headers.get === "function") noteAuth(headers.get("authorization"));
      else if (Array.isArray(headers)) { for (const [k, v] of headers) if (/^authorization$/i.test(k)) noteAuth(v); }
      else for (const k in headers) if (/^authorization$/i.test(k)) noteAuth(headers[k]);
    } catch { /* best effort */ }
  }

  let bundleScan = null;
  function scanBundlesForAboutId() {
    if (bundleScan) return bundleScan;
    bundleScan = (async () => {
      const urls = new Set();
      for (const s of document.querySelectorAll("script[src]")) if (/client-web/.test(s.src)) urls.add(s.src);
      for (const e of performance.getEntriesByType("resource")) if (/client-web.*\.js(\?|$)/.test(e.name)) urls.add(e.name);
      let n = 0;
      for (const url of urls) {
        if (++n > 40) break;
        try {
          const text = await origFetch(url, { credentials: "omit", cache: "force-cache" }).then(r => r.text());
          const m = /queryId:"([\w-]+)",operationName:"AboutAccountQuery"/.exec(text);
          if (m) { noteUrl(`/i/api/graphql/${m[1]}/AboutAccountQuery`); return; }
        } catch { /* CORS or network: skip */ }
      }
    })();
    return bundleScan;
  }

  // ---------- resolver ----------
  const queue = [];
  const queued = new Set();
  const attempts = new Map();
  let cooldownUntil = 0;
  let pumping = false;

  function enqueue(handle) {
    if (!settings || !settings.useAccountBasedIn || !handle) return;
    const c = users.get(handle);
    if (c && c.bt) return;
    if (queued.has(handle) || (attempts.get(handle) || 0) >= MAX_ATTEMPTS) return;
    if (queue.length >= QUEUE_MAX) queued.delete(queue.shift());
    queue.push(handle);
    queued.add(handle);
    pump();
  }

  function csrf() {
    const m = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/);
    return m ? m[1] : null;
  }

  function noteRateLimit(res) {
    const remaining = Number(res.headers.get("x-rate-limit-remaining"));
    const reset = Number(res.headers.get("x-rate-limit-reset"));
    if (res.status === 429 || (Number.isFinite(remaining) && remaining <= 1 && res.headers.has("x-rate-limit-remaining"))) {
      cooldownUntil = reset > 0 ? reset * 1000 + 1000 : Date.now() + RATE_LIMIT_FALLBACK_MS;
      send("status", { rateLimitedUntil: cooldownUntil });
    }
  }

  async function lookup(handle) {
    const token = csrf();
    if (!token) return false; // logged out
    await scanBundlesForAboutId().catch(() => {});
    const ids = [...new Set([preferredAboutId, ...learnedAboutIds, ...FALLBACK_ABOUT_IDS].filter(Boolean))];
    const qs = new URLSearchParams({ variables: JSON.stringify({ screenName: handle }) });
    for (const id of ids) {
      const res = await origFetch(`/i/api/graphql/${id}/AboutAccountQuery?${qs}`, {
        credentials: "include",
        headers: {
          authorization: `Bearer ${bearer || FALLBACK_BEARER}`,
          "x-csrf-token": token,
          "x-twitter-auth-type": "OAuth2Session",
          "x-twitter-active-user": "yes",
          "x-twitter-client-language": document.documentElement.lang || "en",
        },
      });
      noteRateLimit(res);
      if (res.status === 429) return false;
      if (res.status === 400 || res.status === 404) continue; // rotated id
      if (!res.ok) return false;
      const body = await res.json().catch(() => null);
      if (!body || !body.data) continue;
      preferredAboutId = id;
      const d = body.data;
      const r = (d.user_result_by_screen_name || d.user_result || d.user || {}).result || {};
      const about = r.about_profile || r.aboutProfile || {};
      const basedIn = about.account_based_in ?? about.accountBasedIn ?? "";
      remember({ handle, basedIn: typeof basedIn === "string" ? basedIn : "" });
      return true;
    }
    return false;
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length) {
        const wait = Math.max(LOOKUP_GAP_MS, cooldownUntil - Date.now());
        await new Promise(r => setTimeout(r, wait));
        // Newest first: the posts on screen now are what the reader sees.
        const handle = queue.pop();
        queued.delete(handle);
        if (!handle || (users.get(handle) || {}).bt) continue;
        let ok = false;
        try { ok = await lookup(handle); } catch { ok = false; }
        if (!ok) attempts.set(handle, (attempts.get(handle) || 0) + 1);
      }
    } finally {
      pumping = false;
    }
  }

  // ---------- response layer ----------
  function processJson(json, url) {
    const op = timeline.operationFromUrl(url);
    if (!op || !settings) {
      if (json && json.data) timeline.harvestUsers(json.data, remember);
      return false;
    }
    return timeline.transform(json, op, {
      onUser: remember,
      promote: settings.promoteBoosted,
      decide: decidePost,
      onDecision(d, post) { if (d.hide) countHidden(d, post.author && post.author.handle, post.postId); },
    });
  }

  function processText(text, url) {
    if (typeof text !== "string" || text.length > 8e6 || text[0] !== "{") return text;
    try {
      const json = JSON.parse(text);
      return processJson(json, url) ? JSON.stringify(json) : text;
    } catch {
      return text;
    }
  }

  const isGraphql = (url) => /\/i\/api\/graphql\//.test(String(url || ""));

  const origFetch = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input && input.url;
    noteUrl(url);
    noteHeaders(init && init.headers);
    noteHeaders(input && input.headers);
    const res = await origFetch.apply(this, arguments);
    if (!isGraphql(url) || !res.ok) return res;
    try {
      if (!settings) await Promise.race([ready, new Promise(r => setTimeout(r, 1500))]);
      const text = await res.clone().text();
      const out = processText(text, url);
      if (out === text) return res;
      const copy = new Response(out, { status: res.status, statusText: res.statusText, headers: res.headers });
      Object.defineProperty(copy, "url", { value: res.url });
      return copy;
    } catch {
      return res;
    }
  };

  const XHR = XMLHttpRequest.prototype;
  const meta = new WeakMap();
  const origOpen = XHR.open;
  const origSetHeader = XHR.setRequestHeader;
  XHR.open = function (method, url) {
    meta.set(this, { url: String(url) });
    noteUrl(url);
    return origOpen.apply(this, arguments);
  };
  XHR.setRequestHeader = function (name, value) {
    if (/^authorization$/i.test(name)) noteAuth(value);
    return origSetHeader.apply(this, arguments);
  };
  for (const prop of ["responseText", "response"]) {
    const desc = Object.getOwnPropertyDescriptor(XHR, prop);
    if (!desc || !desc.get) continue;
    Object.defineProperty(XHR, prop, {
      configurable: true,
      enumerable: desc.enumerable,
      get() {
        const raw = desc.get.call(this);
        const m = meta.get(this);
        if (!m || this.readyState !== 4 || !isGraphql(m.url) || this.status !== 200) return raw;
        if (m.raw === raw && "out" in m) return m.out;
        let out = raw;
        if (typeof raw === "string") out = processText(raw, m.url);
        else if (raw && typeof raw === "object" && !(raw instanceof ArrayBuffer) && !(raw instanceof Blob)) {
          try { processJson(raw, m.url); } catch { /* leave as is */ }
        }
        m.raw = raw;
        m.out = out;
        return out;
      },
    });
  }

  // ---------- DOM layer ----------
  function pageScope() {
    const p = location.pathname;
    if (p === "/home") {
      const tabs = [...document.querySelectorAll('[data-testid="primaryColumn"] [role="tablist"] [role="tab"]')];
      const i = tabs.findIndex(t => t.getAttribute("aria-selected") === "true");
      return i > 0 ? "following" : "home";
    }
    if (/^\/[^/]+\/status\/\d+/.test(p)) return "replies";
    if (p.startsWith("/search")) return "search";
    return null;
  }

  function handleFromHref(href) {
    const m = /^\/([A-Za-z0-9_]{1,15})(?:$|[/?#])/.exec(href || "");
    return m ? m[1].toLowerCase() : null;
  }

  function authorOf(article) {
    const a = article.querySelector('[data-testid="User-Name"] a[href^="/"]');
    return a ? handleFromHref(a.getAttribute("href")) : null;
  }

  function retweeterOf(article) {
    const a = article.querySelector('[data-testid="socialContext"]');
    const link = a && a.closest("a[href]");
    return link ? handleFromHref(link.getAttribute("href")) : null;
  }

  function postIdOf(article) {
    const t = article.querySelector('a[href*="/status/"] time');
    const a = t && t.closest("a");
    const m = a && /\/status\/(\d+)/.exec(a.getAttribute("href"));
    return m ? m[1] : null;
  }

  function textOfArticle(article) {
    return [...article.querySelectorAll('[data-testid="tweetText"]')].map(n => n.textContent).join("\n");
  }

  function placeholderFor(cell, handle, d) {
    let ph = cell.querySelector(":scope > .xwall-ph");
    if (!ph) {
      ph = document.createElement("div");
      ph.className = "xwall-ph";
      ph.setAttribute("role", "group");
      const text = document.createElement("span");
      text.className = "xwall-ph-text";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "xwall-ph-show";
      btn.textContent = "Show";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        cell.dataset.xwallReveal = "1";
        unhide(cell);
      });
      ph.append(text, btn);
      cell.prepend(ph);
    }
    const why = d.reason === "pending" ? "checking where this account is based"
      : d.weight === 0 ? (d.keywords.length ? `mentions ${d.reason}` : d.reason)
      : `${d.reason}, shown less often`;
    // Only write on change: our own mutations re-trigger the observer.
    const label = `Hidden by X-Wall · @${handle} · ${why}`;
    const span = ph.querySelector(".xwall-ph-text");
    if (span.textContent !== label) span.textContent = label;
    const aria = `Post by @${handle} hidden by X-Wall`;
    if (ph.getAttribute("aria-label") !== aria) ph.setAttribute("aria-label", aria);
  }

  function hide(cell, handle, d) {
    cell.classList.add("xwall-hidden");
    cell.classList.toggle("xwall-removed", settings.hideStyle === "remove");
    if (settings.hideStyle === "remove") cell.querySelector(":scope > .xwall-ph")?.remove();
    else placeholderFor(cell, handle, d);
  }

  function unhide(cell) {
    cell.classList.remove("xwall-hidden", "xwall-removed");
    cell.querySelector(":scope > .xwall-ph")?.remove();
  }

  // ---------- X's look: display mode, accent and font ----------
  // Mirrored onto <html> for feed.css, and sent to the popup so it can dress
  // itself the same way.
  let lastLook = "";
  let lookCheckedAt = 0;

  function sampleAccent() {
    // Links inside posts and the selected tab's underline use X's accent.
    const candidates = [
      ...document.querySelectorAll('[data-testid="tweetText"] a[href*="/hashtag/"], [data-testid="tweetText"] a[href^="/"]'),
    ].slice(0, 6).map(a => getComputedStyle(a).color);
    for (const tab of document.querySelectorAll('[role="tab"][aria-selected="true"]')) {
      for (const d of tab.querySelectorAll("div")) {
        const cs = getComputedStyle(d);
        if (parseFloat(cs.height) <= 6) candidates.push(cs.backgroundColor);
      }
    }
    for (const c of candidates) {
      const snapped = xtheme.snapAccent(c);
      if (snapped) return snapped;
    }
    return null;
  }

  function fontFaces() {
    const faces = [];
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; } // cross-origin sheet
      for (const r of rules || []) {
        if (!(r instanceof CSSFontFaceRule)) continue;
        const family = r.style.getPropertyValue("font-family").replace(/["']/g, "").trim();
        if (!/chirp/i.test(family)) continue;
        const base = sheet.href || location.href;
        const src = r.style.getPropertyValue("src").replace(/url\((["']?)([^"')]+)\1\)/g, (_, q, u) => {
          try { return `url("${new URL(u, base).href}")`; } catch { return `url("${u}")`; }
        });
        if (/^url\("https:\/\/[^"]+"\)/.test(src.trim())) {
          faces.push({ family, src, weight: r.style.getPropertyValue("font-weight") || "400", style: r.style.getPropertyValue("font-style") || "normal" });
        }
        if (faces.length >= 6) return faces;
      }
    }
    if (!faces.length) {
      // Fallback: the font files the page has already fetched.
      for (const e of performance.getEntriesByType("resource")) {
        const m = /chirp-?([a-z]+)[^/]*\.woff2/i.exec(e.name);
        if (!m) continue;
        const weight = { regular: "400", medium: "500", bold: "700", heavy: "800", extended: "800" }[m[1].toLowerCase()] || "400";
        faces.push({ family: "TwitterChirp", src: `url("${e.name}") format("woff2")`, weight, style: "normal" });
      }
    }
    return faces;
  }

  function syncLook() {
    if (!document.body || Date.now() - lookCheckedAt < 2000) return;
    lookCheckedAt = Date.now();
    const bg = color.parse(getComputedStyle(document.body).backgroundColor);
    if (!bg) return; // transparent: x.com hasn't themed yet
    const mode = xtheme.modeFromBackground(color.toHex(bg));
    const root = document.documentElement;
    if (root.dataset.xwallTheme !== mode) root.dataset.xwallTheme = mode;

    const accent = sampleAccent();
    if (accent) {
      const ring = color.ensureContrast(accent, [xtheme.MODES[mode].page, xtheme.MODES[mode].control], 3);
      if (root.style.getPropertyValue("--xwall-accent") !== ring) root.style.setProperty("--xwall-accent", ring);
    }
    const sample = document.querySelector('[data-testid="tweetText"]') || document.body;
    const fontFamily = getComputedStyle(sample).fontFamily;
    const sig = `${mode}|${accent}|${fontFamily}`;
    if (sig === lastLook) return;
    lastLook = sig;
    send("look", { mode, accent, fontFamily, faces: fontFaces(), at: Date.now() });
  }

  function scan() {
    if (!settings) return;
    syncLook();
    const scope = pageScope();
    let focal = null;
    if (scope === "replies") {
      const id = /\/status\/(\d+)/.exec(location.pathname)[1];
      for (const a of document.querySelectorAll('article[data-testid="tweet"]')) if (postIdOf(a) === id) { focal = a; break; }
    }
    for (const article of document.querySelectorAll('article[data-testid="tweet"]')) {
      const cell = article.closest('[data-testid="cellInnerDiv"]');
      if (!cell) continue;
      if (!scope || cell.dataset.xwallReveal === "1") { unhide(cell); continue; }
      if (scope === "replies" && (!focal || article === focal || !(focal.compareDocumentPosition(article) & Node.DOCUMENT_POSITION_FOLLOWING))) {
        unhide(cell);
        continue;
      }
      const handle = authorOf(article);
      if (!handle) continue;
      const postId = postIdOf(article);
      const rt = retweeterOf(article);
      const post = { author: { handle }, retweeter: rt ? { handle: rt } : null, postId, text: textOfArticle(article) };
      const d = decidePost(post, scope);
      if (d.hide) { hide(cell, handle, d); countHidden(d, handle, postId); }
      else unhide(cell);
    }
  }

  let scanQueued = false;
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => { scanQueued = false; scan(); });
  }

  new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });
  let lastPath = location.pathname;
  setInterval(() => { if (location.pathname !== lastPath) { lastPath = location.pathname; scheduleScan(); } }, 500);
})();
