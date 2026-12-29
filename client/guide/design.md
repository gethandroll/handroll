# Designing the screens

The app is opened on a phone, often one-handed, and on a computer. Numbers are starting points. A look the user chose wins; the same detail done two ways in one app does not. Adapted from Jakub Krehel's skills (https://github.com/jakubkrehel/skills, MIT).

## Layout

- **Group with space, not lines:** the gap between groups is at least twice the gap inside one (`8px`, `16px`+). Then a background shape; a dividing line last.
- **One primary action per view,** alone filled with `var(--accent)`. Past three secondary actions, use a `ui-menu`.
- **On a phone, within reach of a thumb:** the most used actions at the bottom, in a bar or sheet. Controls look like controls: a background, a border or a fixed place.
- **Backgrounds reach the edges; controls stay inside the safe area.** `base.css` pads the body with `env(safe-area-inset-*)`, which needs `viewport-fit=cover`. A bar fixed to the bottom adds `env(safe-area-inset-bottom)`, and the page's bottom padding is the bar's whole height.
- **Let boxes grow:** `min-height`, never a fixed `height`. A flex child with a long title takes `min-width: 0`, the button or picture beside it `flex-shrink: 0`, a grid track `minmax(0, 1fr)`. Full height is `100dvh`. A sticky header: `scroll-padding-top` of its height.
- **Show there is more:** a sideways row lets the next card peek `16px` to `32px`; cut-off text opens to the whole.

## Type

- **No text under `12px`. Weight `400`+ below `18px`;** `100` to `300` only from `28px`. Two font families at most, each with every weight you use.
- **Unitless line height:** headings `1.2` to `1.3`, body `1.45` to `1.6`.
- **Sizes in `rem`, inputs `16px` or larger:** iOS zooms the page on a smaller field and does not zoom back.
- **`font-variant-numeric: tabular-nums`** on counts, totals, prices, timers and columns.
- **Long text:** `overflow-wrap: anywhere` on a flex or grid child holding record data; `text-overflow: ellipsis` (one line) or `-webkit-line-clamp: 3` to cut short.

## Colour

- **The subject sets the look.** `base.css`'s cream is a stand-in: set `--bg`, `--surface`, `--field-line` and the rest to suit the app.
- **Name colours by job.** `base.css` has `--bg`, `--fg`, `--muted`, `--line`, `--surface`, `--accent`. Add a token (`--danger`), never borrow one whose value fits.
- **One colour, one meaning.** Danger red only for destroying; a status colour well away from the accent's hue. Never colour alone: add an icon or a word.
- **Both schemes, every colour:** each one you set gets a dark value under `@media (prefers-color-scheme: dark)`.
- **Measure the pair as it renders,** on its real background, in both schemes: text `4.5:1`; large text (`24px`, or `18.67px` bold) and control edges `3:1`.

## Surfaces and icons

- **Shadows for depth, borders for structure.** A lifted card also takes `border: 1px solid transparent`, which high-contrast modes draw.
- **Hover only with a pointer:** `:hover` inside `@media (hover: hover)`.
- **Icons are one SVG in `currentColor`,** one set per screen: outline, filled if selected; stroke `1.5px` beside regular text, `2px` to `2.5px` beside bold.

## Designing the icon

Your SVG is the glyph, not the tile. Handroll draws a rounded accent tile and puts your SVG on it at 60% of its width (56% on Android). The same SVG is the notification badge, every painted pixel white. So:

- **Transparent background** (a rectangle of your own shows as a smaller tile), **filling the square viewBox:** the platform leaves the margin.
- **No `<text>`:** it draws nothing in the home-screen PNG. Make a letter a path.
- **It must read at 48 pixels:** no fine lines.
- **The badge is the silhouette, white.** Shading inside it vanishes; a shadow outside it turns white.

To look made, not generated:

- **One subject, specific to this app,** not "a list": a reading log is an open book with a ribbon.
- **Paper, lit from the top left:** flat crisp shapes; lit faces lighter, undersides darker, shadows down and right.
- **Depth through colour, not outline:** three to five related tones, one small highlight, a `linearGradient` across the main shape, a faint dark ellipse under it. Filters, masks, `<use>` and over 60 elements are refused.
- **Stand off the accent:** near-white or cream on a saturated accent, a deep shade of it for shadows, one complementary colour for a detail. A subject in the accent vanishes.
- **Do not look like a sibling.** `list_apps` shows the accents taken, `get_app` the icons: pick another accent and subject.

## Motion

