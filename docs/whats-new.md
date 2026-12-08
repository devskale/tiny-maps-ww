# What's new after an update

After an update that brings something big, a returning visitor sees once a small note at the top of the map,
"Neu in dieser Version" ("New in this version"). A tap opens a sheet with the big new things first and the smaller
ones under "Außerdem neu". Everything smaller stays quiet: "Was ist neu" in the settings lists the recent days. The
design is in Bogen, file "tiny vienna", page "Neu in dieser Version".

## Writing the highlights

The lines are written by hand in [CHANGELOG.md](../CHANGELOG.md), not taken from commits or from the changelog's own
lines. Right under a day's heading, an HTML comment whose first word is `highlights` (hidden on GitHub and left out
of the release notes by `.github/workflows/release.yml`):

```
## 2026-12-08

<!-- highlights
big de: Zagreb und Krefeld: Straßenbahnen und Busse fahren live auf der Karte
    en: Zagreb and Krefeld: trams and buses move live on the map
de: Miniatur malt Flüsse, Seen und das Meer in ruhigem Blau
en: Miniatur paints rivers, lakes and the sea in a calm blue
-->
```

- Three to six lines a day, each a `de:` line followed by its `en:` line, one line each, no full stop at the end.
  Written for visitors: what they see or can do, no file names, no commit language.
- `big` before `de:` marks one of the day's one or two big things. Only those bring the pill; a day without one is
  listed under "Was ist neu" and nowhere else. Fixes are never big.
- New lines of a day go at the top of its block. The page remembers how many of the newest day's lines a visitor has
  seen, so a line added later is new for them; rewording a line that is out already shows nothing again.
- Other languages than German and English read the English lines (the note's own words are in all 53 languages).
- A day without a block is left out. At most eight lines of a day are kept, and the newest seven days with a block.

## Building the file

`python3 -I scripts/whatsnew.py` reads CHANGELOG.md and writes `site/data/whats-new.json`; `scripts/deploy.sh` runs it
before `stamp.py`. The file depends on CHANGELOG.md alone (the day dates are the versions it is compared by, no build
stamp in it), so it is in the repository and a deploy that changes no highlight leaves it as it is. `stamp.py` leaves
it out of the data's version, and the page asks for it with the code's stamp (`?v=` of the deploy): a new highlight
does not send every visitor's map data to be downloaded again. A block it cannot read is named on stderr and left
out; the deploy goes on. `node scripts/test_whatsnew.mjs` checks the rules below, that the file matches CHANGELOG.md
and that the note's words are in every language. After changing a block, run `python3 -I scripts/whatsnew.py` and
commit `site/data/whats-new.json` with CHANGELOG.md (else the deploy leaves it changed, and a local server shows the
old lines).

## When the pill comes

`site/neu.mjs`, loaded three seconds after the map has started:

- Never on a first visit: a device that has none of the map's settings and no service worker from an earlier visit
  counts every line as seen. A device that was here before the note existed (other settings, no entry of its own)
  gets the newest day only.
- Only when a line marked big is new for this device. Several updates since its last visit: every new line, the big
  ones first, newest first, at most eight. Only small lines new: no pill, they count as seen.
- Never while navigating, riding or flying along, with a question open or beside the update pill ("Neue Version
  da"): it waits and looks again every 20 seconds. Hidden too while the search is open, the planner on a computer or
  the legend on a phone.
- Never twice: the device's entry is written once the pill is on the screen (where the search, the planner or the
  legend hides its place, it waits). The pill goes with a tap, when a navigation, a ride or a flight begins, when
  the update pill comes, or after two minutes on the screen; a question or a menu over it only makes it wait.
- The switch "Hinweis auf große Neuerungen" in the settings (group "Karte") turns it off; the lines still count as
  seen, so switching it on again brings no pile of old ones. "Was ist neu" under it opens the recent days at any time.

The pill is a button in the update pill's place and look. The sheet is a dialog in the notices' look (`.legal-ask`,
the notice before the first navigation): a sheet from below on a phone, a dialog in the middle on a computer, with the
largest text size zoomed as they are. It is a top sheet (`site/sheet.mjs`, docs/sheets.md): it takes the focus to its
OK button, keeps Tab inside on a phone, and Esc, the back step, a tap outside or OK close it with the focus back on
what opened it (the pill, which then goes and leaves the focus on the map; or the settings row).

## What the device keeps

One entry in the browser's localStorage, `tv-neu`, for example `{"d":"2026-12-08","n":6}`: the newest day of
highlights seen and how many of its lines, and `"off":1` when the note is switched off. Nothing is sent anywhere. In
the privacy pages it belongs to the settings the map keeps on the device ("welche Neuerungen dir schon gezeigt
wurden").
