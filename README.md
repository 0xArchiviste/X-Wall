# X-Wall

**Filter your X (Twitter) feed by where accounts are based and what they post.** Block a country, city or keyword outright, or turn it up or down. A Chrome and Firefox extension with no servers, no tracking and no build step.

<p>
  <img src="docs/images/popup-dim-blue.jpg" alt="X-Wall popup in X's Dim theme with a blue accent, showing rules for India (Block), Bengaluru (Normal), Japan (More 2.5×), South Asia (Fewer 40%) and the keyword 'crypto giveaway' (Block)" width="320">
  &nbsp;
  <img src="docs/images/popup-light-pink.jpg" alt="The same popup in X's Light theme with a pink accent" width="320">
</p>

Out of the box it blocks accounts based in **India**, except accounts you follow. Change or remove that rule in the popup.

## What it does

- **Countries, cities, places, keywords.** One slider per rule: **Block**, **Fewer** (keep N% of posts), **Normal**, or **More** (up to 4×).
- **A country covers all its cities.** Blocking India also catches a bio that only says "Thrissur". A city rule overrides its country, so you can block a country but keep one city.
- **Uses X's own "Account based in" country**, read through your own session at a gentle pace. It falls back to profile location text (200+ Indian cities, every country, flags, phone prefixes).
- **Accounts you follow are exempt** from place rules.
- **Filters before X draws the feed**, so blocked posts never flash on screen. Hidden posts leave a one-line note with a **Show** button, or vanish completely.
- **Looks like X.** The popup takes X's Light / Dim / Lights out mode, your accent colour and X's font, or you can pin it to a mode.

## Install

The short version:

1. `git clone https://github.com/0xArchiviste/X-Wall "$env:USERPROFILE\X-Wall"`
2. **Chrome:** `chrome://extensions` → Developer mode → **Load unpacked** → the X-Wall folder.
3. **Firefox:** `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `manifest.json`, then allow it on x.com.

Firefox forgets temporary add-ons on restart. [docs/INSTALL.md](docs/INSTALL.md) has full steps, including a permanent Firefox install by signing your own private copy with Mozilla.

## Documentation

| | |
| --- | --- |
| [Install](docs/INSTALL.md) | Chrome and Firefox, updating, removing |
| [Using X-Wall](docs/USING.md) | Rules, how they combine, options, appearance, troubleshooting |
| [Architecture](docs/ARCHITECTURE.md) | How it works, storage, messages, what to fix when X changes |
| [Development](docs/DEVELOPMENT.md) | Layout, tests, previewing, design rules, releasing |
| [Changelog](CHANGELOG.md) | |

## Limits, honestly

- **No verified location exists.** "Account based in" is X's own guess (sometimes only a region like "South Asia"). Profile text is whatever people type.
- **It uses X's private web API** through your logged-in session, slowly and within X's rate limits. Automated use of those endpoints may be against X's terms; use it at your own discretion.
- **X changes things.** Renamed internal operations or page markup can break filtering until X-Wall is updated. [Architecture → When X changes](docs/ARCHITECTURE.md#when-x-changes) lists where to look.
- **"More" can't conjure posts.** It moves matching posts up within what X sends.

## Privacy

Everything stays in your browser (`storage.local`). The only network requests X-Wall makes go to x.com, as your own session would, and to X's font server (`abs.twimg.com`) for X's typeface in the popup.

## Design

The UI follows the design skills in [midas-touch](https://github.com/0xArchiviste/midas-touch). Colours come from X's own palette as semantic tokens. Any colour that would fail WCAG contrast is fixed by changing its lightness only, and every one of the 18 mode × accent themes is audited on each check (`npm run contrast`). Controls are native, with visible focus rings, undo for removals and reduced-motion support.

## License

[MIT](LICENSE)
