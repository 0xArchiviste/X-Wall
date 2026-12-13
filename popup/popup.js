// X-Wall popup: edit rules and options; show what has been hidden.
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;
  const { geo, rules: R, theme: T, color: C } = globalThis.XWall;
  const KEY = "xwallSettings";
  const $ = (s) => document.querySelector(s);

  let settings = R.withDefaults(null);
  let lastRemoved = null; // { rule, index } for undo

  // ---------- weight <-> slider position ----------
  // Left half covers block → normal (0–100), right half normal → 4× (100–400),
  // so "fewer" and "more" get equal travel.
  const toWeight = (p) => (p <= 50 ? Math.round(p * 2) : Math.round(100 + (p - 50) * 6));
  const toPos = (w) => (w <= 100 ? w / 2 : 50 + (w - 100) / 6);
  function snap(p) { return Math.abs(p - 50) <= 2 ? 50 : p; }

  // ---------- persistence ----------
  let saveTimer = null;
  function save(immediate) {
    clearTimeout(saveTimer);
    const write = () => api.storage.local.set({ [KEY]: settings });
    if (immediate) write(); else saveTimer = setTimeout(write, 150);
  }

  // ---------- rules ----------
  function kindLabel(rule) {
    if (rule.type === "country") return "Country · all cities";
    if (rule.type === "city") {
      const cc = geo.cityCountry(rule.value);
      if (!cc) return "City";
      const parent = settings.rules.some(r => r.type === "country" && r.value === cc && r.enabled);
      return parent ? `City · overrides ${geo.countryName(cc)}` : `City in ${geo.countryName(cc)}`;
    }
    if (rule.type === "keyword") return "Keyword";
    return "Location";
  }
  function titleFor(rule) {
    if (rule.type === "country") return geo.countryName(rule.value);
    return rule.value;
  }
  function spoken(w) {
    const d = R.describeWeight(w);
    if (d.kind === "block") return "Block";
    if (d.kind === "fewer") return `Fewer, about ${w} percent of posts`;
    if (d.kind === "normal") return "Normal";
    return `More, ${(w / 100).toFixed(1).replace(/\.0$/, "")} times as often`;
  }

  function renderRules() {
    const list = $("#rules");
    list.textContent = "";
    for (const rule of settings.rules) {
      const li = document.createElement("li");
      li.className = "rule";
      const name = R.labelFor(rule);

      const label = document.createElement("div");
      label.className = "rule-name";
      const t = document.createElement("span");
      t.className = "rule-title";
      t.textContent = titleFor(rule);
      t.title = titleFor(rule);
      const k = document.createElement("span");
      k.className = "rule-kind";
      k.textContent = kindLabel(rule);
      label.append(t, k);

      const chip = document.createElement("span");
      chip.className = "chip";
      chip.setAttribute("aria-hidden", "true"); // the slider's valuetext says the same

      const range = document.createElement("input");
      range.type = "range";
      range.className = "rule-range";
      range.min = "0";
      range.max = "100";
      range.step = "1";
      range.setAttribute("aria-label", `How often to show ${name}`);

      const paint = () => {
        const d = R.describeWeight(rule.weight);
        chip.textContent = d.label;
        chip.dataset.kind = d.kind;
        range.value = String(toPos(rule.weight));
        range.setAttribute("aria-valuetext", spoken(rule.weight));
      };
      range.addEventListener("input", () => {
        const p = snap(Number(range.value));
        rule.weight = toWeight(p);
        paint();
        hideUndo();
        save(false);
      });
      range.addEventListener("change", () => save(true));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-btn";
      remove.setAttribute("aria-label", `Remove rule for ${name}`);
      remove.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>';
      remove.addEventListener("click", () => {
        const index = settings.rules.indexOf(rule);
        settings.rules.splice(index, 1);
        lastRemoved = { rule, index };
        save(true);
        renderRules();
        showUndo(`Removed ${name}.`);
        $("#undo-btn").focus();
      });

      paint();
      li.append(label, chip, remove, range);
      list.append(li);
    }
    $("#rules-empty").hidden = settings.rules.length > 0;
  }

  function showUndo(text) {
    $("#undo-text").textContent = text;
    $("#undo").hidden = false;
  }
  function hideUndo() {
    $("#undo").hidden = true;
    lastRemoved = null;
  }
  $("#undo-btn").addEventListener("click", () => {
    if (!lastRemoved) return;
    settings.rules.splice(lastRemoved.index, 0, lastRemoved.rule);
    const name = R.labelFor(lastRemoved.rule);
    hideUndo();
    save(true);
    renderRules();
    const ranges = document.querySelectorAll(".rule-range");
    const restored = [...ranges].find(r => r.getAttribute("aria-label").endsWith(name));
    (restored || $("#add-value")).focus();
  });

  // ---------- add form ----------
  const HELP = {
    country: 'Covers every city in it. Uses X\'s "Account based in", or places named in the profile.',
    city: "Matches the profile location. Overrides its country's rule.",
    text: 'Any phrase in the profile location or X\'s "based in", e.g. "South Asia".',
    keyword: "Whole words in the post, quotes included. Case and # don't matter.",
  };
  const PLACEHOLDER = { country: "e.g. Brazil", city: "e.g. Osaka", text: "e.g. Pacific Northwest", keyword: "e.g. giveaway" };
  const LABEL = { country: "Country", city: "City", text: "Location text", keyword: "Keyword" };

  function currentType() {
    return document.querySelector('input[name="type"]:checked').value;
  }
  function fillOptions() {
    const type = currentType();
    const dl = $("#add-options");
    dl.textContent = "";
    const items = type === "country" ? geo.listCountries().map(c => [c.name, ""])
      : type === "city" ? geo.listCities().map(c => [c.name, c.countryName]) : [];
    for (const [v, label] of items) {
      const o = document.createElement("option");
      o.value = v;
      if (label) o.label = label;
      dl.append(o);
    }
    $("#add-value").placeholder = PLACEHOLDER[type];
    $("#add-value-label").textContent = LABEL[type];
    $(".add-row .tip").dataset.tip = HELP[type];
    setError(null);
  }
  for (const r of document.querySelectorAll('input[name="type"]')) r.addEventListener("change", fillOptions);

  function setError(msg) {
    const input = $("#add-value");
    const err = $("#add-error");
    if (msg) {
      err.textContent = msg;
      err.hidden = false;
      input.setAttribute("aria-invalid", "true");
    } else {
      err.hidden = true;
      input.removeAttribute("aria-invalid");
    }
  }

  $("#add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const type = currentType();
    const raw = $("#add-value").value.trim();
    if (!raw) { setError(`Type a ${LABEL[type].toLowerCase()} first.`); $("#add-value").focus(); return; }
    let value = raw;
    if (type === "country") {
      value = geo.lookupCountry(raw);
      if (!value) { setError(`"${raw}" isn't a country X-Wall knows. Pick one from the list.`); $("#add-value").focus(); return; }
    }
    const dup = settings.rules.find(r => r.type === type && geo.normalize(r.value) === geo.normalize(value));
    if (dup) { setError(`There's already a rule for ${R.labelFor(dup)}. Adjust its slider instead.`); $("#add-value").focus(); return; }
    const rule = R.normalizeRule({ id: `${type}:${value}:${Date.now()}`, type, value, weight: 0 });
    settings.rules.push(rule);
    hideUndo();
    save(true);
    renderRules();
    $("#add-value").value = "";
    setError(null);
    const ranges = document.querySelectorAll(".rule-range");
    ranges[ranges.length - 1].focus();
  });

  // ---------- options ----------
  function renderOptions() {
    $("#enabled").checked = settings.enabled;
    for (const el of document.querySelectorAll("[data-scope]")) el.checked = settings.scopes[el.dataset.scope] !== false;
    for (const el of document.querySelectorAll("[data-opt]")) el.checked = Boolean(settings[el.dataset.opt]);
    for (const name of ["pendingPolicy", "hideStyle", "appearance"]) {
      const el = document.querySelector(`input[name="${name}"][value="${settings[name]}"]`);
      if (el) el.checked = true;
    }
    document.querySelector('[data-opt="exemptRetweetsByFollowed"]').disabled = !settings.exemptFollowing;
  }

  $("#enabled").addEventListener("change", (e) => { settings.enabled = e.target.checked; save(true); });
  for (const el of document.querySelectorAll("[data-scope]")) {
    el.addEventListener("change", () => { settings.scopes[el.dataset.scope] = el.checked; save(true); });
  }
  for (const el of document.querySelectorAll("[data-opt]")) {
    el.addEventListener("change", () => { settings[el.dataset.opt] = el.checked; renderOptions(); save(true); });
  }
  for (const name of ["pendingPolicy", "hideStyle"]) {
    for (const el of document.querySelectorAll(`input[name="${name}"]`)) {
      el.addEventListener("change", () => { if (el.checked) { settings[name] = el.value; save(true); } });
    }
  }

  // ---------- appearance: inherit X's look, or override it ----------
  const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const MODE_NAMES = { light: "Light", dim: "Dim", dark: "Lights out" };
  let look = null; // { mode, accent, faces } as last seen on x.com
  const darkQuery = matchMedia("(prefers-color-scheme: dark)");

  // Font data comes from the x.com page, so only accept plain https font URLs
  // on X's CDN and simple descriptors: nothing that could inject CSS.
  const SAFE_SRC = /^\s*url\("https:\/\/abs\.twimg\.com\/[^"\s()\\;{}]+"\)(\s*format\("[\w-]+"\))?(\s*,\s*url\("https:\/\/abs\.twimg\.com\/[^"\s()\\;{}]+"\)(\s*format\("[\w-]+"\))?)*\s*$/;
  function fontCss(faces) {
    return (faces || [])
      .filter(f => f && SAFE_SRC.test(f.src) && /^[\w ]{1,40}$/.test(f.family) && /^(\d{3}( \d{3})?|normal|bold)$/.test(f.weight) && /^(normal|italic)$/.test(f.style))
      .map(f => `@font-face{font-family:"${f.family}";src:${f.src};font-weight:${f.weight};font-style:${f.style};font-display:swap}`)
      .join("\n");
  }

  function applyTheme() {
    const mode = settings.appearance === "x"
      ? (look && T.MODES[look.mode] ? look.mode : darkQuery.matches ? "dark" : "light")
      : settings.appearance;
    const accent = (look && look.accent) || T.ACCENTS.blue;
    const tokens = T.build(mode, accent);
    const css = fontCss(look && look.faces);
    const family = css && (css.match(/font-family:"([^"]+)"/) || [])[1];
    const stack = family ? `"${family}", ${FONT_STACK}` : FONT_STACK;

    // Swap without every transition firing at once (better-ui recipe).
    const root = document.documentElement;
    document.body.classList.add("preload");
    for (const [k, v] of Object.entries(tokens)) root.style.setProperty(k, v);
    root.style.colorScheme = mode === "light" ? "light" : "dark";
    root.dataset.theme = mode;
    let style = document.getElementById("xwall-font");
    if (css) {
      if (!style) { style = document.createElement("style"); style.id = "xwall-font"; document.head.append(style); }
      if (style.textContent !== css) style.textContent = css;
    }
    root.style.setProperty("--font-ui", stack);
    void document.body.offsetHeight;
    requestAnimationFrame(() => document.body.classList.remove("preload"));

    try { localStorage.setItem("xwallTheme", JSON.stringify({ mode, tokens, fontCss: css, fontStack: stack })); } catch { /* private mode */ }

    const note = $("#look-note");
    if (settings.appearance !== "x") note.textContent = "";
    else if (look) note.textContent = `Following x.com · ${MODE_NAMES[look.mode] || "Light"}`;
    else note.textContent = "Open x.com once to match its theme.";
    note.hidden = !note.textContent;
  }

  for (const el of document.querySelectorAll('input[name="appearance"]')) {
    el.addEventListener("change", () => {
      if (!el.checked) return;
      settings.appearance = el.value;
      save(true);
      applyTheme();
    });
  }
  darkQuery.addEventListener("change", () => { if (settings.appearance === "x" && !look) applyTheme(); });

  // ---------- stats ----------
  const nf = new Intl.NumberFormat();
  const df = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  const tf = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "short" });

  function ago(ts) {
    const s = Math.round((ts - Date.now()) / 1000);
    if (s > -60) return rtf.format(Math.min(s, 0), "second");
    if (s > -3600) return rtf.format(Math.round(s / 60), "minute");
    if (s > -86400) return rtf.format(Math.round(s / 3600), "hour");
    return rtf.format(Math.round(s / 86400), "day");
  }

  async function renderStats() {
    const got = await api.storage.local.get(["xwallStats", "xwallUsers", "xwallStatus"]);
    const stats = got.xwallStats || { total: 0, recent: [] };
    const users = got.xwallUsers || {};
    const located = Object.values(users).filter(u => u && u.bt).length;
    const summary = $("#summary");
    summary.textContent = "";
    const strong = (n) => { const b = document.createElement("strong"); b.textContent = nf.format(n); return b; };
    summary.append(strong(stats.total || 0), " hidden · ", strong(located), " located");
    summary.title = stats.since ? `Counting since ${df.format(stats.since)}` : "";
    const until = got.xwallStatus && got.xwallStatus.rateLimitedUntil;
    const paused = $("#paused");
    paused.hidden = !(until && until > Date.now());
    if (!paused.hidden) $("#paused-text").textContent = `Lookups paused until ${tf.format(until)}`;

    const list = $("#recent");
    list.textContent = "";
    for (const r of (stats.recent || []).slice(0, 8)) {
      if (!r || !r.handle) continue;
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `https://x.com/${encodeURIComponent(r.handle)}`;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = `@${r.handle}`;
      const why = document.createElement("span");
      why.className = "why";
      const reason = r.reason === "pending" ? "Checking location" : r.reason;
      why.textContent = `${reason} · ${ago(r.at)}`;
      li.append(a, why);
      list.append(li);
    }
    $("#recent-empty").hidden = list.children.length > 0;
  }

  // Two-step confirm for the footer's reset actions: the first click arms the
  // button and says what will happen; a second click within 4s does it.
  function confirmable(btn, armedText, action) {
    const idle = btn.textContent;
    let timer = null;
    const disarm = () => { clearTimeout(timer); delete btn.dataset.armed; btn.textContent = idle; };
    btn.addEventListener("click", async () => {
      if (!btn.dataset.armed) {
        btn.dataset.armed = "1";
        btn.textContent = armedText;
        timer = setTimeout(disarm, 4000);
        return;
      }
      disarm();
      await action();
      renderStats();
    });
    btn.addEventListener("blur", disarm);
  }
  confirmable($("#clear-cache"), "Forget all? Click again", () => api.storage.local.remove(["xwallUsers", "xwallStatus"]));
  confirmable($("#reset-stats"), "Reset? Click again", () => api.storage.local.remove("xwallStats"));

  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.xwallStats || changes.xwallUsers || changes.xwallStatus)) renderStats();
    if (area === "local" && changes.xwallLook) { look = changes.xwallLook.newValue || null; applyTheme(); }
  });

  // ---------- boot ----------
  (async () => {
    const got = await api.storage.local.get([KEY, "xwallLook"]);
    settings = R.withDefaults(got[KEY]);
    look = got.xwallLook || null;
    applyTheme();
    if (!got[KEY]) save(true);
    renderOptions();
    renderRules();
    fillOptions();
    await renderStats();
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove("preload")));
  
  // ---------- info tips: one shared tooltip, on hover, focus or tap ----------
  const tooltip = $("#tooltip");
  let tipFor = null;
  function showTip(btn) {
    tipFor = btn;
    tooltip.textContent = btn.dataset.tip;
    tooltip.hidden = false;
    btn.setAttribute("aria-describedby", "tooltip");
    const r = btn.getBoundingClientRect();
    const w = tooltip.offsetWidth, h = tooltip.offsetHeight, pad = 8;
    let left = Math.min(Math.max(pad, r.left + r.width / 2 - w / 2), document.documentElement.clientWidth - w - pad);
    let top = r.bottom + 6;
    if (top + h > innerHeight - pad && r.top - h - 6 > pad) top = r.top - h - 6;
    tooltip.style.left = `${left + scrollX}px`;
    tooltip.style.top = `${top + scrollY}px`;
  }
  function hideTip() {
    if (tipFor) tipFor.removeAttribute("aria-describedby");
    tipFor = null;
    tooltip.hidden = true;
  }
  document.addEventListener("pointerover", (e) => { const b = e.target.closest(".tip"); if (b && b !== tipFor) showTip(b); else if (!b && tipFor && e.pointerType === "mouse") hideTip(); });
  document.addEventListener("focusin", (e) => { const b = e.target.closest(".tip"); if (b) showTip(b); else hideTip(); });
  document.addEventListener("click", (e) => { const b = e.target.closest(".tip"); if (b) { e.preventDefault(); showTip(b); } else hideTip(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && tipFor) { e.preventDefault(); hideTip(); } });
  addEventListener("scroll", hideTip, { passive: true });
})();
})();
