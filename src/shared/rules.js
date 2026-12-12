// X-Wall rule engine: given what we know about a post's author, decide
// whether the post stays, and with what weight.
//
// Weights (per rule, 0–400):
//   0        block: never shown (unless you follow the author)
//   1–99     fewer: roughly that percentage of their posts is kept
//   100      neutral
//   101–400  more: their posts are promoted to the top of each batch and
//            every other post is thinned so their share of the feed grows by
//            weight/100.
//
// The keep/drop draw is a hash of the post id, so the same post gets the
// same answer on every reload: nothing flickers in and out.
(function (root, factory) {
  const geo = typeof module === "object" && module.exports ? require("./geo.js") : root.XWall.geo;
  const mod = factory(geo);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else (root.XWall = root.XWall || {}).rules = mod;
})(typeof globalThis !== "undefined" ? globalThis : this, function (geo) {
  "use strict";

  const NEUTRAL = 100;
  const MAX_WEIGHT = 400;

  const DEFAULT_SETTINGS = Object.freeze({
    version: 1,
    enabled: true,
    exemptFollowing: true,
    exemptRetweetsByFollowed: false,
    useAccountBasedIn: true,
    useProfileLocation: true,
    pendingPolicy: "show", // "show" | "hide" while an author's country is unknown
    hideStyle: "placeholder", // "placeholder" | "remove"
    promoteBoosted: true,
    keywordsApplyToFollowing: true,
    appearance: "x", // "x" (inherit X's display mode) | "light" | "dim" | "dark" // keyword rules ignore the "accounts I follow" exemption
    scopes: { home: true, following: true, replies: true, search: false },
    rules: [{ id: "default-in", type: "country", value: "IN", weight: 0, enabled: true }],
  });

  function withDefaults(s) {
    const base = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if (!s || typeof s !== "object") return base;
    const out = { ...base, ...s, scopes: { ...base.scopes, ...(s.scopes || {}) } };
    out.rules = Array.isArray(s.rules) ? s.rules.map(normalizeRule).filter(Boolean) : base.rules;
    return out;
  }

  function normalizeRule(r) {
    if (!r || typeof r !== "object") return null;
    const type = ["country", "city", "text", "keyword"].includes(r.type) ? r.type : null;
    const value = String(r.value || "").trim();
    if (!type || !value) return null;
    const weight = Math.max(0, Math.min(MAX_WEIGHT, Math.round(Number(r.weight))));
    return {
      id: String(r.id || `${type}:${value}`),
      type,
      value: type === "country" ? (geo.lookupCountry(value) || value.toUpperCase()) : value,
      weight: Number.isFinite(weight) ? weight : 0,
      enabled: r.enabled !== false,
    };
  }

  /**
   * Keyword matching: case- and accent-insensitive, whole words, phrases
   * allowed. "#IPL", "ipl" and "IPL!" all match the post text "Go #IPL!".
   */
  function keywordMatches(rule, text) {
    if (!text) return false;
    return geo.containsPhrase(text, [geo.normalize(rule.value)]);
  }

  /** "Block", "Fewer · 40%", "Normal", "More · 2×" */
  function describeWeight(w) {
    if (w <= 0) return { kind: "block", label: "Block" };
    if (w < NEUTRAL) return { kind: "fewer", label: `Fewer · ${w}%` };
    if (w === NEUTRAL) return { kind: "normal", label: "Normal" };
    const x = w / NEUTRAL;
    return { kind: "more", label: `More · ${Number.isInteger(x) ? x : x.toFixed(1)}×` };
  }

  /** FNV-1a → [0, 1). Stable per post id. */
  function unitHash(str) {
    let h = 0x811c9dc5;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0) / 4294967296;
  }

  /**
   * Work out where an author is, from the best evidence available.
   * user: { basedIn?: string|null|undefined, location?: string }
   *   basedIn === undefined → never looked up; "" or null → looked up, X had none.
   */
  function locate(user, settings) {
    // countries: every country the account counts as being in. X's account
    // country is authoritative and stands alone; otherwise every country the
    // profile mentions counts, directly or through one of its cities
    // ("London | Mumbai" is both GB and IN).
    const out = { country: null, countries: [], source: null, region: null, cities: [], basedInKnown: false };
    if (!user) return out;
    if (settings.useAccountBasedIn && user.basedIn !== undefined) {
      out.basedInKnown = true;
      const b = geo.parseBasedIn(user.basedIn);
      if (b.code) { out.country = b.code; out.source = "account"; }
      else if (b.region) out.region = b.region;
    }
    const loc = geo.parseLocation(user.location || "");
    out.cities = loc.cities;
    if (out.country) out.countries = [out.country];
    else if (settings.useProfileLocation && loc.country) {
      out.country = loc.country;
      out.countries = loc.countries;
      out.source = "profile";
    }
    return out;
  }

  function ruleMatches(rule, user, where) {
    if (!rule.enabled) return false;
    // A country rule covers every city in that country: cities resolve to
    // their country in geo.parseLocation, so they land in where.countries.
    if (rule.type === "country") return where.countries.includes(rule.value);
    if (rule.type === "city") return geo.containsPhrase(user.location || "", geo.cityAliases(rule.value));
    // text: a phrase in the profile location or in X's "based in" label
    // (handy for region labels such as "South Asia").
    const p = [geo.normalize(rule.value)];
    return geo.containsPhrase(user.location || "", p) || geo.containsPhrase(user.basedIn || "", p);
  }

  const SPECIFICITY = { city: 2, text: 2, country: 1 };

  /** Largest active weight: other posts are thinned against it. */
  function ceiling(settings) {
    let max = NEUTRAL;
    for (const r of settings.rules) if (r.enabled && r.weight > max) max = r.weight;
    return max;
  }

  /**
   * decide({ user, retweeter, postId, text, scope }, settings)
   * → { hide, weight, keepProbability, rule, keywords, where, pending, reason }
   *
   * Place rules give a base weight (most specific match wins, accounts you
   * follow are exempt). Keyword rules then multiply it: each matching keyword
   * scales by weight/100, and any blocked keyword blocks the post.
   */
  function decide(input, settings) {
    const { user, retweeter, postId, scope, text } = input;
    const keep = (extra) => ({ hide: false, weight: NEUTRAL, keepProbability: 1, rule: null, keywords: [], where: null, pending: false, reason: null, ...extra });

    if (!settings.enabled) return keep({ reason: "disabled" });
    if (scope && settings.scopes[scope] === false) return keep({ reason: "out-of-scope" });
    if (!user) return keep({ reason: "no-author" });

    const followed = settings.exemptFollowing && (user.following === true
      || (settings.exemptRetweetsByFollowed && retweeter && retweeter.following === true));

    const keywords = followed && !settings.keywordsApplyToFollowing ? []
      : settings.rules.filter(r => r.enabled && r.type === "keyword" && keywordMatches(r, text));

    let where = null, best = null, pending = false;
    if (!followed) {
      where = locate(user, settings);
      for (const rule of settings.rules) {
        if (rule.type === "keyword" || !ruleMatches(rule, user, where)) continue;
        if (!best
          || SPECIFICITY[rule.type] > SPECIFICITY[best.type]
          || (SPECIFICITY[rule.type] === SPECIFICITY[best.type] && rule.weight < best.weight)) best = rule;
      }
      const hasCountryRules = settings.rules.some(r => r.enabled && r.type === "country");
      // A profile-text guess can be overturned by X's account country, so the
      // author still needs a lookup unless a city/text rule settled it.
      pending = settings.useAccountBasedIn && hasCountryRules && !where.basedInKnown
        && !(best && best.type !== "country");
    }
    if (followed && !keywords.length) return keep({ reason: "following" });

    let weight = best ? best.weight : NEUTRAL;
    for (const k of keywords) weight = weight * k.weight / NEUTRAL;
    weight = Math.max(0, Math.min(MAX_WEIGHT, Math.round(weight)));

    // "More" only promotes boosted posts; it never hides posts that match no
    // rule (thinning bystanders hid ordinary accounts for no visible reason).
    const keepProbability = Math.min(1, weight / NEUTRAL);
    let hide;
    if (weight <= 0) hide = true;
    else if (keepProbability >= 1) hide = false;
    else hide = unitHash(postId || user.handle || "") >= keepProbability;

    if (!best && !keywords.length && pending && settings.pendingPolicy === "hide") hide = true;

    // Name whichever rule moved the weight furthest from normal.
    const movers = [...keywords, best].filter(Boolean);
    const primary = movers.sort((a, b) => Math.abs(Math.log((b.weight || 0.5) / NEUTRAL)) - Math.abs(Math.log((a.weight || 0.5) / NEUTRAL)))[0] || null;
    const reason = primary ? labelFor(primary) : pending ? "pending" : null;
    return { hide, weight, keepProbability, rule: best, keywords, where, pending, reason };
  }

  function labelFor(rule) {
    if (rule.type === "country") return geo.countryName(rule.value);
    if (rule.type === "keyword") return `“${rule.value}”`;
    return rule.value;
  }

  return { NEUTRAL, MAX_WEIGHT, DEFAULT_SETTINGS, withDefaults, normalizeRule, describeWeight, unitHash, locate, decide, ceiling, labelFor, keywordMatches };
});
