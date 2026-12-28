// A world as a few shapes, which is how puzzles are written here and how an agent writes one: `{ "put": "water", "box": [20, 200, 60, 40] }`.
// And the check a record goes through before it is played: each thing wrong with it as a sentence that says how to put it right.
import { HEIGHT, WIDTH, heat } from './engine.js';
import { NUMBER, SUBSTANCES } from './substances.js';

const SHAPES = {
  box: { long: 4, say: '[left, top, width, height]' },
  frame: { long: 4, say: '[left, top, width, height] of a closed box, hollow' },
  cup: { long: 4, say: '[left, top, width, height] of a box with no lid, hollow' },
  line: { long: 4, say: '[x, y, x, y], from one place to another' },
  disc: { long: 3, say: '[x, y, radius]' },
};

/** Puts one shape. A later shape goes over an earlier one. */
function put(engine, shape) {
  const k = NUMBER[shape.put];
  const t = shape.at === undefined ? undefined : heat(shape.at);
  const every = shape.every ?? 1;
  const thick = shape.thick ?? 4;
  const dot = (x, y) => {
    if (every > 1 && (x * 7 + y * 13 + ((x * y) >> 2)) % every) return;
    engine.put(x, y, k, engine.born(k), t);
  };
  const box = (x, y, w, h) => {
    for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) dot(col, row);
  };
  if (shape.box) box(...shape.box);
  if (shape.frame || shape.cup) {
    const [x, y, w, h] = shape.frame ?? shape.cup;
    box(x, y, thick, h);
    box(x + w - thick, y, thick, h);
    box(x, y + h - thick, w, thick);
    if (shape.frame) box(x, y, w, thick);
  }
  if (shape.disc) {
    const [cx, cy, r] = shape.disc;
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r) dot(cx + x, cy + y);
  }
  if (shape.line) {
    const [x0, y0, x1, y1] = shape.line;
    const r = (thick - 1) / 2;
    const [dx, dy] = [x1 - x0, y1 - y0];
    const long = Math.hypot(dx, dy) || 1;
    for (let y = Math.floor(Math.min(y0, y1) - r); y <= Math.max(y0, y1) + r; y++)
      for (let x = Math.floor(Math.min(x0, x1) - r); x <= Math.max(x0, x1) + r; x++) {
        const along = Math.min(long, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / long));
        if (Math.hypot(x - x0 - (dx * along) / long, y - y0 - (dy * along) / long) <= r + 0.25) dot(x, y);
      }
  }
}

/** Clears the engine and makes the world of a list of shapes. */
export function build(engine, shapes, seed = 1) {
  engine.clear(seed);
  for (const shape of shapes) put(engine, shape);
}

// ---- the check ----

const whole = (n) => Number.isInteger(n);
const known = Object.keys(NUMBER);
/** The known name nearest to one that is not, by the letters they share: "Did you mean" helps an agent more than a list. */
function nearest(word) {
  const parts = (s) => new Set([...s.toLowerCase()].map((c, i, all) => c + (all[i + 1] ?? '')));
  const mine = parts(String(word));
  const score = (s) => [...parts(s)].filter((p) => mine.has(p)).length / Math.max(mine.size, s.length);
  return known.toSorted((a, b) => score(b) - score(a))[0];
}
const unknown = (word) => `there is no substance "${word}". Did you mean "${nearest(word)}"? The names are: ${known.join(', ')}`;

function rectangle(box, where, wrong) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(whole)) return void wrong.push(`${where} is [left, top, width, height] in whole cells`);
  const [x, y, w, h] = box;
  if (w < 1 || h < 1) wrong.push(`${where} is ${w} wide and ${h} high: both are at least 1`);
  else if (x < 0 || y < 0 || x + w > WIDTH || y + h > HEIGHT) wrong.push(`${where} reaches ${x + w}, ${y + h}, and the world is ${WIDTH} wide and ${HEIGHT} high, with 0, 0 at the top left`);
}

/** What is wrong with a list of shapes. */
export function shapesWrong(shapes) {
  const wrong = [];
  if (!Array.isArray(shapes) || !shapes.length) return ['build is a list of shapes, such as { "put": "water", "box": [20, 200, 60, 40] }'];
  shapes.forEach((shape, i) => {
    const where = `build[${i}]`;
    if (!Object.hasOwn(NUMBER, shape?.put)) return void wrong.push(`${where}: ${unknown(shape?.put)}`);
    const drawn = Object.keys(SHAPES).filter((name) => shape[name] !== undefined);
    if (drawn.length !== 1) return void wrong.push(`${where} needs one of ${Object.keys(SHAPES).join(', ')}, and has ${drawn.length ? drawn.join(' and ') : 'none'}`);
    const { long, say } = SHAPES[drawn[0]];
    const numbers = shape[drawn[0]];
    if (!Array.isArray(numbers) || numbers.length !== long || !numbers.every(whole)) return void wrong.push(`${where}: ${drawn[0]} is ${say}, in whole cells`);
    if (['box', 'frame', 'cup'].includes(drawn[0])) rectangle(numbers, `${where}: ${drawn[0]}`, wrong);
    else if (drawn[0] === 'disc' && (numbers[2] < 0 || numbers[2] > 144)) wrong.push(`${where}: a disc's radius is 0 to 144`);
    else if (numbers.slice(0, drawn[0] === 'disc' ? 2 : 4).some((n, at) => n < 0 || n >= (at % 2 ? HEIGHT : WIDTH)))
      wrong.push(`${where}: ${drawn[0]} leaves the world, which is ${WIDTH} wide and ${HEIGHT} high`);
    for (const [name, low, high] of [['thick', 1, 40], ['every', 1, 400], ['at', -200, 3000]])
      if (shape[name] !== undefined && !(shape[name] >= low && shape[name] <= high)) wrong.push(`${where}: ${name} is ${low} to ${high}`);
  });
  return wrong;
}

