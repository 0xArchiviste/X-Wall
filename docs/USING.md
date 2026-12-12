# Using X-Wall

Everything is set from the popup: click the X-Wall icon in your browser toolbar.

## Rules

Each rule has a **slider** that sets how often its posts appear:

| Slider | Label | Effect |
| --- | --- | --- |
| Far left | **Block** | Never shown. |
| Left half | **Fewer · N%** | About N% of their posts are kept. |
| Middle | **Normal** | No effect (handy for exceptions; see below). |
| Right half | **More · N×** | Shown up to 4× as often. |

There are four kinds of rule:

| Type | Matches | Example |
| --- | --- | --- |
| **Country** | Accounts based in that country, **including every city in it** | India |
| **City** | Accounts whose profile location names that city (old names too) | Bengaluru (also "Bangalore", "BLR") |
| **Location** | Any phrase in the profile location, or in X's "based in" label | South Asia |
| **Keyword** | Words or phrases in the post itself | crypto giveaway |

### How rules combine

1. **Accounts you follow are exempt from place rules** (Country, City, Location). Keyword rules still apply to them unless you switch that off in Options.
2. **The most specific place rule wins.** A City or Location rule beats a Country rule. So:
   - *India: Block* + *Bengaluru: Normal* hides India except Bengaluru.
   - *Japan: Normal* + *Osaka: Block* hides only Osaka.
   - Two rules of the same kind that both match: the stricter one wins.
3. **Keywords multiply.** Each matching keyword scales the place weight by its own: *Australia: 50%* × *"cricket": 2×* = Normal. A **blocked** country or keyword always blocks.

### What "More" really does

X decides which posts it sends; X-Wall can't fetch extra ones. "More · 3×" therefore does two things:

- moves those posts to the top of each batch X sends, and
- thins out everything else to a third, so their share of your feed really triples.

A strong boost makes your feed noticeably shorter per scroll. That's expected.

### Which posts get thinned

"Fewer" and "More" choose posts by a hash of the post id, not at random. The same post gets the same answer every time, so nothing flickers when you reload or scroll back.

## Where it applies

Tick which feeds the rules act on: **For you**, **Following**, **Replies under posts** and **Search results**. On a post's own page, the post and its parents are never hidden; only the replies below are filtered. Profile pages are never filtered: if you open someone's profile, you see their posts.

## How X-Wall knows where someone is

1. **X's "Account based in"**: the country on a profile's *About this account* page. This is the one that counts. X-Wall looks it up through your own logged-in session, about one account every 1.6 seconds, newest posts first. It pauses whenever X signals a rate limit, and remembers each result for 30 days.
2. **Profile location text**, as a fallback: country names (including native ones like "Bharat" or "भारत"), states, over 200 Indian cities and major cities elsewhere, flag emoji and phone prefixes (+91). Every place a profile names counts: "London | Mumbai" counts as both the UK and India.

X's country always wins over the profile text. Someone based in Canada with "Mumbai" in their bio is treated as Canada.

While an account hasn't been looked up yet, its posts are **shown** by default. Options → "While an account's country is still unknown" can hide them until X answers instead.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| Always show accounts I follow | On | Followed accounts skip place rules. |
| Also show reposts by accounts I follow | Off | Also skip place rules when someone you follow reposts a blocked account. |
| Apply keyword rules to accounts I follow too | On | Off makes followed accounts skip keyword rules as well. |
| Look up "Account based in" | On | Off uses profile text only: no lookups, but much less accurate. |
| Use profile location text as a fallback | On | Off waits for X's country only. |
| Move "More" posts to the top of each batch | On | Off keeps X's order and only thins. |
| While an account's country is still unknown | Show | **Hide** is stricter but hides more while lookups catch up. |
| Hidden posts | One-line note | **Remove completely** leaves no trace in the feed. |

## Appearance

- **Match X** (default): the popup copies x.com's display mode (Light, Dim or Lights out), your accent colour and X's font. Change them in X under *Settings → Accessibility, display and languages → Display*, and the popup follows the next time you open x.com.
- **Light / Dim / Lights out**: pin the popup to one mode, still in your X accent.

Where one of X's own colours would be too faint to read on X-Wall's controls, it is darkened or lightened slightly; the hue never changes.

## Counts and cache

- The summary line counts posts hidden since you last reset, and accounts whose country X-Wall knows.
- **Recently hidden** lists the last few, with links to the profiles.
- **Forget locations** clears the location cache (do this after switching X accounts, since "following" is remembered per browser, not per X account). **Reset counts** clears the numbers. Both ask for a second click.

## Troubleshooting

**Nothing is hidden.**
- Check the **Filtering** switch at the top of the popup.
- Firefox: make sure X-Wall may run on x.com (see [Install → Firefox step 4](INSTALL.md#3a-quick-temporary-add-on)).
- Reload x.com after installing or updating; X-Wall must load before x.com's own code.
- Is the feed you're on ticked under **Where it applies**?
- Accounts you follow are exempt from place rules by design.

**The popup says X is limiting lookups.** X rate-limits its own API. X-Wall waits until the limit resets; meanwhile unknown accounts follow your "still unknown" option. Nothing to do.

**Someone obviously from a blocked country gets through.** Their X country may not be looked up yet (it will be), X may show only a region ("South Asia"; add a Location rule for it), or their profile names a town X-Wall's list doesn't know. Adding the town as a City rule, or the state as a Location rule, covers them.

**Someone you didn't expect is hidden.** Click **Show** on the note; it says which rule matched. Profile text is self-reported, so a bio like "Mumbai-born, now in Berlin" counts for India until X's own country arrives.

**It stopped working after an X update.** X renames its internal API and page structure from time to time. See [ARCHITECTURE.md → When X changes](ARCHITECTURE.md#when-x-changes), or open an issue.
