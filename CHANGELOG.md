# Changelog

## Unreleased

- **No rules by default.** New installs start empty instead of blocking India. Existing installs keep their rules.
- **Fix:** "More" no longer hides posts that match no rule. It used to thin everything else to raise the boosted share, which hid ordinary accounts with the note "checking where this account is based". "More" now only moves posts up.
- Popup: wider (420 px), shorter labels, details moved into ⓘ hover tips; rule names no longer clip; popup no longer collapses to a sliver; tidier Options list.

## 0.2.0 — 2026-12-12

- **Keyword rules.** Block, thin or boost words and phrases in posts (including long-form text and quoted posts). They multiply place weights and apply to followed accounts by default.
- **Popup matches X.** It reads X's display mode (Light / Dim / Lights out), accent colour and Chirp font from x.com, with a Match X / Light / Dim / Lights out switch. X's colours are kept unless they fail WCAG, in which case only their lightness changes.
- The in-feed note uses X's exact palette and font for each mode.
- Contrast audit covers all 18 mode × accent combinations.
- Docs: install guide for Chrome and Firefox, usage guide, architecture, development.

## 0.1.1

- **A country covers all its cities.** Every place a profile names counts ("London | Mumbai" matches both the UK and India).
- 211 Indian cities with old and new names. Town names that are also ordinary words ("Anand", "Erode") only match as the whole location.
- Popup labels show coverage ("Country and its cities", "City · overrides India").

## 0.1.0

- First release: block, thin or boost posts by country, city or location phrase, using X's "Account based in" with profile text as a fallback. Accounts you follow are exempt.
- Response-level filtering for For you, Following, replies and search, plus a fallback for posts already on screen.
- Popup built on the midas-touch design skills.
