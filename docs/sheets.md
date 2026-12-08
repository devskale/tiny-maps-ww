# Sheets: one behaviour for every card, list and dialog

Every surface that lies over the map (a place's card, the route planner, the settings, "Stimmt etwas nicht?", the
share menu ...) is a sheet of one system: `site/sheet.mjs` moves it and knows which one is on top, `site/sheet.css`
holds what they share. The design is in Bogen, file "tiny vienna", page "Karten-System" (the motion's first spec:
page "Sheets motion").

## What a sheet does

On a phone (up to 640 px wide):

- It comes from below and stands on the bottom edge, or on the keyboard while one is up.
- **Stops.** peek (its head only), half (62 % of the screen), full (to 70 px under the top, `--sheet-full`). A
  surface names the stops it has; a sheet with one stop is as tall as its content, at most full.
- **The finger.** The grip and the head always move the sheet. The body moves it once its content is at its top; a
  finger going up grows the sheet while it has a taller stop, and at the tallest stop the content scrolls. A text
  field never starts a drag.
- **Letting go.** It glides to the stop nearest to where 100 ms of the finger's speed would carry it. A flick faster
  than 0.45 px/ms goes to the next stop in its direction, and the glide starts at the finger's speed. Below the
  lowest stop is "closed".
- **Past the top** it gives at most 28 px and springs back.
- **Motion.** Only `translate`, as Web Animations timed by the clock (60 and 120 Hz alike), curve
  `cubic-bezier(.32, .72, 0, 1)`, 260 to 500 ms by distance, 180 to 500 ms after a flick. `will-change` only while a
  finger moves it. Reduced motion: every stop at once; the finger still moves the sheet.
- **New content** slides the sheet up by what came, or down by what went, once.
- **Loading in place** (`sheet.loading(true)` ... `loading(false)`): the height is locked, after 250 ms the parts
  marked `data-dims` go to 45 % and a `.sheet-spin` turns, `aria-busy` is set. When the new content stands, the lock
  goes and the sheet makes one glide to its height. Never hide the old content first and show the new one later:
  that is the sheet closing and opening.
