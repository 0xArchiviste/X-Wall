// X-Wall timeline transform: rewrites X's GraphQL timeline payloads before
// the web app renders them. Blocked or thinned posts never reach the page;
// boosted posts are moved to the top of their batch.
//
// Pure: everything stateful comes in through `ctx`.
(function (root, factory) {
  const mod = factory();
  if (typeof module === "object" && module.exports) module.exports = mod;
  else (root.XWall = root.XWall || {}).timeline = mod;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // GraphQL operation → feed scope.
  const OPERATIONS = {
    HomeTimeline: "home",
    HomeLatestTimeline: "following",
    TweetDetail: "replies",
    SearchTimeline: "search",
  };

  function operationFromUrl(url) {
    const m = /\/i\/api\/graphql\/[^/]+\/([A-Za-z]+)/.exec(String(url || ""));
    return m ? m[1] : null;
  }

  const bool = (...vals) => vals.find(v => typeof v === "boolean");

  /** Normalize a GraphQL User result across X's old and new schemas. */
  function userFromResult(r) {
    if (!r || typeof r !== "object" || r.__typename === "UserUnavailable") return null;
    const legacy = r.legacy || {};
    const screenName = (r.core && r.core.screen_name) || legacy.screen_name;
    if (!screenName) return null;
    const location = r.location && typeof r.location === "object" && typeof r.location.location === "string"
      ? r.location.location
      : typeof legacy.location === "string" ? legacy.location : undefined;
    const about = r.about_profile || r.aboutProfile;
    const basedIn = about && (about.account_based_in ?? about.accountBasedIn);
    return {
      handle: screenName.toLowerCase(),
      screenName,
      id: r.rest_id || null,
      location,
      following: bool(r.relationship_perspectives && r.relationship_perspectives.following, legacy.following),
      basedIn: typeof basedIn === "string" ? basedIn : undefined,
    };
  }

  function unwrapTweet(t) {
    if (!t || typeof t !== "object") return null;
    if (t.__typename === "TweetWithVisibilityResults") return t.tweet || null;
    if (t.__typename === "TweetTombstone" || t.__typename === "TweetUnavailable") return null;
    return t.legacy || t.core ? t : null;
  }

  /** Full post text: long-form "note" text when present, plus any quoted post. */
  function textOf(t, depth = 0) {
    if (!t) return "";
    const note = t.note_tweet && t.note_tweet.note_tweet_results && t.note_tweet.note_tweet_results.result;
    let text = (note && note.text) || (t.legacy && t.legacy.full_text) || "";
    const quoted = depth === 0 && unwrapTweet(t.quoted_status_result && t.quoted_status_result.result);
    if (quoted) text += "\n" + textOf(quoted, 1);
    return text;
  }

  /** { author, retweeter, postId, text } for a TimelineTweet item, or null. */
  function postFromItem(itemContent) {
    if (!itemContent || itemContent.itemType !== "TimelineTweet") return null;
    if (itemContent.promotedMetadata) return null; // ads are X's business, not ours
    const tweet = unwrapTweet(itemContent.tweet_results && itemContent.tweet_results.result);
    if (!tweet) return null;
    const author = userFromResult(tweet.core && tweet.core.user_results && tweet.core.user_results.result);
    const original = unwrapTweet(tweet.legacy && tweet.legacy.retweeted_status_result && tweet.legacy.retweeted_status_result.result);
    if (original) {
      return {
        author: userFromResult(original.core && original.core.user_results && original.core.user_results.result),
        retweeter: author,
        postId: original.rest_id || tweet.rest_id,
        text: textOf(original),
      };
    }
    return { author, retweeter: null, postId: tweet.rest_id, text: textOf(tweet) };
  }

  /** Visit every User object in a payload (any operation) so we learn
   *  locations and follow state for free as the user browses. */
  function harvestUsers(node, visit, depth = 0) {
    if (!node || typeof node !== "object" || depth > 60) return;
    if (Array.isArray(node)) {
      for (const v of node) harvestUsers(v, visit, depth + 1);
      return;
    }
    if (node.__typename === "User") {
      const u = userFromResult(node);
      if (u) visit(u);
    }
    for (const k in node) {
      const v = node[k];
      if (v && typeof v === "object") harvestUsers(v, visit, depth + 1);
    }
  }

  function findInstructions(node, out = [], depth = 0) {
    if (!node || typeof node !== "object" || depth > 12) return out;
    if (Array.isArray(node.instructions)) out.push(node.instructions);
    for (const k in node) {
      const v = node[k];
      if (v && typeof v === "object" && !Array.isArray(v)) findInstructions(v, out, depth + 1);
    }
    return out;
  }

  function compareSortIndex(a, b) {
    // sortIndex is a numeric string wider than 2^53: compare by length, then lexically.
    const x = String(a || ""), y = String(b || "");
    return x.length - y.length || (x < y ? -1 : x > y ? 1 : 0);
  }

  function entryType(content) {
    return content && (content.entryType || content.__typename);
  }

  /**
   * Filter a list of timeline entries in place-order.
   * ctx.decide(post, scope) → decision; ctx.onDecision(decision, post).
   */
  function filterEntries(entries, scope, ctx) {
    const kept = [];
    const ranked = []; // kept single-post entries with their weight
    for (const entry of entries) {
      const content = entry && entry.content;
      const type = entryType(content);
      if (type === "TimelineTimelineItem") {
        const post = postFromItem(content.itemContent);
        // On a post page the top-level items are the focal post and its
        // parents; only the reply modules below are filtered.
        if (!post || scope === "replies") { kept.push(entry); continue; }
        const d = ctx.decide(post, scope);
        ctx.onDecision && ctx.onDecision(d, post);
        if (d.hide) continue;
        kept.push(entry);
        ranked.push({ entry, weight: d.weight, slot: kept.length - 1 });
      } else if (type === "TimelineTimelineModule" && Array.isArray(content.items)) {
        let posts = 0, dropped = 0;
        content.items = content.items.filter(it => {
          const post = postFromItem(it && it.item && it.item.itemContent);
          if (!post) return true;
          posts++;
          const d = ctx.decide(post, scope);
          ctx.onDecision && ctx.onDecision(d, post);
          if (d.hide) dropped++;
          return !d.hide;
        });
        if (posts > 0 && dropped === posts) continue;
        kept.push(entry);
      } else {
        kept.push(entry);
      }
    }

    if (ctx.promote && ranked.some(r => r.weight > 100)) {
      const slots = ranked.map(r => r.slot);
      const indexes = ranked.map(r => r.entry.sortIndex).sort(compareSortIndex).reverse();
      const order = ranked.slice().sort((a, b) => b.weight - a.weight); // stable
      order.forEach((r, i) => {
        kept[slots[i]] = r.entry;
        if (indexes[i] !== undefined) r.entry.sortIndex = indexes[i];
      });
    }
    return kept;
  }

  /**
   * Rewrite a parsed GraphQL payload. Returns true when it changed.
   * ctx: { decide, onDecision?, onUser?, promote? }
   */
  function transform(payload, operation, ctx) {
    if (!payload || typeof payload !== "object") return false;
    if (ctx.onUser) harvestUsers(payload.data, ctx.onUser);
    const scope = OPERATIONS[operation];
    if (!scope) return false;
    let changed = false;
    for (const instructions of findInstructions(payload.data)) {
      for (const ins of instructions) {
        if (!ins || typeof ins !== "object") continue;
        if (ins.type === "TimelineAddEntries" && Array.isArray(ins.entries)) {
          const before = ins.entries.map(e => e.entryId + (e.sortIndex || "")).join();
          ins.entries = filterEntries(ins.entries, scope, ctx);
          if (ins.entries.map(e => e.entryId + (e.sortIndex || "")).join() !== before) changed = true;
        } else if (ins.type === "TimelineAddToModule" && Array.isArray(ins.moduleItems)) {
          const n = ins.moduleItems.length;
          ins.moduleItems = ins.moduleItems.filter(it => {
            const post = postFromItem(it && it.item && it.item.itemContent);
            if (!post) return true;
            const d = ctx.decide(post, scope);
            ctx.onDecision && ctx.onDecision(d, post);
            return !d.hide;
          });
          if (ins.moduleItems.length !== n) changed = true;
        }
      }
    }
    return changed;
  }

  return { OPERATIONS, operationFromUrl, userFromResult, postFromItem, textOf, harvestUsers, transform, compareSortIndex };
});
