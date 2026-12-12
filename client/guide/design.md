# Designing the screens

The app is opened on a phone, often one-handed and in passing, many times a day. This part is the detail that makes it feel made with care rather than generated: layout, type, colour, surfaces, the app's icon, motion, words and touch, then the checks before you publish. Read it before you draw the icon or write the first page, and again before you call a redesign done.

The numbers are starting points unless a line calls them exact. A look the user chose wins over any of them; the same detail done two ways in one app does not. Much of this part is adapted from Jakub Krehel's interface skills (https://github.com/jakubkrehel/skills, MIT licence), fitted to plain files, `base.css` and the UI SDK components.

## Layout

- **Group with space, not lines.** The gap between groups is at least twice the gap inside one: `8px` inside a group means `16px` or more between groups. Reach for a background shape next, and a dividing line last.
- **One primary action per view.** It alone is filled with `var(--accent)`; its peers stay neutral. Past three secondary actions, put the rest in a `ui-menu`.
- **Within reach of a thumb.** Put the actions used most at the bottom of the screen: a bottom bar, or a bottom sheet like the example's editor. The top corners are the hardest place on a phone to reach.
- **Controls look like controls.** Give every control a background, a border or a fixed place such as a bottom bar. A control styled like the text beside it is not seen.
- **Backgrounds reach the edges; controls stay inside the safe area.** `base.css` pads the body with `env(safe-area-inset-*)`, which works only because the page's viewport meta has `viewport-fit=cover`. A bar you fix to the bottom adds `env(safe-area-inset-bottom)` to its own padding.
- **Let boxes grow.** A box that holds text takes `min-height`, never a fixed `height`. A flex child with a long title takes `min-width: 0` and a grid track `minmax(0, 1fr)`, or one long word widens the whole page past the phone. Full-height panes use `100dvh`, not `100vh`.
- **A sticky header takes `scroll-padding-top`** of its own height, so a focused field never lands beneath it.
- **Show that there is more.** A row that scrolls sideways lets the next card peek `16px` to `32px` past the edge. Text that is cut short has a way to the whole of it, such as the row opening a detail view.

## Type

- **Few sizes and weights.** The system font in `base.css` is a good default. A web font you upload must include every weight you use, or the browser fakes the missing ones; two families at most.
- **No light weights for small text.** Below `18px`, weight `400` or heavier. Weights `100` to `300` only from `28px` up.
- **Unitless line height.** Headings `1.2` to `1.3`, body `1.45` to `1.6`. Anything that wraps to three or more lines needs at least `1.4`.
- **Sizes in `rem`, inputs at `16px` or larger.** iOS zooms the whole page when it focuses a field whose text is smaller than `16px`, and does not zoom back. `base.css` sets `16px`; do not make fields smaller.
- **Numbers that change or line up take `font-variant-numeric: tabular-nums`:** counts, totals, prices, timers and columns, so the digits do not jump as they change.
- **Wrap on purpose.** `base.css` balances `h1` to `h3`, sets `text-wrap: pretty` on paragraphs and lets a long word break rather than widen the page. Balance your own short headings and descriptions too, and give `overflow-wrap: anywhere` to a flex or grid child that holds record data, where breaking alone does not let it shrink.
- **Cut short cleanly.** One line: `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`. Several lines: `display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden`.
- **Tracking by size.** Headings of `24px` and up take `-0.01em` to `-0.02em`, small uppercase labels `0.05em`, body text none.
- **Real punctuation** in the text you write: `…` not `...`, curly quotes, and an en dash in ranges (`8–10`).
- **Leave text selectable.** `user-select: none` belongs only on a surface the user drags.

## Colour

- **Name colours by their job.** `base.css` already has `--bg`, `--fg`, `--muted`, `--line`, `--surface` and `--accent`. Add a token for a new job (`--danger`) rather than borrowing one whose value happens to fit: `--line` used for text fades with every border.
- **One colour, one meaning,** throughout the app. The danger red is for destroying things only, and a status colour stays well away from the accent's hue.
- **Never colour alone.** A status also has an icon or a word.
- **Both schemes, every colour.** Each colour you add gets a dark value under `@media (prefers-color-scheme: dark)`, as `base.css` does. Dark is not light reversed: lower the accent's saturation in the dark and check it again.
- **Measure the pair as it renders:** the text on the background it actually sits on, in both schemes. Text needs `4.5:1`, large text (`24px`, or `18.67px` bold) and the edges of controls `3:1`. Text on a see-through fill is measured on the result.
- **New colours in `oklch()`.** Its lightness is the number contrast follows, so a lighter or darker step of the same hue is one number away.
- **Fill marks the primary.** A filled button reads as the main action across the room; accent-coloured text on a plain button reads as a link.

