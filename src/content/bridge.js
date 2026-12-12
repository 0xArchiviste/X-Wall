// X-Wall bridge. Runs in the extension's isolated world on x.com and relays
// between extension storage and the page hook (src/page/hook.js).
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;
  const CHANNEL = "xwall";
  const USERS_KEY = "xwallUsers";
  const SETTINGS_KEY = "xwallSettings";
  const STATS_KEY = "xwallStats";
  const USERS_MAX = 20000;
  const USER_TTL = 30 * 864e5; // forget accounts not seen for 30 days
  const RECENT_MAX = 40;

  let users = {};
  let settings = null;
  let loaded = false;

  function toPage(type, payload) {
    window.postMessage({ channel: CHANNEL, dir: "to-page", type, payload }, location.origin);
  }

  async function load() {
    const got = await api.storage.local.get([SETTINGS_KEY, USERS_KEY]);
    settings = got[SETTINGS_KEY] || null;
    users = got[USERS_KEY] || {};
    const cutoff = Date.now() - USER_TTL;
    for (const h in users) if (!users[h] || (users[h].t || 0) < cutoff) delete users[h];
    loaded = true;
    toPage("init", { settings, users });
  }

  let saveTimer = null;
  function saveUsers() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const keys = Object.keys(users);
      if (keys.length > USERS_MAX) {
        keys.sort((a, b) => (users[a].t || 0) - (users[b].t || 0));
        for (const k of keys.slice(0, keys.length - USERS_MAX)) delete users[k];
      }
      api.storage.local.set({ [USERS_KEY]: users }).catch(() => {});
    }, 4000);
  }

  // Stats are a read-modify-write; serialize them so two flushes never race.
  let statsChain = Promise.resolve();
  function addStats({ delta, recent }) {
    statsChain = statsChain.then(async () => {
      const got = await api.storage.local.get(STATS_KEY);
      const s = got[STATS_KEY] || { since: Date.now(), total: 0, byReason: {}, recent: [] };
      for (const [k, n] of Object.entries(delta || {})) {
        s.byReason[k] = (s.byReason[k] || 0) + n;
        s.total += n;
      }
      s.recent = [...(recent || []).reverse(), ...s.recent].slice(0, RECENT_MAX);
      await api.storage.local.set({ [STATS_KEY]: s });
    }).catch(() => {});
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.channel !== CHANNEL || e.data.dir !== "to-bridge") return;
    const { type, payload } = e.data;
    if (type === "hello") {
      if (loaded) toPage("init", { settings, users });
    } else if (type === "users" && payload && typeof payload === "object") {
      for (const [h, v] of Object.entries(payload)) {
        if (/^[a-z0-9_]{1,15}$/.test(h) && v && typeof v === "object") users[h] = v;
      }
      saveUsers();
    } else if (type === "stats" && payload) {
      addStats(payload);
    } else if (type === "look" && payload && typeof payload.mode === "string") {
      api.storage.local.set({ xwallLook: payload }).catch(() => {});
    } else if (type === "status" && payload) {
      api.storage.local.set({ xwallStatus: payload }).catch(() => {});
    }
  });

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[SETTINGS_KEY]) {
      settings = changes[SETTINGS_KEY].newValue || null;
      toPage("settings", { settings });
    }
    if (changes[USERS_KEY] && !changes[USERS_KEY].newValue) {
      users = {};
      toPage("users-cleared", {});
    }
  });

  load().catch(() => {});
})();