- **The keyboard.** `bottom: var(--kb)`; `--kb` and `body.kb-up` come from app.js: the visual viewport's shortfall
  (Safari, the home-screen app, Android Chrome), or in the iOS app its reported height (apps/ios bridge.js,
  `html[data-kb-native]`, `data-kb-h`) less what the layout viewport itself gave up, whichever is more; `--kb-top` is
  how far the browser panned the page to show a field. A zoomed sheet (the settings' larger text, `--tz`) divides
  these by its zoom. When the keyboard comes, goes or changes height (`kbchange` on document) a sheet takes its new
  room at once, without a glide (a glide put its foot under the keyboard for a moment), and the field with the focus
  is scrolled into view inside the sheet's body, or inside the sheet when it scrolls as a whole (the planner). The
  planner's height with the keyboard up, half or full, is the room between the status bar and the keyboard: its
  fields, suggestions and the voice panel stay on screen (`test_sheets.mjs`, "trip-keyboard"). The page itself
  never scrolls.

On a computer the same parts are a floating panel without stops. A panel with `drag: true` can be moved by its head
and stays inside the window until it closes. (The place's card has its own, older moving and remembers its place.)

Everywhere:

- **Esc** and **the back step** (the browser's back button, Android's back gesture) close the sheet on top, then the
  next one. One step of the browser's history stands for "a sheet is open"; the address (the map's place, the route)
  is kept as it is.
- **A tap outside** closes a sheet that asks for it (`outside: true`).
- **On top.** A sheet is `base` (beside the map: a card, the planner, the settings, a list) or `top` (a question, the
  report, the share menu). A top sheet gets a scrim on a phone (nothing under it takes the tap), `aria-modal`, the
  focus, Tab kept inside, and gives the focus back to the button that opened it.
- A question asked in the browser's own `<dialog>` keeps Esc to itself.

## Parts

```html
<section class="card sheet" hidden>
  <header class="card-head sheet-head">...</header>   <!-- with the grip above it: the handle -->
  <div class="card-body sheet-body">...</div>          <!-- the only part that scrolls -->
  <div class="card-foot sheet-foot">...</div>          <!-- its action: a row of its own, nothing passes below it -->
</section>
```

A sheet is opened and closed by its `hidden` attribute, as before: the engine watches it and slides the sheet in and
out. Add `sheet-grip` for the shared grip where a surface draws none.

## API (`site/sheet.mjs`)

```js
const s = makeSheet(el, {
  states: ["full", "half", "peek"],   // tallest first; default ["open"]: as tall as its content
  get: () => "half", set: (st) => {}, // the surface keeps its state (classes); not needed for one stop
  close: (why) => {},                 // closes it: "esc", "back", "outside", or a swipe
  kind: "base" | "top", rank: 0,      // top: over everything, with a scrim; the higher rank is on top
  outside: false,                     // a tap outside closes it
  opener: () => button,               // gets aria-expanded and the focus back
  head: ".sheet-head", foot: ".sheet-foot", scrollers: ".sheet-body",
  drag: false,                        // a computer: moved by its head
  fixed: false,                       // the surface animates its own height changes (the settings' folds)
  esc: true, back: true, scrim: true,
  address: () => "/impressum",        // a path of its own for the address while it is open (or null)
});
s.go("full"); s.loading(true); s.change(() => { /* content that gets shorter */ }); s.dismiss("x"); s.forget();
s.readdress();                        // its address changed while open (another page in it): the same step, new path
```

**A sheet with an address.** While a sheet with `address` is open, the address bar shows its path in place of the
map's (`/impressum#map=...`): the ?query and the #part stay the map's, as the page keeps reading and writing them. Its
step in the history carries that path, so back closes the sheet and the bar shows the map's address again; forward to
that step later shows the map's address, not the sheet's. What the page writes with `history.replaceState` while it is
open goes to the map's address (`/wien` stays `/wien` underneath); `sheets.mapPath()` is the map's path for whatever
builds a link from it (sharing, the favourites' link).

`sheets.top()`, `sheets.open`, `sheets.all` and the `sheetchange` event on `document` say what is open. Modules that
are loaded later (report, charging, voice search, "In der Nähe") get `makeSheet` from app.js in their setup: importing
`sheet.mjs` themselves would make a second copy with its own list of sheets.

## Every surface

| Surface | Kind | Stops | Closes by | Notes |
|---|---|---|---|---|
| Place, stop, charger, vehicle, aircraft card (`#card`) | base, rank 1 | peek, half, full | swipe, X, Esc, back, a tap on the free map | head, body, foot; while riding along full ends under the next stop's sign |
| Route planner (`#trip`) | base | half, full | swipe, X, Esc, back | stands on the keyboard; asks again in place (`tripBusy`) |
| Settings (`#settings`) | base | one | swipe, X, Esc, back, tap outside | folds animate themselves (`fixed`); moved by its head on a computer |
| Stimmt etwas nicht? (`#report`, report.mjs) | top | one | swipe, X, Esc, back, tap outside | head, body, foot; stands on the keyboard |
| Share menu (`#shareMenu`) | top | one | swipe, X, Esc, back, tap outside | |
| Mitnehmen und sichern (`#favTake`) | top | one | swipe, X, Esc, back, tap outside | |
| Navigation from a link (`#navTake`) | top | one | swipe, Esc, back (as its second button), its buttons | |
| Ride question in the app (`#rideExplain`) | top | one | swipe, Esc, back (unanswered), its buttons | |
| Notice before the first navigation (`#navNotice`) | top | one | swipe, Esc, back (= Abbrechen: no navigation), its buttons | once per device; "Verstanden" starts the navigation (`tv-nav-ok`); Bogen page "Hinweise" |
| Speed camera announcements question (`#camAsk`) | top | one | swipe, Esc, back (= Abbrechen: the switch stays off), its buttons | once per device, the first time the announcements are switched on; "Einschalten" writes `tv-blitzer-ok` |
| Neu in dieser Version, Was ist neu (`#neuSheet`, neu.mjs) | top | one | swipe, Esc, back, tap outside, OK | from the "Neu" pill once after a big update (`tv-neu`) or from the settings' "Was ist neu"; the focus back on what opened it; docs/whats-new.md, Bogen page "Neu in dieser Version" |
| Charging lists (`#chargeSheet`, `#chargeOnly`, charging.mjs) | base, rank 2 | one | swipe, X, Esc, back | |
| In der Nähe (`#near`, near.mjs) | base | half, full | swipe, X, Esc, back | the map as a list; on a phone out of the way while a card opened from it lies over it, the buttons it would cover hidden; on a computer beside the buttons where the settings sit, moved by its head; Esc on the card returns the focus to the row |
| Quellen, Sources (`#sources`, quellen.mjs) | base | half, full | swipe, X, Esc, back; on a computer a click outside | the footer's "Quellen" and `?quellen` open it at half; beside the legend on a computer; the blips' legend only at full; the buttons it would cover hidden on a phone, as "In der Nähe"; Bogen page "Quellen" |
| Voice search download question (`.vs-sheet`, voice-search.mjs) | top, its own scrim | one | swipe, Esc, back (= no), its buttons | built for one question, `forget()` after |
| Impressum, Datenschutz, Legal notice, Privacy (`#legal`, legal-sheet.mjs) | top | one | swipe, X, Esc, back, tap outside | the page fetched and rebuilt; the address shows its path on the website (`address`), not in the apps; its pages switch in the same step |

Not sheets, and why:

- The search bar and its results (`#find`): they hang from the top bar; the keyboard is under them, not over.
- The legend with the list of saved places: a column that folds, part of the map's furniture.
- The context menu (`#ctx`), the navigation's banners and bars, the next stop's sign, toasts.
- The photo mode and the polar view: modes of the whole screen with their own Esc.
- The offline download question (`dialog.off-ask`): the browser's own modal dialog (top layer, focus kept inside,
  Esc); it sits at the bottom on a phone but is not moved by a finger.
- The question in a toast before an import (`.notice-ask`).

## Entdeckt (branch worktree-agent-a53660fc99dfcb949)

That branch brings two surfaces of its own with their own grip, Esc and shade. To join:

- The panel: `ctx.makeSheet(panel, { states: ["full", "peek"], get: () => panel.dataset.size, set: (st) => { panel.dataset.size = st; }, close: () => view(false), head: ".ex-grip, .ex-peek" })`,
  class `sheet` on it, and its own pointer swipe on the grip and its Esc listener go.
- The first-run question: `ctx.makeSheet(sheet, { kind: "top", outside: true, close: () => answer(false) })`; the
  engine's scrim stands in for `.ex-shade`, and its `pointerdown` stop for the settings is not needed (a tap in a sheet
  that lies above never closes the one below).