## Surfaces and icons

- **Nested corners.** Where one rounded shape sits inside another with an even inset, the outer radius is the inner radius plus the inset: a `10px` button in a card with `8px` of padding wants an `18px` card. Past about `24px` of inset, treat them as separate.
- **Shadows for depth, borders for structure.** A card lifted off the page takes a soft, layered `box-shadow`; dividers, selected states and the edges of fields keep borders. Under a shadow keep `border: 1px solid transparent`, so high-contrast modes, which drop shadows, still draw an edge.
- **Hover only where there is a pointer.** Wrap `:hover` styles in `@media (hover: hover)`; on a phone `:hover` sticks after a tap and looks selected. A control that draws its own pressed state sets `-webkit-tap-highlight-color: transparent`, as `base.css` does for buttons.
- **Contain scrolling.** Anything that scrolls inside a sheet, dialog or menu takes `overscroll-behavior: contain`, so its end never scrolls the page behind. `base.css` sets it on dialog, menu and combobox content; add it to a scrolling panel of your own.
- **Icons are one SVG in `currentColor`,** recoloured for each state by `color` and `opacity`. Outline by default, filled for the selected tab. Match the stroke to the text beside it: about `1.5px` next to regular text, `2px` to `2.5px` next to bold. One icon set per screen, uploaded with the app's files.
- **Photos get an edge.** Give a content image an inset outline: `outline: 1px solid oklch(0 0 0 / 0.1); outline-offset: -1px`, with `oklch(1 0 0 / 0.1)` in the dark. Not on logos or drawings with a transparent background.
- **Centre by eye.** A play triangle moves toward its point; a button with an icon and a label takes `2px` less padding on the icon's side.

## Designing the icon

The icon is the one part of the app the user sees every day without opening it, so give it as much care as the main screen. An icon that is a single white pictogram from an icon set looks like a settings toggle, not an app.

**What the platform does with it.** Your SVG is the glyph, not the tile. Handroll draws a tile of the accent colour with rounded corners and puts your SVG on it at 60% of the tile's width (56% on Android, whose launcher cuts the tile into its own shape). The same SVG becomes the notification badge, with every painted pixel turned white. So:

- **Leave the background transparent.** The accent is the background. A rectangle of your own shows up as a smaller tile inside the tile.
- **Fill the square viewBox.** The platform already leaves the margin. Let the subject reach the edges of the viewBox, or near them.
- **No text.** `<text>` draws nothing when the icon is drawn as a PNG for the home screen. A letter you need must be a path.
- **It must read at 48 pixels.** Look at it that small before you show it. Fine lines and small details turn to mush; a subject with a strong silhouette survives.

**What makes it look made, not generated.**

- **One subject, specific to this app.** Not "a list" for a list app: the thing the list is about. A reading log is an open book with a ribbon marker; a plant tracker is a leaf with a water drop on it; a pantry app is a jar with a lid, not a generic box. Think about what object in the user's life the app stands in for.
- **Paper, lit from the top left.** Build the subject from flat shapes with crisp edges, as if cut and folded from paper, and light every one of them from the same place: above and to the left. Faces turned toward the light are lighter, faces turned away and undersides are darker, and shadows fall down and to the right. One light for the whole icon is what makes the shapes read as one object rather than stickers.
- **Depth through colour, not outline.** Draw the subject in three to five related tones: a base colour, a lighter face toward the light, a darker side or underside, and one small highlight. A `linearGradient` across the main shape, from light at the top to slightly darker at the bottom, does most of the work. A soft shadow under the subject (a dark ellipse at low opacity) lifts it off the tile. Keep edges hard: no blur filters or feathered shapes, which go muddy when small.
- **Contrast with the accent.** The tile is the accent, so the subject needs colours that stand off it: near-white and warm creams on a saturated accent, a deep shade of the accent for the shadows, and one complementary colour for a small detail (an orange spark on a blue tile, a red ribbon on a green one). Avoid painting the subject in the accent itself; it disappears into the tile.
- **Overlap and angle.** Two shapes overlapping (a card behind a card, a cup on a saucer) or the subject tilted a few degrees reads as an object with weight. A subject square to the frame and perfectly centred reads as a symbol.
- **Rounded, consistent geometry.** Round the corners of shapes (`rx`, `stroke-linejoin="round"`) by the same radius throughout. Mixed sharp and soft corners look unfinished.
- **Set the mood for the kind of app.** The subject says what the app is for; the drawing says how it should feel:

  | The app | The drawing |
  |---|---|
  | Money, records, anything kept exact | Calm and precise: geometric shapes, straight edges, few tones, no ornament |
  | Health, habits, routines | Soft: rounded, organic shapes and gentle tones |
  | Hobbies and collections (books, plants, recipes, trips) | Warm and illustrative: the most detail and personality the size allows |
  | Tools and quick utilities | Bold: one strong silhouette in two or three tones |

  These are moods, not colours. Do not reach for blue because the app is about money.