- **Move less.** What is used dozens of times a day (typing, list rows, tab content, a menu) changes at once or fades in `150ms` or less. Motion is never the only cue.
- **`base.css` already moves** what it styles: a pressed `<button>` (`scale: 0.96`), dialogs, menus and toasts. Your own take `150ms` to `450ms` (a sheet, from its own edge), `ease-out`, a short way; a spinner is `linear`.
- **The components' hooks.** Dialog, menu and toast parts carry `data-starting-style` on their first frame and `data-ending-style` while leaving, and stay in the page until the exit ends. `base.css` fades them through those; restyle the same attributes (a sheet: `translate: 0 100%`), never classes from script.
- **Animate only** `transform`, `scale`, `translate`, `opacity`, `filter` and `clip-path`, each named, never `all`.
- **Reduced motion:** every slide, scale and blur goes inside `@media (prefers-reduced-motion: no-preference)`; under `reduce`, fade.

## Words

- **Buttons start with a verb:** "Save", "Add expense", "Delete trip", never "OK" or "Yes". An icon-only button's `aria-label` names the action.
- **One word for each thing,** the user's own: menu "Archive", toast "Archived". A toggle says what happens when on.
- **Errors say how to fix it,** next to what failed: "Enter an amount, like 12.50".
- **Undo beats asking.** Every write can be undone, so act at once and offer Undo in a toast. Ask first only for what cannot be undone or touches many records: the title names the action and thing ("Delete 47 entries?"), the buttons a verb and object ("Delete entries", "Cancel"), never "Are you sure?".
- **Failed is not empty.** "No trips yet" only after a read that worked; one that failed says so and offers "Try again".
- **An empty screen points forward:** what belongs there and the one action that fills it ("No trips yet", "Add a trip"). An empty search names itself and a way out: "Nothing matches 'oat'. Clear search".
- **Format with `Intl`** (`PluralRules`, `DateTimeFormat`, `NumberFormat`, `RelativeTimeFormat`), never an "s" bolted on. A placeholder is an example (`12.50`), never the label.

## Touch, fields and assistive technology

- **Native elements:** `<button>` for actions, `<a href>` to go somewhere, `<label>` for every field; never a `<div>` with a click handler. `tabindex` only `0` or `-1`.
- **The right keyboard:** `type` (`email`, `url`, `tel`, `search`), `inputmode` (`decimal` for amounts, not `type="number"`), `enterkeyhint`, `autocomplete` for fields about the user.
- **Fill in the likely answer:** today's date, the unit or shop used last.
- **Never lose what was typed.** Keep a half-done form, no secrets, in `localStorage` (in `try`) until its save returns, even `queued`. On `write-failed` offer it back.
- **Validate on submit,** not by disabling the button. A failing field gets `aria-invalid="true"` and `aria-describedby` its error; focus the first.
- **Announce off-field changes.** The toast announces itself. Your own status line is an empty `role="status"` element already in the page. An error toast takes `duration: Infinity`.
- **Targets of `44px`,** which `base.css` gives buttons. A smaller control gets a bigger tap area from a `::before`; tap areas never overlap; decorative layers take `pointer-events: none`. `12px` between bordered controls, `24px` between borderless icons.
- **`data-private`** on private parts, or a PIN pad: no report shows it.
- **Keep the right edge free of small controls about a third of the way down:** the Review tab sits there.
- **Every drag has a tap:** reordering or swiping also works from a menu or buttons.
- **Never stop zoom:** no `maximum-scale=1` or `user-scalable=no`. Never `outline: none` without your own focus ring; `base.css` draws one on `:focus-visible`.

## On a phone and on a computer

- **Every app works on both,** from the same files. Ask the user when the two would really differ, or when it is clear only one matters: say what you would build and let them choose.
- **Two more widths:** about `700px`, half a laptop beside your chat, and `1280px`. From `900px` use the width: the open item beside its list, or cards in columns. Text stops at `70ch`; a game stays centred.
- **On a computer, tabs go to the top and dialogs to the middle.**
- **All of it works by keyboard:** Tab reaches it, Enter does it, Escape closes it. Arrow keys play a game that is dragged on a phone.
- **It may stay open while you work:** on `change`, read again, keeping what is being typed and the scroll position.
- **Look at both:** `run_preview` shows a phone, or a computer with `computer: true`.

## Before you publish

In the preview, besides the preview cycle's checks:

1. **Every state, with data like the user's** ("Oat milk, 2 left", not "Test item"): empty, one record, enough to scroll, a write waiting to sync, a failed write, the moment before records arrive.
2. **The worst content:** a 60-character word, one letter, an emoji, Arabic, `<b>`, a missing optional field, `0`, `-42.5`, `0.1 + 0.2`, `1234567.89`, a photo that does not load, hundreds of records. One record that cannot be shown must not stop the rest. Put made-up records through your render code (a function that takes a record) in a temporary `check.html` in the draft, never the user's real ones; delete it (`null` in `write_app_files`) before publishing.
3. **At 320 and 1280 pixels wide, and at 200% text size,** nothing clips, overlaps or scrolls sideways. Then both colour schemes.