/** What is wrong with a puzzle, before it is tried. An empty list is a puzzle that can be opened. */
export function puzzleWrong(puzzle) {
  const wrong = shapesWrong(puzzle.build);
  if (!puzzle.name?.trim()) wrong.push('name is missing');
  if (!puzzle.say?.trim()) wrong.push('say is missing: one sentence that tells the player what to do');
  const give = Object.entries(puzzle.give ?? {});
  if (!give.length) wrong.push('give is empty: name at least one substance and how many cells of it, such as { "water": 400 }');
  for (const [name, most] of give) {
    if (!Object.hasOwn(NUMBER, name) || name === 'air') wrong.push(`give: ${name === 'air' ? 'air cannot be poured' : unknown(name)}`);
    else if (!whole(most) || most < 1 || most > 20000) wrong.push(`give: ${name} is a whole number of cells, 1 to 20000`);
  }
  for (const [name, list] of [['closed', puzzle.closed ?? []], ['open', puzzle.open ?? []]])
    if (!Array.isArray(list)) wrong.push(`${name} is a list of [left, top, width, height]`);
    else list.forEach((box, i) => rectangle(box, `${name}[${i}]`, wrong));
  if (!Array.isArray(puzzle.goals) || !puzzle.goals.length) wrong.push('goals is a list of what must be true at the same time, such as { "of": "water", "least": 200, "in": [20, 200, 60, 40] }');
  else puzzle.goals.forEach((goal, i) => goalWrong(goal, `goals[${i}]`, wrong));
  (puzzle.answer ?? []).forEach((stroke, i) => strokeWrong(stroke, `answer[${i}]`, puzzle.give ?? {}, wrong));
  return wrong;
}

function goalWrong(goal, where, wrong) {
  if (goal.in !== undefined) rectangle(goal.in, `${where}: in`, wrong);
  const limits = ['least', 'most', 'hotter', 'colder'].filter((name) => goal[name] !== undefined);
  if (limits.length !== 1) return void wrong.push(`${where} needs one of least, most, hotter, colder, and has ${limits.length ? limits.join(' and ') : 'none'}`);
  const [limit] = limits;
  const counts = limit === 'least' || limit === 'most';
  if (!Number.isFinite(goal[limit])) return void wrong.push(`${where}: ${limit} is a number, of ${counts ? 'cells' : '°C'}`);
  for (const name of [goal.of ?? []].flat()) if (!Object.hasOwn(NUMBER, name)) wrong.push(`${where}: ${unknown(name)}`);
  if (counts && goal.of === undefined) return void wrong.push(`${where}: of is missing, the substance to count`);
  if (!counts && goal.in === undefined) return void wrong.push(`${where}: in is missing, the place whose heat counts`);
  const [, , w, h] = goal.in ?? [0, 0, WIDTH, HEIGHT];
  if (limit === 'least' && goal.least > w * h) wrong.push(`${where} asks for ${goal.least} cells in a place that holds ${w * h}`);
  if (limit === 'least' && goal.least < 1) wrong.push(`${where}: least is 1 or more`);
  if (limit === 'most' && goal.most < 0) wrong.push(`${where}: most is 0 or more`);
}

function strokeWrong(stroke, where, give, wrong) {
  if (!Object.hasOwn(give, stroke.with)) wrong.push(`${where} pours "${stroke.with}", which give does not have`);
  const place = (p) => Array.isArray(p) && p.length === 2 && p.every(whole) && p[0] >= 0 && p[0] < WIDTH && p[1] >= 0 && p[1] < HEIGHT;
  if (!place(stroke.from) || (stroke.to !== undefined && !place(stroke.to))) wrong.push(`${where}: from and to are [x, y] inside the world`);
  if (!(whole(stroke.at) && stroke.at >= 0 && stroke.at <= 36000)) wrong.push(`${where}: at is the tick it starts at, 0 to 36000, and there are 60 in a second`);
  if (stroke.for !== undefined && !(whole(stroke.for) && stroke.for >= 1 && stroke.for <= 3600)) wrong.push(`${where}: for is how many ticks it lasts, 1 to 3600`);
  if (stroke.r !== undefined && !(whole(stroke.r) && stroke.r >= 0 && stroke.r <= 12)) wrong.push(`${where}: r is the brush, 0 to 12`);
}

/** What is wrong with a world's record. */
export function worldWrong(world) {
  const wrong = world.name?.trim() ? [] : ['name is missing'];
  if (world.build !== undefined && world.cells !== undefined) wrong.push('a world has build or cells, not both: cells is what the app itself saves');
  if (world.cells !== undefined) return wrong;
  return [...wrong, ...shapesWrong(world.build)];
}

export const nameOf = (id) => SUBSTANCES[NUMBER[id]].name;
