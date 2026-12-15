# Designing the screens

The app is opened on a phone, often one-handed. Read this before you draw the icon or write the first page. Numbers are starting points unless a line calls them exact. A look the user chose wins; the same detail done two ways in one app does not. Adapted from Jakub Krehel's skills (https://github.com/jakubkrehel/skills, MIT).

## Layout

- **Group with space, not lines:** the gap between groups is at least twice the gap inside one (`8px`, `16px`+). Then a background shape; a dividing line last.
- **One primary action per view,** alone filled with `var(--accent)`. Past three secondary actions, use a `ui-menu`.
- **Within reach of a thumb:** the most used actions at the bottom, in a bar or a bottom sheet. Controls look like controls: a background, a border or a fixed place.
- **Backgrounds reach the edges; controls stay inside the safe area.** `base.css` pads the body with `env(safe-area-inset-*)`, which needs `viewport-fit=cover`. A bar fixed to the bottom adds `env(safe-area-inset-bottom)`.
- **Let boxes grow.** `min-height`, never a fixed `height`. A flex child with a long title takes `min-width: 0`, a grid track `minmax(0, 1fr)`. Full height is `100dvh`. A sticky header takes `scroll-padding-top` of its height.
- **Show there is more:** a sideways row lets the next card peek `16px` to `32px`; cut-off text opens to the whole.

## Type

- **Weight `400`+ below `18px`;** `100` to `300` only from `28px`. Two font families at most, each with every weight you use.
- **Unitless line height:** headings `1.2` to `1.3`, body `1.45` to `1.6`, at least `1.4` for three or more lines.
- **Sizes in `rem`, inputs `16px` or larger:** iOS zooms the page on a smaller field and does not zoom back.
- **`font-variant-numeric: tabular-nums`** on counts, totals, prices, timers and columns.
- **Long text:** `overflow-wrap: anywhere` on a flex or grid child holding record data; `text-overflow: ellipsis` (one line) or `-webkit-line-clamp: 3` to cut short.

## Colour

- **Name colours by job.** `base.css` has `--bg`, `--fg`, `--muted`, `--line`, `--surface`, `--accent`. Add a token (`--danger`), never borrow one whose value fits.
- **One colour, one meaning.** Danger red only for destroying; a status colour well away from the accent's hue. Never colour alone: add an icon or a word.
- **Both schemes, every colour:** each colour you add gets a dark value under `@media (prefers-color-scheme: dark)`. Dark is not light reversed: lower the accent's saturation and check again.
- **Measure the pair as it renders,** on its real background, in both schemes: text `4.5:1`; large text (`24px`, or `18.67px` bold) and control edges `3:1`. Text on a see-through fill is measured on the result.

## Surfaces and icons

- **Shadows for depth, borders for structure.** A lifted card takes a soft layered `box-shadow` and `border: 1px solid transparent`, so high-contrast modes, which drop shadows, still draw an edge.
- **Hover only where there is a pointer:** `:hover` inside `@media (hover: hover)`.
- **Icons are one SVG in `currentColor`,** one set per screen: outline, filled when selected; stroke `1.5px` beside regular text, `2px` to `2.5px` beside bold.

## Designing the icon

The icon is what the user sees every day without opening the app; a lone white pictogram looks like a settings toggle.

Your SVG is the glyph, not the tile. Handroll draws an accent-coloured tile with rounded corners and puts your SVG on it at 60% of the tile's width (56% on Android). The same SVG is the notification badge, every painted pixel turned white. So:

- **Transparent background** (a rectangle of your own shows as a smaller tile), **filling the square viewBox:** the platform leaves the margin.
- **No `<text>`:** it draws nothing in the home-screen PNG. Make a letter a path.
- **It must read at 48 pixels:** fine lines turn to mush.
- **The badge is the silhouette, white.** Shading inside it vanishes; a shadow outside it turns white at its opacity, so keep it faint.

What makes it look made, not generated:

- **One subject, specific to this app,** not "a list": a reading log is an open book with a ribbon.
- **Paper, lit from the top left:** flat crisp shapes; faces toward the light lighter, undersides darker, shadows down and right.
- **Depth through colour, not outline:** three to five related tones, one small highlight, a `linearGradient` across the main shape, a faint dark ellipse under it. No blur filters; they go muddy when small.
- **Stand off the accent:** near-white or cream on a saturated accent, a deep shade of it for shadows, one complementary colour for a detail. A subject in the accent disappears.
- **Overlap and angle** give weight; square and centred reads as a symbol. One corner radius throughout.
- **Mood by app:** money calm and precise, health soft, hobbies warm and detailed, tools bold. Not blue because the app is about money.
- **Do not look like a sibling.** `list_apps` shows the accents taken, `get_app` the icons: choose a different accent and subject.

