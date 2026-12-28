// Where each book stands: spines side by side on boards as wide as the screen, now and then a few of them lying in a stack, the
// last one of a shelf leaning on the others, and something to look at where there is room left over.
import { chances, seedOf } from './look.js';

/** Of a board, at the usual text size: the room above it, and its own thickness. */
export const ROOM = 214;
export const BOARD = 16;
const LEAN = 0.15; // radians
const PROPS = [
  ['plant', 74],
  ['mug', 48],
  ['globe', 74],
  ['cat', 104],
  ['vase', 46],
  ['lamp', 66],
  ['glass', 44],
];

/**
 * Lays out books on boards `width` wide. `sizes[i]` is `{thick, tall, id}`, `scale` how large one unit is drawn. Answers the boards:
 * each a list of `{at, x, w, h}` for a book that stands, with `lean` for one that leans; `{at, x, y, w, h, lying}` for one that lies,
 * `y` being how far its underside is above the board; and `{prop, x, w}`.
 */
export function boards(sizes, width, scale = 1) {
  const out = [];
  const room = width / scale;
  let i = 0;
  while (i < sizes.length) {
    const any = chances(seedOf(`${sizes[i].id} board`));
    const items = [];
    let x = 0;
    // A stack takes the width of its longest book: only where that leaves room for others, and never first on the shelf.
    const wants = room > 330 && out.length > 0 && any() < 0.4 ? 1 + Math.floor(any() * 3) : -1;
    while (i < sizes.length) {
      if (items.length === wants) {
        const lying = [];
        let high = 0;
        for (let j = i; j < sizes.length && lying.length < 4 && high + sizes[j].thick <= 150; j++) {
          lying.push(j);
          high += sizes[j].thick;
        }
        const w = Math.max(...lying.map((j) => sizes[j].tall));
        if (lying.length > 1 && x + w <= room) {
          let y = high;
          for (const j of lying) {
            y -= sizes[j].thick;
            // The longest at the bottom would need another order: each lies a little to one side instead.
            items.push({ at: j, x: x + 2 + any() * (w - sizes[j].tall), y, w: sizes[j].tall, h: sizes[j].thick, lying: true });
          }
          x += w + 5;
          i += lying.length;
          continue;
        }
      }
      const { thick, tall } = sizes[i];
      if (x + thick > room) break;
      items.push({ at: i, x, w: thick, h: tall });
      x += thick + 0.75;
      i++;
      if (items.length > 400) break;
    }
    // Wider than the whole board, it is made to fit.
    if (!items.length) {
      items.push({ at: i, x: 0, w: room, h: sizes[i].tall });
      x = room;
      i++;
    }
    const left = room - x;
    const last = items.at(-1);
    if (i < sizes.length) {
      // A full board: each spine takes a little of what is left, so that the row ends where the board does.
      const standing = items.filter((it) => !it.lying);
      const more = Math.min(3.5, left / Math.max(1, standing.length));
      let push = 0;
      for (const it of items) {
        it.x += push;
        if (!it.lying) {
          it.w += more;
          push += more;
        }
      }
    } else {
      let free = left;
      const leaning = last.h * Math.sin(LEAN) + last.w * (Math.cos(LEAN) - 1);
      if (!last.lying && items.length > 1 && last.w < 46 && free > leaning + 4) {
        last.lean = LEAN;
        last.x += last.h * Math.sin(LEAN);
        free -= leaning;
      }
      const fits = PROPS.filter(([, w]) => w + 26 <= free);
      if (fits.length) {
        const [prop, w] = fits[Math.floor(any() * fits.length)];
        // To the right end, where a hand would put it, unless that is far away.
        items.push({ prop, x: room - free + Math.min(free - w - 6, 40 + any() * 60), w });
      }
    }
    for (const it of items) for (const k of ['x', 'y', 'w', 'h']) if (it[k] !== undefined) it[k] *= scale;
    out.push(items);
  }
  return out;
}

/** The largest scale at which `sizes` stand on boards of `width` within `height`, for a picture of them all. */
export function fitting(sizes, width, height, most = 3) {
  let [low, high] = [0.05, most];
  for (let i = 0; i < 18; i++) {
    const s = (low + high) / 2;
    if (boards(sizes, width, s).length * (ROOM + BOARD) * s <= height) low = s;
    else high = s;
  }
  return low;
}
