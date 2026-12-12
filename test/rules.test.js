const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../src/shared/rules.js");

const BLOCK_IN = [{ type: "country", value: "IN", weight: 0 }];
const S = (over = {}) => R.withDefaults({ rules: BLOCK_IN, ...over });
const decide = (user, settings = S(), extra = {}) => R.decide({ user, postId: "1800000000000000001", scope: "home", ...extra }, settings);

test("fresh installs start with no rules and hide nothing", () => {
  const fresh = R.withDefaults(null);
  assert.deepEqual(fresh.rules, []);
  assert.equal(decide({ handle: "a", basedIn: "India" }, fresh).hide, false);
});

test("a country block rule hides that country", () => {
  const d = decide({ handle: "a", basedIn: "India" });
  assert.equal(d.hide, true);
  assert.equal(d.reason, "India");
});

test("accounts you follow are always shown", () => {
  assert.equal(decide({ handle: "a", basedIn: "India", following: true }).hide, false);
});

test("a repost by someone you follow does not exempt the original by default", () => {
  const d = R.decide({ user: { handle: "a", basedIn: "India" }, retweeter: { handle: "b", following: true }, postId: "1", scope: "home" }, S());
  assert.equal(d.hide, true);
  const d2 = R.decide({ user: { handle: "a", basedIn: "India" }, retweeter: { handle: "b", following: true }, postId: "1", scope: "home" }, S({ exemptRetweetsByFollowed: true }));
  assert.equal(d2.hide, false);
});

test("X's account country beats the profile text", () => {
  assert.equal(decide({ handle: "a", basedIn: "India", location: "London" }).hide, true);
  assert.equal(decide({ handle: "a", basedIn: "United Kingdom", location: "Mumbai" }).hide, false);
});

test("profile text is the fallback, and the author is still queued for lookup", () => {
  const d = decide({ handle: "a", location: "Delhi NCR" });
  assert.equal(d.hide, true);
  assert.equal(d.where.source, "profile");
  assert.equal(d.pending, true);
});

test("unknown authors show by default, hide with pendingPolicy=hide", () => {
  assert.equal(decide({ handle: "a" }).hide, false);
  assert.equal(decide({ handle: "a" }).pending, true);
  assert.equal(decide({ handle: "a" }, S({ pendingPolicy: "hide" })).hide, true);
});

test("a looked-up author with no country is not pending", () => {
  const d = decide({ handle: "a", basedIn: "" });
  assert.equal(d.pending, false);
  assert.equal(d.hide, false);
});

test("a city rule is more specific than its country rule", () => {
  const s = S({ rules: [
    { type: "country", value: "IN", weight: 0 },
    { type: "city", value: "Bangalore", weight: 100 },
  ] });
  assert.equal(decide({ handle: "a", basedIn: "India", location: "Bengaluru" }, s).hide, false);
  assert.equal(decide({ handle: "b", basedIn: "India", location: "Pune" }, s).hide, true);
});

test("text rules match X's region labels", () => {
  const s = S({ rules: [{ type: "text", value: "South Asia", weight: 0 }] });
  assert.equal(decide({ handle: "a", basedIn: "South Asia" }, s).hide, true);
});

test("scopes switch filtering off per feed", () => {
  assert.equal(decide({ handle: "a", basedIn: "India" }, S(), { scope: "search" }).hide, false);
  assert.equal(decide({ handle: "a", basedIn: "India" }, S({ scopes: { search: true } }), { scope: "search" }).hide, true);
});

test("disabled rules and the master switch", () => {
  assert.equal(decide({ handle: "a", basedIn: "India" }, S({ enabled: false })).hide, false);
  assert.equal(decide({ handle: "a", basedIn: "India" }, S({ rules: [{ type: "country", value: "IN", weight: 0, enabled: false }] })).hide, false);
});

function keptShare(user, settings, n = 4000) {
  let kept = 0;
  for (let i = 0; i < n; i++) if (!R.decide({ user, postId: String(1800000000000000000n + BigInt(i * 7919)), scope: "home" }, settings).hide) kept++;
  return kept / n;
}

test("'fewer' keeps about that share of posts, the same posts every time", () => {
  const s = S({ rules: [{ type: "country", value: "IN", weight: 30 }] });
  const share = keptShare({ handle: "a", basedIn: "India" }, s);
  assert.ok(share > 0.26 && share < 0.34, `share ${share}`);
  const once = decide({ handle: "a", basedIn: "India" }, s).hide;
  for (let i = 0; i < 5; i++) assert.equal(decide({ handle: "a", basedIn: "India" }, s).hide, once);
});

