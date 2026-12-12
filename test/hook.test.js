// Drives src/page/hook.js in a VM with stubbed browser globals: checks that
// fetch and XHR timeline responses are rewritten, and that an unknown author
// triggers one rate-limited AboutAccountQuery lookup.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const user = (screen_name, location, following = false) => ({ __typename: "User", rest_id: screen_name, core: { screen_name }, location: { location }, relationship_perspectives: { following } });
const entry = (id, u) => ({ entryId: `tweet-${id}`, sortIndex: String(100 - id), content: { entryType: "TimelineTimelineItem", itemContent: { itemType: "TimelineTweet", tweet_results: { result: { __typename: "Tweet", rest_id: String(id), core: { user_results: { result: u } }, legacy: {} } } } } });
const HOME = JSON.stringify({ data: { home: { home_timeline_urt: { instructions: [{ type: "TimelineAddEntries", entries: [
  entry(1, user("in_profile", "Kochi, Kerala")),
  entry(2, user("unknown_user", "")),
  entry(3, user("friend_in", "Mumbai", true)),
] }] } } } });

function makeWindow() {
  const listeners = [];
  const fetchCalls = [];
  const posted = [];
  const win = {
    location: { origin: "https://x.com", pathname: "/home" },
    document: {
      cookie: "ct0=token123",
      documentElement: { dataset: {}, lang: "en" },
      body: null,
      querySelectorAll: () => [],
      querySelector: () => null,
    },
    performance: { getEntriesByType: () => [] },
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    getComputedStyle: () => ({ backgroundColor: "rgb(255, 255, 255)" }),
    setTimeout, clearTimeout, URL, URLSearchParams, Response, Headers, JSON, Promise, Map, Set, WeakMap, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error, Blob, ArrayBuffer,
    setInterval: (fn, ms) => { const t = setInterval(fn, ms); t.unref(); return t; },
    addEventListener: (type, fn) => { if (type === "message") listeners.push(fn); },
    postMessage: (data) => {
      posted.push(data);
      setImmediate(() => listeners.forEach(fn => fn({ source: win.__self || win, data })));
    },
    fetch: async (url, init) => {
      fetchCalls.push({ url: String(url), init });
      if (/HomeTimeline/.test(url)) return new Response(HOME, { status: 200 });
      if (/AboutAccountQuery/.test(url)) {
        return new Response(JSON.stringify({ data: { user_result_by_screen_name: { result: { __typename: "User", core: { screen_name: "unknown_user" }, about_profile: { account_based_in: "India" } } } } }), { status: 200, headers: { "x-rate-limit-remaining": "40", "x-rate-limit-reset": "0" } });
      }
      return new Response("{}", { status: 200 });
    },
  };
  // Minimal XHR whose response getters live on the prototype, like browsers.
  class XHR {
    open(m, url) { this._url = url; }
    setRequestHeader() {}
    send() { this.readyState = 4; this.status = 200; this._body = HOME; }
  }
  Object.defineProperty(XHR.prototype, "responseText", { configurable: true, get() { return this._body; } });
  Object.defineProperty(XHR.prototype, "response", { configurable: true, get() { return this._body; } });
  win.XMLHttpRequest = XHR;
  win.window = win;
  win.globalThis = win;
  return { win, fetchCalls, posted };
}

function load(win) {
  const ctx = vm.createContext(win);
  win.__self = vm.runInContext("globalThis", ctx); // vm hands scripts a proxy of the sandbox
  for (const f of ["src/shared/geo.js", "src/shared/rules.js", "src/shared/timeline.js", "src/shared/color.js", "src/shared/theme.js", "src/page/hook.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
  }
  return ctx;
}

const tick = (ms = 10) => new Promise(r => setTimeout(r, ms));
const ids = (text) => JSON.parse(text).data.home.home_timeline_urt.instructions[0].entries.map(e => e.entryId);

test("fetch: rewrites HomeTimeline and looks up the unknown author", async () => {
  const { win, fetchCalls, posted } = makeWindow();
  const ctx = load(win);
  assert.ok(posted.some(p => p.type === "hello"));
  win.postMessage({ channel: "xwall", dir: "to-page", type: "init", payload: { settings: { rules: [{ type: "country", value: "IN", weight: 0 }] }, users: {} } });
  await tick();
  const res = await vm.runInContext(`fetch("https://x.com/i/api/graphql/abc/HomeTimeline?variables=%7B%7D")`, ctx);
  assert.deepEqual(ids(await res.text()), ["tweet-2", "tweet-3"]);

  await tick(1900); // one lookup gap
  const about = fetchCalls.filter(c => /AboutAccountQuery/.test(c.url));
  assert.ok(about.length >= 1, "an AboutAccountQuery lookup ran");
  assert.ok(about.some(c => /unknown_user/.test(decodeURIComponent(c.url))));
  assert.equal(about[0].init.headers["x-csrf-token"], "token123");

  // The next batch now hides unknown_user (resolved to India).
  const res2 = await vm.runInContext(`fetch("https://x.com/i/api/graphql/abc/HomeTimeline")`, ctx);
  assert.deepEqual(ids(await res2.text()), ["tweet-3"]);
});

test("XHR: responseText is rewritten once settings are known", async () => {
  const { win } = makeWindow();
  const ctx = load(win);
  win.postMessage({ channel: "xwall", dir: "to-page", type: "init", payload: { settings: { useAccountBasedIn: false, rules: [{ type: "country", value: "IN", weight: 0 }] }, users: {} } });
  await tick();
  const text = vm.runInContext(`(() => { const x = new XMLHttpRequest(); x.open("GET", "https://x.com/i/api/graphql/abc/HomeTimeline"); x.send(); return x.responseText; })()`, ctx);
  assert.deepEqual(ids(text), ["tweet-2", "tweet-3"]);
});

test("settings off: responses pass through untouched", async () => {
  const { win } = makeWindow();
  const ctx = load(win);
  win.postMessage({ channel: "xwall", dir: "to-page", type: "init", payload: { settings: { enabled: false }, users: {} } });
  await tick();
  const res = await vm.runInContext(`fetch("https://x.com/i/api/graphql/abc/HomeTimeline")`, ctx);
  assert.deepEqual(ids(await res.text()), ["tweet-1", "tweet-2", "tweet-3"]);
});
