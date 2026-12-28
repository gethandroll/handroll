// A world as the app saves it: every cell's substance, data and heat, packed small enough for a record. Its grains keep no
// speed and no shade, so a world opened twice starts the same both times.
import { HEIGHT, WIDTH } from './engine.js';
import { SOURCE } from './sim.wasm.js';
import { NUMBER, SUBSTANCES } from './substances.js';

const SIZE = WIDTH * HEIGHT;
const MARK = 'q1:';
/** For a world kept as the page goes away, when there is no time to pack it. */
const LOOSE = 'r1:';
const textOf = (bytes) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
};
const bytesOf = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
/** Bytes packed small, as text, and back. */
const squeezed = async (bytes) => textOf(await pipe(bytes, new CompressionStream('deflate-raw')));
/** Gives up past `most` bytes: a little text can unpack to more than a phone holds. */
async function spread(text, most) {
  const reader = new Blob([bytesOf(text)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const bytes = new Uint8Array(most);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return bytes.subarray(0, length);
    if (length + value.length > most) {
      void reader.cancel().catch(() => {});
      throw new Error('too long');
    }
    bytes.set(value, length);
    length += value.length;
  }
}
const pipe = async (bytes, through) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through)).arrayBuffer());

function cellsOf(engine) {
  const bytes = new Uint8Array(SIZE * 3);
  for (let i = 0; i < SIZE; i++) {
    const [x, y] = [i % WIDTH, (i / WIDTH) | 0];
    bytes[i] = engine.kindAt(x, y);
    bytes[SIZE + i] = engine.dataAt(x, y);
    // Sixteen degrees to a step, from -2028 to 2052 °C: what is hotter, as burning thermite is, is kept as that hot.
    bytes[SIZE * 2 + i] = Math.min(255, Math.round((engine.celsiusAt(x, y) - 20) / 16) + 128);
  }
  return bytes;
}
/** The world in the engine, as text. */
export const pack = async (engine) => MARK + (await squeezed(cellsOf(engine)));
/** The same at once, ten times as long: for this device only. */
export const packNow = (engine) => LOOSE + textOf(cellsOf(engine));

/** A puzzle under way, as its `whole`, so that it goes on from the very same tick. Longer, and for this device only. */
export const packGame = async ({ state, ...rest }) => ({ ...rest, source: SOURCE, state: await squeezed(state) });
export const packGameNow = ({ state, ...rest }) => ({ ...rest, source: SOURCE, loose: true, state: textOf(state) });
/** Reads it back, for an engine whose state is `size` bytes. A state means something only to the very simulation that made it. */
export async function readGame(kept, size) {
  const state = kept.source !== SOURCE ? new Uint8Array() : kept.loose ? bytesOf(kept.state) : await spread(kept.state, size);
  if (state.length !== size) throw new Error('This game was kept by another version of the app.');
  return { ...kept, state };
}

// ---- what a cell's data can be ----
// The simulation trusts it: an echo repeats the substance it names, and a bee steps by it. So a world that something else
// wrote is held to what the simulation itself makes, substance by substance. The rules beside each are in sim.ts.

const upTo = (most) => (data) => data <= most;
/** A charge in the upper half, 8 for a live one, and nothing in the lower. */
const charged = (data) => data >> 4 <= 8 && (data & 15) === 0;
const HOLDS = {
  echo: (data) => data === 0 || (data < SUBSTANCES.length && !['air', 'wall', 'echo', 'drain'].includes(SUBSTANCES[data].id)),
  soil: upTo(3),
  plant: upTo(53),
  gunpowder: upTo(1),
  nitro: upTo(1),
  fire: upTo(49),
  smoke: upTo(217),
  hydrogen: upTo(255),
  'carbon-dioxide': upTo(255),
  spark: upTo(5),
  metal: charged,
  gold: charged,
  brine: charged,
  'molten-metal': charged,
  // The lowest bit is the gold it has swallowed.
  mercury: (data) => charged(data & ~1),
  // How well fed, which way it looks, and for how long it has not breathed.
  ant: (data) => (data & 7) <= 2 && data >> 4 <= 14,
  fish: (data) => (data & 7) <= 2 && data >> 4 <= 14,
  // Asleep or not, and one of nine ways to go.
  bee: (data) => (data & 7) === 0 && data >> 4 <= 8,
};
// These keep how much of them is left to burn. Everything else keeps nothing.
for (const id of ['wood', 'coal', 'oil', 'fuse', 'thermite']) HOLDS[id] = upTo(SUBSTANCES[NUMBER[id]].burns.lasts);
const holds = SUBSTANCES.map((s) => HOLDS[s.id] ?? upTo(0));

/** Reads such text. Gives what `unpack` puts, or throws a sentence that says what is wrong with it. */
export async function read(text) {
  if (typeof text !== 'string' || !(text.startsWith(MARK) || text.startsWith(LOOSE))) throw new Error('cells is not a world this app saved. To write a world yourself, give it build, a list of shapes');
  let bytes;
  try {
    const rest = text.slice(MARK.length);
    bytes = text.startsWith(LOOSE) ? bytesOf(rest) : await spread(rest, SIZE * 3);
  } catch {
    throw new Error('cells is damaged: it cannot be unpacked');
  }
  if (bytes.length !== SIZE * 3) throw new Error('cells is damaged: it is not a whole world');
  if (bytes.subarray(0, SIZE).some((k) => k >= SUBSTANCES.length)) throw new Error('cells holds a substance this version of the app does not know. Update the app');
  for (let i = 0; i < SIZE; i++)
    if (!holds[bytes[i]](bytes[SIZE + i])) throw new Error(`cells is damaged: the ${SUBSTANCES[bytes[i]].name.toLowerCase()} at ${i % WIDTH}, ${(i / WIDTH) | 0} is in a state it cannot be in`);
  return bytes;
}

/** Puts a world that `read` gave into the engine. */
export function unpack(engine, bytes) {
  engine.clear();
  for (let i = 0; i < SIZE; i++) engine.put(i % WIDTH, (i / WIDTH) | 0, bytes[i], bytes[SIZE + i], (bytes[SIZE * 2 + i] - 128) * 128);
}