test("'more' never hides posts that match no rule", () => {
  const s = S({ rules: [{ type: "country", value: "JP", weight: 300 }, { type: "country", value: "IN", weight: 0 }] });
  assert.equal(keptShare({ handle: "a", basedIn: "Japan" }, s), 1);
  assert.equal(keptShare({ handle: "b", basedIn: "Brazil" }, s), 1);
  assert.equal(keptShare({ handle: "c", location: "somewhere" }, s), 1); // still unknown
});

test("describeWeight labels", () => {
  assert.equal(R.describeWeight(0).label, "Block");
  assert.equal(R.describeWeight(40).label, "Fewer · 40%");
  assert.equal(R.describeWeight(100).label, "Normal");
  assert.equal(R.describeWeight(250).label, "More · 2.5×");
});

test("withDefaults sanitises stored rules", () => {
  const s = R.withDefaults({ rules: [{ type: "country", value: "india", weight: 999 }, { type: "bogus", value: "x" }, null] });
  assert.equal(s.rules.length, 1);
  assert.equal(s.rules[0].value, "IN");
  assert.equal(s.rules[0].weight, R.MAX_WEIGHT);
});

test("a country rule covers every city in that country", () => {
  for (const loc of ["Thrissur", "Belgaum", "Dharamshala", "Kochi", "Port Blair", "Vasai Virar"]) {
    assert.equal(decide({ handle: "a", location: loc }).hide, true, loc);
  }
});

test("a city anywhere in a multi-place location counts for its country", () => {
  assert.equal(decide({ handle: "a", location: "London | Mumbai" }).hide, true);
  assert.equal(decide({ handle: "a", location: "NYC / Bengaluru" }).hide, true);
});

test("a region label from X still falls back to the profile's city", () => {
  assert.equal(decide({ handle: "a", basedIn: "South Asia", location: "Pune" }).hide, true);
});

test("X's account country stays authoritative over a city in the bio", () => {
  assert.equal(decide({ handle: "a", basedIn: "Canada", location: "London | Mumbai" }).hide, false);
});

test("a city rule overrides its country rule in both directions", () => {
  const s = S({ rules: [
    { type: "country", value: "JP", weight: 100 },
    { type: "city", value: "Osaka", weight: 0 },
  ] });
  assert.equal(decide({ handle: "a", location: "Osaka" }, s).hide, true);
  assert.equal(decide({ handle: "b", location: "Tokyo" }, s).hide, false);
});

test("names that are also ordinary words don't count as cities", () => {
  for (const loc of ["Anand Kumar fan account", "Kota Kinabalu", "erode the system"]) {
    assert.equal(decide({ handle: "a", location: loc }).hide, false, loc);
  }
});

// ---------- keyword rules ----------
const kw = (value, weight, extra = []) => S({ rules: [{ type: "keyword", value, weight }, ...extra] });

test("a blocked keyword hides the post, whole words only, case and # ignored", () => {
  const s = kw("crypto", 0);
  assert.equal(decide({ handle: "a" }, s, { text: "New #Crypto drop!" }).hide, true);
  assert.equal(decide({ handle: "a" }, s, { text: "cryptography is fun" }).hide, false);
  assert.equal(decide({ handle: "a" }, s, { text: "nothing here" }).hide, false);
});

test("keyword phrases match as phrases", () => {
  const s = kw("crypto giveaway", 0);
  assert.equal(decide({ handle: "a" }, s, { text: "Huge CRYPTO giveaway today" }).hide, true);
  assert.equal(decide({ handle: "a" }, s, { text: "giveaway of crypto" }).hide, false);
});

test("keyword rules apply to followed accounts unless switched off", () => {
  const s = kw("spoilers", 0);
  assert.equal(decide({ handle: "a", following: true }, s, { text: "spoilers ahead" }).hide, true);
  const off = R.withDefaults({ ...s, keywordsApplyToFollowing: false });
  assert.equal(decide({ handle: "a", following: true }, off, { text: "spoilers ahead" }).hide, false);
});

test("keyword weights multiply place weights", () => {
  const s = kw("cricket", 200, [{ type: "country", value: "AU", weight: 50 }]);
  const d = decide({ handle: "a", basedIn: "Australia" }, s, { text: "cricket at the MCG" });
  assert.equal(d.weight, 100);
  // A blocked country stays blocked whatever the keyword says.
  const d2 = decide({ handle: "b", basedIn: "India" }, kw("cricket", 400, [{ type: "country", value: "IN", weight: 0 }]), { text: "cricket" });
  assert.equal(d2.hide, true);
});

test("a boosted keyword names itself as the reason", () => {
  const s = kw("rust", 300);
  const d = decide({ handle: "a", basedIn: "" }, s, { text: "learning Rust" });
  assert.equal(d.hide, false);
  assert.equal(d.weight, 300);
  assert.equal(d.reason, "“rust”");
});