Sketch three or four: the first idea is the obvious one. Offer choices that differ on purpose, shown at home-screen size beside the user's other icons.

## Motion

- **Move less.** What is used dozens of times a day (typing, list rows, tab content, a menu) changes at once or fades in `150ms` or less. Expressive motion is for rare moments. Motion is never the only cue.
- **Transitions for state** (they reverse mid-way); keyframes only for sequences that run once.
- **Duration follows size:** `150ms` toast or tooltip, `250ms` menu, `350ms` to `450ms` sheet or dialog. An exit is shorter than its enter.
- **Easing:** `ease-out` for enters, exits and state changes, `linear` for spinners, `cubic-bezier(0.2, 0, 0, 1)` for a sheet. Nothing bounces.
- **Small scale, short distance.** A menu enters from `0.96` (`transform-origin: var(--transform-origin)`, set by `ui-menu` and `ui-combobox`), a sheet or dialog from `0.98`. Move `4px` to swap a line of text, `8px` to `32px` for a popup; a sheet from its own edge; an exit `12px` at most.
- **Press:** `base.css` gives every `<button>` `scale: 0.96` on `:active`, `150ms` `ease-out`; give a tapped card the same, never a disabled control. Exact.
- **The components' hooks.** Dialog, menu and toast parts carry `data-starting-style` on their first frame and `data-ending-style` while leaving, and stay in the page until the exit ends. `base.css` fades them through those; style the same attributes to change it (a sheet: `translate: 0 100%`), never classes from script.
- **Name what moves:** `transition-property: transform, opacity`, never `all`; animate `transform`, `scale`, `translate`, `opacity`, `filter`, `clip-path`, not `width`, `height` or `top`.
- **Reduced motion:** every slide, scale and blur goes inside `@media (prefers-reduced-motion: no-preference)`; under `reduce`, fade. The press scale may stay.

## Words

- **Buttons start with a verb:** "Save", "Add expense", "Delete trip", never "OK" or "Yes". An icon-only button's `aria-label` names the action.
- **One word for each thing,** the user's own: menu "Archive", toast "Archived". "Tap", not "click". A toggle says what happens when on.
- **Errors say how to fix it,** next to what failed: "Enter an amount, like 12.50". No "Oops", blame or exclamation marks.
- **Undo beats asking.** Every write can be undone, so act at once and offer Undo in a toast. Ask first only for what cannot be undone or touches many records: the title names the action and thing ("Delete 47 entries?"), the buttons a verb and object ("Delete entries", "Cancel"), never "Are you sure?".
- **An empty screen points forward:** what belongs there and the one action that fills it ("No trips yet", "Add a trip"). An empty search names itself and a way out: "Nothing matches 'oat'. Clear search".
- **Format with `Intl`** (`PluralRules`, `DateTimeFormat`, `NumberFormat`, `RelativeTimeFormat`), never an "s" bolted on. A placeholder is an example (`12.50`), never the label.

## Touch, fields and assistive technology

- **Native elements:** `<button>` for actions, `<a href>` to go somewhere, `<label>` for every field; never a `<div>` with a click handler. `tabindex` only `0` or `-1`.
- **The right keyboard:** `type` (`email`, `url`, `tel`, `search`), `inputmode` (`decimal` for amounts, not `type="number"`), `enterkeyhint`, `autocomplete` for fields about the user.
- **Validate on submit,** not by disabling the button. A failing field gets `aria-invalid="true"` and `aria-describedby` its error; focus the first.
- **Announce off-field changes.** The toast announces itself. Your own status line is a `role="status"` element already in the page, empty. An error toast takes `duration: Infinity`.
- **Targets of `44px`,** which `base.css` gives buttons. A smaller control gets a bigger tap area from a `::before`; tap areas never overlap, decorative layers take `pointer-events: none`. `12px` between bordered controls, `24px` between borderless icons.
- **Every drag has a tap:** reordering or swiping also works from a menu or buttons.
- **Never stop zoom:** no `maximum-scale=1` or `user-scalable=no`. Never `outline: none` without your own focus ring; `base.css` draws one on `:focus-visible`.

## Before you publish

In the preview, on top of the preview cycle's checks:

1. **Every state, with data like the user's** ("Oat milk, 2 left", not "Test item"): empty, one record, enough to scroll, a write waiting to sync, a failed write, the moment before records arrive.
2. **The worst content:** a 60-character word with no spaces, a long address, emoji, a missing optional field, a huge and a tiny number, hundreds of records. Put made-up records through your render code (a function that takes a record) in a temporary `check.html` in the draft, never into the user's real ones. Delete it (`null` in `write_app_files`) before publishing.
3. **At 320 pixels wide and 200% text size,** nothing clips, overlaps or scrolls sideways. Then both colour schemes.
