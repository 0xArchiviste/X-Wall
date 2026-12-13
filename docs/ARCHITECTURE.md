# Architecture

X-Wall is a Manifest V3 extension with no background script, no build step and no dependencies. The same source runs in Chrome and Firefox.

```
                x.com tab
┌──────────────────────────────────────────────┐        ┌──────────────────────────┐
│ MAIN world (page's own JS context)           │        │ popup/                   │
│                                              │        │  popup.html / popup.js   │
│  src/shared/geo.js       gazetteer           │        │  theme-boot.js           │
│  src/shared/rules.js     decision engine     │        │  uses geo, rules, color, │
│  src/shared/timeline.js  payload rewriter    │        │  theme from src/shared   │
│  src/shared/color.js     colour maths        │        └────────────┬─────────────┘
│  src/shared/theme.js     X palettes → tokens │                     │
│  src/page/hook.js        fetch/XHR hooks,    │                     │ storage.local
│                          resolver, DOM layer │                     │ (+ onChanged)
│            ▲  window.postMessage  ▼          │                     │
│ ISOLATED world (extension context)           │                     │
│  src/content/bridge.js   storage ⇄ page relay├─────────────────────┘
│  src/content/feed.css    in-feed note styles │
└──────────────────────────────────────────────┘
```

**Why the page world?** Only code in the page's own JavaScript context can wrap `window.fetch` and `XMLHttpRequest` before x.com uses them. Code there can't touch extension storage, so `bridge.js` relays between the two over `window.postMessage`.

## Request flow

1. x.com requests a timeline, e.g. `GET /i/api/graphql/<id>/HomeTimeline`.
2. `hook.js` sees the response before x.com's code does:
   - **fetch:** the wrapped `fetch` reads a clone, rewrites it and returns a new `Response`.
   - **XHR:** the `responseText` / `response` getters on `XMLHttpRequest.prototype` are wrapped; the rewrite is computed once per request and cached.
3. `timeline.transform()`:
   - collects every `User` object in the payload into the cache (location text, follow state, `about_profile.account_based_in` when present);
   - for `TimelineAddEntries` / `TimelineAddToModule` instructions, asks `rules.decide()` about each post (author, reposter, post id, text) and drops hidden ones;
   - when any kept post has weight > 100, swaps the `sortIndex` values so boosted posts sort first.
4. Authors whose country isn't known yet are queued for lookup (step 5). Meanwhile their posts follow the "Location unknown" option.
5. The **resolver** calls `GET /i/api/graphql/<id>/AboutAccountQuery?variables={"screenName":…}` with the user's own cookies and CSRF token: one request at a time, at least 1.6 s apart, newest first. On HTTP 429, or when `x-rate-limit-remaining` reaches 1, it waits until `x-rate-limit-reset`.
6. The **DOM layer** (a `MutationObserver`, batched per animation frame) re-checks posts already on screen. It hides or reveals them when a lookup lands or settings change.

Operations filtered: `HomeTimeline` (For you), `HomeLatestTimeline` (Following), `TweetDetail` (replies), `SearchTimeline` (search). Every other GraphQL response is only harvested for user data.

## Decision engine (`src/shared/rules.js`)

`decide({ user, retweeter, postId, text, scope }, settings)` returns `{ hide, weight, keepProbability, rule, keywords, where, pending, reason }`.

1. Off switch and per-feed scope.
2. **Follow exemption:** followed authors (and optionally reposts by followed accounts) skip place rules.
3. **Locate** the author:
   - X's account country, if known, is the only country;
   - otherwise every country the profile text names, directly or through a city (`geo.parseLocation`).
4. **Place rule:** most specific match wins (City/Location > Country); ties go to the lower weight.
5. **Keywords:** weight × Π(keyword weight / 100), clamped to 0–400.
6. **Keep probability** = min(1, weight / 100): only rules below Normal hide anything; "More" just promotes. The post is kept when `FNV-1a(postId) / 2³² < keepProbability`, which is deterministic per post.
7. `pending` is set when a country rule exists and X's country for this author hasn't been fetched.

## Storage (`storage.local`)

| Key | Written by | Shape |
| --- | --- | --- |
| `xwallSettings` | popup | `{ enabled, rules[], scopes{}, exemptFollowing, …, appearance }`. `rules.withDefaults()` validates it on every read. |
| `xwallUsers` | bridge | `{ [handle]: { l: location, f: following, b: basedIn, bt: lookedUpAt, t: lastSeen } }`. Capped at 20,000 entries; entries unseen for 30 days are dropped. |
| `xwallStats` | bridge | `{ since, total, byReason{}, recent[] }` |
| `xwallStatus` | bridge | `{ rateLimitedUntil }` |
| `xwallLook` | bridge | `{ mode, accent, fontFamily, faces[], at }`: X's look as last seen |

The popup also caches its built theme in its own `localStorage` (`xwallTheme`) so `theme-boot.js` can apply it before first paint.

## Page ⇄ bridge messages

All messages are `{ channel: "xwall", dir, type, payload }`, posted to `location.origin`, and accepted only when `event.source === window`.

| Direction | Type | Payload |
| --- | --- | --- |
| page → bridge | `hello` | asks for `init` (covers either script loading first) |
| bridge → page | `init`, `settings` | `{ settings, users? }` |
| bridge → page | `users-cleared` | after Forget locations |
| page → bridge | `users` | changed cache entries, batched every 3 s |
| page → bridge | `stats` | `{ delta{reason: n}, recent[] }`, every 3 s |
| page → bridge | `status` | `{ rateLimitedUntil }` |
| page → bridge | `look` | `{ mode, accent, fontFamily, faces[] }` when it changes |

The bridge treats page messages as untrusted: handles are validated, and the popup only accepts font URLs of the form `url("https://abs.twimg.com/…")`.

## Theme pipeline

```
x.com page ──► hook.syncLook(): body background → mode (light/dim/dark)
                                post links / tab underline → accent (snapped to X's six)
                                @font-face rules → Chirp URLs
           ──► bridge ──► storage `xwallLook`
popup ──► theme.build(mode, accent) → semantic tokens → inline CSS custom properties
```

`theme.build()` starts from X's own palette for the mode. It passes every foreground through `color.ensureContrast()`, which moves oklch lightness, never hue, until the pair meets WCAG (4.5:1 text, 3:1 controls). `scripts/check-contrast.mjs` verifies all 18 mode × accent combinations.

## When X changes

X ships often. When something breaks, check in this order:

| Symptom | Likely cause | Where to fix |
| --- | --- | --- |
| Nothing filtered, no errors | Timeline operation renamed | `OPERATIONS` in `src/shared/timeline.js` |
| Nothing filtered, posts render | Payload shape changed (`tweet_results`, `core.user_results`, `legacy`) | `postFromItem`, `userFromResult` in `timeline.js` |
| "accounts located" never grows | `AboutAccountQuery` renamed, or its id rotated beyond the fallbacks | `lookup()` and `FALLBACK_ABOUT_IDS` in `src/page/hook.js`. Ids are also learned from x.com's own traffic and JS bundle. |
| Late hides don't happen | `data-testid` changed (`tweet`, `User-Name`, `tweetText`, `cellInnerDiv`, `socialContext`) | DOM layer in `hook.js` |
| Popup ignores X's theme | Accent or font sampling selectors changed | `sampleAccent()`, `fontFaces()` in `hook.js` |

Capture a fresh response from the browser's Network panel, add it as a fixture in `test/timeline.test.js`, and fix until the test passes.