- app.js passes `makeSheet` in `exploredLoad()`'s setup object.

## The iOS app

The page relies on what the app already does: `--kb` in px and `body.kb-up` with `html[data-kb-native="1"]`, the
document not scrolling, `env(safe-area-inset-bottom)`. Nothing in the app has to change for the sheets. What the app's
side should know and check on a device (a desktop browser cannot show these):

- **The keyboard.** Every sheet stands on `bottom: var(--kb)`; a sheet with a text field (the planner, "Stimmt etwas
  nicht?") sizes itself against it. Set `--kb`, `body.kb-up` and `html[data-kb-h]` (the height over the web view) together,
  when the keyboard starts to move, then send `tinymaps-kb` on window: the page takes it from there (app.js, less what
  its layout viewport gave up, never less than the visual viewport's shortfall) and tells its sheets (`kbchange`). A
  new height while it is up (the suggestions bar) is sent the same way. An app without `data-kb-h` (before
  2026-12-08) keeps setting `--kb` alone, and the page leaves that value as it is.
- **Back.** A sheet now makes one step in the web view's history while it is open. A back swipe or a back button that
  calls the web view's `goBack` closes the sheet on top and stays on the page. A shell that handles back itself
  should ask `canGoBack` first.
- **The home bar.** A drag that starts in the bottom 20 px must reach the page as touch events (the first swipe goes
  to the page): the card at its title and every sheet's foot live there.
- **Momentum and bounce.** Only `.sheet-body` scrolls, with `overscroll-behavior: contain`; the foot is not sticky
  any more. To look at on a device: the body's bounce at its top must not carry the sheet, and nothing shows under
  the foot.
- **120 Hz.** Glides are Web Animations on `translate`; a finger moves the sheet once per touch event.
- **The ride question** (`#rideExplain`) put away by a swipe: the ride starts without `ride.permission`, and the
  question comes again at the next ride.
- **No accessory bar over the keyboard**: the report's text field is a multi-line field (Return is a new line); the
  keyboard goes with a tap outside the field. An own "done" key would be the app's.
- **The legal pages** (`/impressum` ...) open in their sheet in the app too, fetched from the bundle through the
  app's scheme: the web view never navigates to them, so the map is never loaded again for them (the app has no back
  swipe, and the pages' own "Zur Karte" link was a new load of `/`). The app's address stays the map's while the sheet
  is open. To look at on a device: the sheet with the app's own legal pages (`~/.config/tiny-maps/legal`).

## Test

```sh
node scripts/test_sheets.mjs <playwright-core index.mjs> <base url> [pictures folder] [only: card,report,trip,vehicle,settings,others,desktop]
```

It drives each sheet on a phone (390 x 844, real touch input) and on a computer: open, drag to each stop, a flick
to close, the content scrolling before the sheet moves, the keyboard, asking again in place, Esc, the back step and
a tap outside, and checks where the sheet stands after every step. Pictures of each step go to the folder given.