- **Stand apart from the user's other apps.** The icon lives on a home screen beside the user's other Handroll apps, so the risk is not looking like a competitor but looking like a sibling: five blue tiles with a white shape each. Before you propose, call `list_apps` for the accents already taken and `get_app` for the icons, and choose an accent and a subject that differ from them. Match their care, not their look.
- **Check the badge.** Every painted pixel goes white for the badge, so the subject's silhouette alone must still say what it is. Highlights and shading drawn as separate shapes inside the silhouette vanish there, which is fine; a shadow outside it keeps its opacity but turns white, so keep it faint.

An icon of this kind is a few hundred bytes to a few kilobytes of SVG, well under the 20 kB limit. Sketch three or four before you pick any: the first idea is usually the obvious one. When you offer the user choices, make them differ on purpose (a different subject, or the same subject flat and in depth) and show each on its accent at home-screen size, next to the user's other app icons, so they judge it where it will live.

## Motion

- **Move less.** The first question is whether to animate at all. What is used dozens of times a day changes at once, or fades in `150ms` or less: typing, list rows, the content of a tab, a menu opened often. Keep expressive motion for rare moments: the first open, a goal reached, an empty screen.
- **Motion is never the only cue.** Every animated change also leaves a colour, an icon or a word.
- **Transitions, not keyframes, for state.** A CSS transition reverses when the user changes their mind halfway; a `@keyframes` animation cannot. Keep keyframes for sequences that run once.
- **Duration follows size:** about `150ms` for a toast or tooltip, `250ms` for a menu, `350ms` to `450ms` for a sheet or dialog. An exit is shorter than its enter: a menu that opens in `250ms` closes in `150ms`.
- **Easing:** `ease-out` for enters, exits and changes of state, `linear` for spinners, and `cubic-bezier(0.2, 0, 0, 1)` for things with weight, such as a sheet sliding up. Nothing bounces.
- **Small scale, from where it came.** A menu enters from a scale of `0.96`, a sheet or dialog from `0.98`. A menu grows from its trigger: `transform-origin: var(--transform-origin)`, which `ui-menu` and `ui-combobox` content set. A centred dialog grows from its centre.
- **Short distances:** `4px` for swapping a line of text, `8px` to `32px` for a popup; a sheet slides in from its own edge. An exit fades and moves `12px` at most, never the whole height.
- **Press:** `base.css` gives every `<button>` a press, `button:not(:disabled):active { scale: 0.96; }` with a `150ms` `ease-out` transition on `scale`. Give the same to anything else that is tapped, such as a card that opens. Exact: `0.96`, and never on a disabled control.
- **The components' own hooks.** Dialog, menu and toast parts carry `data-starting-style` on their first frame and `data-ending-style` while they leave, and stay in the page until the exit finishes. `base.css` fades them through those, and scales a dialog from `0.98`, a menu from `0.96` and lifts a toast `8px` unless the user asked for reduced motion. Style the same attributes to change it, as a bottom sheet should, sliding `translate: 0 100%` from its edge; do not add classes from script.
- **Name what moves.** `transition-property: transform, opacity`, never `all`. Animate `transform` (or `scale` and `translate`), `opacity`, `filter` and `clip-path`, which skip layout, not `width`, `height` or `top`.
- **Respect reduced motion.** Put every slide, scale and blur inside `@media (prefers-reduced-motion: no-preference)`. Under `reduce`, fade instead. The press scale may stay: it is feedback, not travel.
- **A theme switch of the app's own** turns transitions off for one frame, or every colour transition fires at once and the switch smears.
- **Watch it slowly before you call it done.** Multiply the duration by ten for one look in the preview, fix what shows, and put it back.

