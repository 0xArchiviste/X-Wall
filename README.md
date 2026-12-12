# X-Wall

A Chrome and Firefox extension that filters your X (Twitter) feed by where accounts are based and what they post. Block a country, city or keyword outright, or turn it up or down.

The proof-of-concept default blocks every account based in **India** from your feeds unless you follow it.

## What it does

- **Block:** posts from a country, city or location phrase never reach your timeline.
- **Fewer:** keep roughly N% of their posts (1–99%).
- **More:** boost a place up to 4×. Its posts move to the top of each batch and other posts are thinned, so its share of your feed really grows.
- **A country covers all its cities.** Blocking India also catches profiles that only say "Thrissur" or "Belgaum". A city rule overrides its country's rule, so you can block a country but keep one city, or the reverse.
- **Keywords.** Block or boost words and phrases in the post itself (its long-form text and any quoted post count too). Matching is whole-word and ignores case and `#`, so `ipl` catches "#IPL". Keyword weights multiply place weights: "cricket ×2" on an account you see at 50% comes out Normal, and a blocked country stays blocked. Keyword rules also apply to accounts you follow (switchable in Options).
- **Accounts you follow are always shown**, wherever they are (place rules only).
- **Looks like X.** The popup takes X's display mode (Light, Dim, Lights out), your X accent colour and X's Chirp font from x.com. You can pin it to Light, Dim or Lights out instead. The note left in place of a hidden post matches x.com too.
- Works on the For you and Following feeds, replies under posts and (optionally) search.

Hidden posts leave a one-line note with a **Show** button, or you can remove them completely.

## How it decides where an account is

1. **X's "Account based in"** (the country on a profile's *About this account* page). This is the strong signal. X-Wall reads it through your own logged-in session, one account at a time, and backs off whenever X's rate-limit headers say so. Results are cached locally for 30 days.
2. **Profile location text** as a fallback ("Mumbai", "🇮🇳", "Bharat", "+91…"), matched against a built-in gazetteer: every country, all Indian states, over 200 Indian cities (old and new names) and the major metros of about 20 other countries. Every place a profile names counts, so "London | Mumbai" matches both UK and India rules. It is self-reported and noisy, so X's country overrides it once known.

While an account is still being looked up its posts are shown by default. You can switch that to "hide until known".

## Install (unpacked)

**Chrome / Edge / Brave** (MV3, Chrome 111+)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and pick this folder.

**Firefox** (128+)

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…** and pick `manifest.json`.
3. If Firefox asks, allow the extension on x.com (*Extensions → X-Wall → Permissions*).

Then reload x.com.

## How it works

```
x.com page (MAIN world)                         extension (isolated world)
┌──────────────────────────────────────────┐    ┌─────────────────────────┐
│ src/page/hook.js                         │    │ src/content/bridge.js   │
│  • wraps fetch + XHR                     │◄──►│  storage ⇄ page relay   │
│  • rewrites HomeTimeline / TweetDetail…  │ pm │                         │
│  • AboutAccountQuery resolver (queued)   │    └────────────┬────────────┘
│  • hides already-rendered posts          │                 │ storage.local
│ src/shared/{geo,rules,timeline}.js       │    ┌────────────┴────────────┐
└──────────────────────────────────────────┘    │ popup/  (rules UI)      │
                                                └─────────────────────────┘
```

- **Response layer.** Timeline GraphQL responses are rewritten before React sees them, so blocked posts never flash on screen, and "More" posts can be reordered.
- **DOM layer.** An author whose country arrives after their post rendered is hidden (or revealed) in place.
- **Deterministic thinning.** The keep/drop draw for "Fewer" and "More" is a hash of the post id, so reloading never flickers posts in and out.

## Limits

- X has no verified-location API. "Account based in" comes from X's own signals (it can show a region such as "South Asia" instead of a country). Use a **Location text** rule for those.
- Lookups go through X's internal web API with your session. They are slow on purpose (about one every 1.6 s, with full back-off on rate limits), but automated use of X's private endpoints may be against X's terms. Use at your own discretion.
- X renames GraphQL operations and fields from time to time. X-Wall learns operation ids from X's own traffic and bundle, and reads both the old and new user schemas, but a large X change can break it until it is updated.
- City rules match profile text only: X does not expose cities. A country covers the cities the gazetteer knows. A town it doesn't know still counts when the profile also names its state or country.
- The follow state is cached per browser profile, not per X account. Clear it with **Forget locations** after switching accounts.

## Privacy

Nothing leaves your browser except requests to x.com that your own session could make anyway. Settings, the location cache and counts live in `storage.local`. To show X's font, the popup loads Chirp from X's own CDN (`abs.twimg.com`), the same files x.com loads. Only `https://abs.twimg.com/` font URLs are accepted.

## Development

```sh
npm run check    # unit tests + contrast audit + manifest check
npm run icons    # re-render icons/ from scripts/make-icons.mjs
node scripts/preview.mjs 5391   # popup with demo data: http://localhost:5391/popup/popup.html?mode=dim&accent=%23f91880
```

No dependencies or build step: the shared modules are plain UMD scripts loaded by the page, the popup and Node tests alike.

### Design

The popup and in-feed note follow the design skills in [midas-touch](https://github.com/0xArchiviste/midas-touch) (`better-colors`, `better-ui`, `better-typography`, `better-layout`, `better-accessibility`, and the `design-taste-frontend` tells list):

- **Colour comes from X.** `src/shared/theme.js` holds X's three display modes and six accents as primitives and maps them to semantic role tokens. The popup applies them at runtime (`popup/theme-boot.js` restores the last theme before first paint, so a dark X never flashes a white popup).
- **Contrast is enforced, not hoped for.** Where one of X's own values misses WCAG on the surface X-Wall puts it on, `color.ensureContrast` moves its oklch lightness (never hue) just far enough: for example, X's blue becomes `#0391e6` for focus rings on white, and its yellow becomes `#ae8400`. `scripts/check-contrast.mjs` audits all 18 mode × accent builds plus the in-feed note (279 pairs).
- **X's patterns.** Ink-on-paper primary button, fully round buttons, 16 px cards with concentric 12 px rows, Chirp type.
- Shadow-as-border surfaces, `scale(0.96)` press feedback, 150 ms transitions on named properties, no transitions on first paint or theme switches, and nothing animated under `prefers-reduced-motion`.
- Native controls throughout (range, checkbox-as-switch, radio segmented controls), visible `:focus-visible` rings in your accent, and state carried in words, not colour alone.
- Destructive actions have undo (rules) or a two-step confirm (reset buttons).

## License

MIT