## Words

- **Buttons start with a verb** that names the action: "Save", "Add expense", "Delete trip". Never "OK", "Yes" or "Let's go!". An icon-only button's `aria-label` names the action too ("Delete trip", not "Bin").
- **One word for each thing.** Use the user's own words for what the app keeps, and the same word everywhere: if the menu says "Archive", the toast says "Archived", not "Moved to storage".
- **"Tap", not "click".**
- **Errors say how to fix it,** next to what failed: "Enter an amount, like 12.50", not "Invalid input". No "Oops", no blame, no exclamation marks. A failed save says "Not saved. Check your connection and try again."
- **Undo beats asking.** Every write in Handroll can be undone, so act at once and offer Undo in a toast, as the example's delete does. Ask first only for what cannot be undone or touches many records at once: the title names the action and the thing ("Delete 47 entries?"), and the buttons are a verb and its object ("Delete entries", "Cancel"), never "Are you sure?" with "Yes" and "No".
- **An empty screen points forward.** It says what belongs there and offers the one action that fills it: "No trips yet" over an "Add a trip" button. An empty search names the search and a way out: "Nothing matches 'oat'. Clear search".
- **A toggle says what happens when it is on:** "Remind me each evening", not "Don't remind me".
- **Cut the filler.** "Saved", not "Your changes were saved successfully!". No "Please" in routine instructions.
- **Whole sentences, formatted by `Intl`.** Never build a sentence from pieces with an "s" bolted on: use `Intl.PluralRules`, and `Intl.DateTimeFormat`, `Intl.NumberFormat` and `Intl.RelativeTimeFormat` with the browser's own locale for dates, money and "2 days ago".
- **A placeholder is an example,** in the format the field accepts (`12.50`, `oat milk`), never the label or an instruction.

## Touch, fields and assistive technology

- **Native elements first:** `<button>` for actions, `<a href>` to go somewhere, `<label>` for every field; never a `<div>` with a click handler. `tabindex` is only ever `0` or `-1`.
- **The right keyboard.** Give each field its `type` (`email`, `url`, `tel`, `search`), an `inputmode` (`decimal` for amounts, rather than `type="number"`), an `enterkeyhint`, and an `autocomplete` token for fields about the user. Never block pasting.
- **Validate on submit,** not by disabling the button until the form is right. Mark a failing field `aria-invalid="true"`, point its `aria-describedby` at the error text beside it, and move focus to the first one.
- **Announce what changes off-field.** The toast announces itself. A status line of your own is an element with `role="status"` that is already in the page, empty, before you put text in it. An error toast takes `duration: Infinity`, so it stays until it is read and dismissed.
- **Targets of `44px`.** `base.css` gives buttons that height. A smaller visible control gets a bigger tap area from a `::before` that reaches past it; tap areas never overlap, and decorative layers take `pointer-events: none`. Leave about `12px` between bordered controls and `24px` between borderless icons.
- **Every drag has a tap.** Reordering or swiping a row also works from a menu or buttons.
- **Never stop zoom.** No `maximum-scale=1` or `user-scalable=no` in the viewport meta.
- **Visible focus.** `base.css` draws a ring on `:focus-visible`; never `outline: none` without a ring of your own.

## Before you publish

In the preview, on top of the checks in "The preview cycle":

1. **Every state, with data that looks like the user's.** Empty, one record, a typical number, enough to scroll, a write waiting to sync, a write that failed, and the moment before records arrive. "Oat milk, 2 left" finds problems that "Test item" hides.
2. **The worst content the app can hold.** A 60-character word with no spaces, a long address, emoji, a missing optional field, a very large and a very small number, hundreds of records. Feed it to a temporary page in the draft (`check.html`) that imports your own render code with made-up records, rather than writing junk into the user's real ones. Render functions that take a record, like the example's `row`, make this easy. Delete the page (`null` in `write_app_files`) before `publish_app`.
3. **At 320 pixels wide and at 200% text size,** nothing clips, overlaps or scrolls sideways. Then both colour schemes.
4. **The floor every screen clears:** each control has a name and a visible focus; text passes its contrast in both schemes; nothing means something by colour alone, or changes only by motion; motion respects reduced motion; a destructive action has Undo or a question first; every error says how to recover; cut-off text can be read whole; anything off-screen has a cue.
