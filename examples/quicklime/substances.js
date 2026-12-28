// What there is and what happens when two of them meet: the one table that the simulation, the tray, the book and the check
// of an agent's puzzle all read. To add a substance, add a row at the end of SUBSTANCES; a row's place is its number in the
// simulation and in saved worlds, so rows never move. To add a meeting, add a row to MEETINGS.

/** How a substance moves. */
export const AIR = 0;
export const SOLID = 1;
export const GRAIN = 2;
export const LIQUID = 3;
export const GAS = 4;
export const CREATURE = 5;

/**
 * @typedef {object} Substance
 * @property {string} id Its name in a record, such as `molten-metal`.
 * @property {string} name
 * @property {number} form
 * @property {[string, string]} colors Its grains are shades between the two.
 * @property {string} about One sentence for the book.
 * @property {number} [heavy] What sinks through what: air is 30, water 100.
 * @property {number} [flow] A liquid's cells of flow a tick; the chance of 16 that a grain slides off a slope.
 * @property {number} [carries] How well it passes heat on, 0 to 120.
 * @property {number} [at] Its temperature when poured, in °C. 20 when left out.
 * @property {[number, string]} [hot] Above this many °C it turns into that.
 * @property {[number, string]} [cold] Below this many °C it turns into that.
 * @property {{ at: number, heat: number, lasts: number, ash?: string }} [burns] Catches at `at` °C, burns at `heat` °C.
 * @property {[number, string]} [breaks] Under this much pressure it breaks into that.
 * @property {number} [glow] Light it gives, 0 to 120.
 * @property {number} [pour] The chance of 255 that a place under the brush is filled each tick. 255, a solid, when left out.
 * @property {boolean} [wire] Carries a spark.
 * @property {boolean} [food] Slime grows over it.
 */

/** @type {Substance[]} */
export const SUBSTANCES = [
  { id: 'air', name: 'Air', form: AIR, colors: ['#1c0b3d', '#1c0b3d'], heavy: 30, carries: 3, about: 'Nothing at all, though it carries heat and wind.' },
  { id: 'wall', name: 'Wall', form: SOLID, colors: ['#8d83ad', '#a59bc4'], heavy: 255, carries: 0, about: 'Nothing melts, breaks or eats it, and no heat goes through.' },
  { id: 'stone', name: 'Stone', form: SOLID, colors: ['#66718c', '#8390ab'], heavy: 250, carries: 50, hot: [1250, 'lava'], breaks: [190, 'sand'], about: 'Melts to lava. Heated and then wetted, it cracks to sand.' },
  { id: 'limestone', name: 'Limestone', form: SOLID, colors: ['#f2e6b8', '#fff7d6'], heavy: 250, carries: 90, hot: [450, 'quicklime'], breaks: [170, 'sand'], about: 'Fizzes in acid. Burned, it is quicklime.' },
  { id: 'wood', name: 'Wood', form: SOLID, colors: ['#c4662a', '#e08338'], heavy: 240, carries: 14, burns: { at: 280, heat: 780, lasts: 90, ash: 'ash' }, breaks: [260, 'ash'], food: true, about: 'Burns in air. Cooked where no air gets in, it is coal.' },
  { id: 'metal', name: 'Metal', form: SOLID, colors: ['#5f8fc9', '#86b4ea'], heavy: 252, carries: 120, hot: [1450, 'molten-metal'], wire: true, about: 'Carries heat and sparks. Brine makes it rust.' },
  { id: 'glass', name: 'Glass', form: SOLID, colors: ['#5fe3e0', '#a7fff5'], heavy: 250, carries: 20, hot: [900, 'molten-glass'], breaks: [40, 'sand'], about: 'Acid does nothing to it. Pressure does.' },
  { id: 'ice', name: 'Ice', form: SOLID, colors: ['#6fcdf5', '#a5e4ff'], heavy: 90, carries: 40, at: -25, hot: [1, 'water'], breaks: [110, 'snow'], about: 'Melts to water, and salt melts it in the cold.' },
  { id: 'gold', name: 'Gold', form: GRAIN, colors: ['#ffc400', '#ffe95c'], heavy: 220, flow: 10, carries: 110, pour: 90, wire: true, about: 'Nothing harms it. Mercury swallows it, and gives it back.' },
  { id: 'fuse', name: 'Fuse', form: SOLID, colors: ['#ff5fa8', '#ff8fc4'], heavy: 240, carries: 26, burns: { at: 130, heat: 800, lasts: 2 }, about: 'Burns along its length, slowly enough to run.' },
  { id: 'battery', name: 'Battery', form: SOLID, colors: ['#16c79a', '#ffe600'], heavy: 252, carries: 4, glow: 20, about: 'Sends a spark into whatever carries one, again and again.' },
  { id: 'echo', name: 'Echo', form: SOLID, colors: ['#b14cff', '#e08bff'], heavy: 252, carries: 0, glow: 34, about: 'Repeats for ever the first thing that touches it.' },
  { id: 'drain', name: 'Drain', form: SOLID, colors: ['#0a0414', '#43246b'], heavy: 252, carries: 0, about: 'What touches it is gone.' },
  { id: 'sand', name: 'Sand', form: GRAIN, colors: ['#ffb833', '#ffd873'], heavy: 160, flow: 12, carries: 36, pour: 90, hot: [700, 'molten-glass'], about: 'Melts to glass.' },
  { id: 'soil', name: 'Soil', form: GRAIN, colors: ['#8c4a3a', '#a85c46'], heavy: 150, flow: 7, carries: 14, pour: 90, about: 'Drinks water. A seed on wet soil comes up.' },
  { id: 'salt', name: 'Salt', form: GRAIN, colors: ['#ffd6ec', '#ffffff'], heavy: 140, flow: 13, carries: 16, pour: 90, about: 'Melts ice, makes brine, and is death to slime.' },
  { id: 'coal', name: 'Coal', form: GRAIN, colors: ['#2e2a45', '#4a4468'], heavy: 145, flow: 7, carries: 45, pour: 90, burns: { at: 420, heat: 1180, lasts: 250, ash: 'ash' }, about: 'Slow to catch, and then hot for a long time.' },
  { id: 'ash', name: 'Ash', form: GRAIN, colors: ['#a7a0b8', '#c6c0d4'], heavy: 110, flow: 11, carries: 8, pour: 80, about: 'What a fire leaves. Plants feed on it.' },
  { id: 'rust', name: 'Rust', form: GRAIN, colors: ['#e2502b', '#ff7a45'], heavy: 170, flow: 9, carries: 70, pour: 90, about: 'With hot coal it is metal again.' },
  { id: 'gunpowder', name: 'Gunpowder', form: GRAIN, colors: ['#5a4f86', '#7d70b0'], heavy: 140, flow: 11, carries: 20, pour: 90, about: 'One spark and all of it goes.' },
  { id: 'thermite', name: 'Thermite', form: GRAIN, colors: ['#c0305f', '#ff9ab8'], heavy: 180, flow: 9, carries: 60, pour: 90, burns: { at: 620, heat: 2500, lasts: 60, ash: 'molten-metal' }, about: 'Hard to light, hot enough to melt anything but a wall.' },
  { id: 'quicklime', name: 'Quicklime', form: GRAIN, colors: ['#d8ff3e', '#f3ffb0'], heavy: 155, flow: 10, carries: 24, pour: 90, about: 'Boils the water it touches, and sets as stone afterwards.' },
  { id: 'snow', name: 'Snow', form: GRAIN, colors: ['#e8f6ff', '#ffffff'], heavy: 70, flow: 5, carries: 12, pour: 80, at: -12, hot: [1, 'water'], about: 'Steam that froze, or ice that was crushed.' },
  { id: 'seed', name: 'Seed', form: GRAIN, colors: ['#ffef9e', '#d9b24a'], heavy: 120, flow: 8, carries: 10, pour: 7, burns: { at: 200, heat: 500, lasts: 20 }, food: true, about: 'Wants wet soil and a little room above.' },
  { id: 'water', name: 'Water', form: LIQUID, colors: ['#1f8fff', '#37a6ff'], heavy: 100, flow: 34, carries: 60, pour: 90, hot: [100, 'steam'], cold: [-2, 'ice'], about: 'Pure water does not carry a spark.' },
  { id: 'brine', name: 'Brine', form: LIQUID, colors: ['#12bfb2', '#3ad9c8'], heavy: 112, flow: 34, carries: 60, pour: 90, hot: [106, 'steam'], cold: [-60, 'ice'], wire: true, about: 'Salt water. It carries a spark, and leaves salt when it boils.' },
  { id: 'oil', name: 'Oil', form: LIQUID, colors: ['#8d1f6b', '#b32c86'], heavy: 80, flow: 22, carries: 20, pour: 90, burns: { at: 200, heat: 820, lasts: 40 }, about: 'Floats, burns, and is best kept away from acid.' },
  { id: 'acid', name: 'Acid', form: LIQUID, colors: ['#5dff2e', '#a5ff57'], heavy: 105, flow: 30, carries: 60, pour: 80, hot: [180, 'smoke'], glow: 26, about: 'Eats most things. Not glass, not gold.' },
  { id: 'mortar', name: 'Mortar', form: LIQUID, colors: ['#e7d9a0', '#f6ecc4'], heavy: 170, flow: 1, carries: 30, pour: 90, hot: [500, 'limestone'], about: 'Wet lime. Left alone it sets as limestone.' },
  { id: 'lava', name: 'Lava', form: LIQUID, colors: ['#ff4a12', '#ff9d1e'], heavy: 200, flow: 1, carries: 60, pour: 90, at: 1950, cold: [700, 'stone'], glow: 105, about: 'Molten stone. It cools from the outside in.' },
  { id: 'molten-glass', name: 'Molten glass', form: LIQUID, colors: ['#ff8a5c', '#ffd08a'], heavy: 165, flow: 1, carries: 30, pour: 90, at: 1500, cold: [520, 'glass'], glow: 80, about: 'Cools to glass, or to sand if you hurry it.' },
  { id: 'molten-metal', name: 'Molten metal', form: LIQUID, colors: ['#ffe14d', '#fff6bf'], heavy: 215, flow: 3, carries: 90, pour: 90, at: 2000, cold: [1150, 'metal'], glow: 120, wire: true, about: 'Pour it where the metal should be.' },
  { id: 'mercury', name: 'Mercury', form: LIQUID, colors: ['#8e9cc4', '#dfe8ff'], heavy: 214, flow: 9, carries: 100, pour: 90, hot: [357, 'smoke'], wire: true, about: 'So heavy that stone would float. It carries a spark.' },
  { id: 'nitro', name: 'Nitro', form: LIQUID, colors: ['#ff2e7e', '#ff6aa6'], heavy: 108, flow: 14, carries: 30, pour: 80, glow: 14, about: 'A fall, a knock or a flame, and it is gone with everything near.' },
  { id: 'cryo', name: 'Cryo', form: LIQUID, colors: ['#7f8dff', '#b9c4ff'], heavy: 85, flow: 30, carries: 70, pour: 90, at: -196, hot: [-150, 'air'], about: 'Air so cold that it is a liquid.' },
  { id: 'steam', name: 'Steam', form: GAS, colors: ['#a9c7ff', '#d8e6ff'], heavy: 10, carries: 1, pour: 60, at: 170, cold: [72, 'water'], about: 'Shut in, it pushes. Cooled, it rains.' },
  { id: 'smoke', name: 'Smoke', form: GAS, colors: ['#5b4d78', '#75679a'], heavy: 18, carries: 8, pour: 60, at: 120, about: 'Puts bees to sleep.' },
  { id: 'hydrogen', name: 'Hydrogen', form: GAS, colors: ['#ff9ae8', '#ffc4f3'], heavy: 4, carries: 16, pour: 60, about: 'Goes to the ceiling and waits there for a flame.' },
  { id: 'carbon-dioxide', name: 'Carbon dioxide', form: GAS, colors: ['#5f6f9e', '#7a8bbd'], heavy: 42, carries: 8, pour: 60, about: 'Heavier than air. It lies in a hollow and puts fires out.' },
  { id: 'fire', name: 'Fire', form: GAS, colors: ['#ff5a00', '#ffd000'], heavy: 12, carries: 40, pour: 60, at: 900, glow: 120, about: 'Wants air, and something to eat.' },
  { id: 'spark', name: 'Spark', form: GAS, colors: ['#fff36b', '#ffffff'], heavy: 30, carries: 30, pour: 30, at: 600, glow: 127, about: 'Runs along metal, gold, brine and mercury.' },
  { id: 'plant', name: 'Plant', form: SOLID, colors: ['#1fc24a', '#5ae04b'], heavy: 240, carries: 16, pour: 200, burns: { at: 190, heat: 620, lasts: 26, ash: 'ash' }, breaks: [150, 'air'], food: true, about: 'Drinks water, breathes carbon dioxide, and grows.' },
  { id: 'bloom', name: 'Bloom', form: SOLID, colors: ['#ff3d9a', '#ffb0e0'], heavy: 240, carries: 16, pour: 60, burns: { at: 190, heat: 620, lasts: 14 }, breaks: [120, 'air'], food: true, about: 'Opens at the top of a plant. A bee on it makes seed.' },
  { id: 'slime', name: 'Slime', form: LIQUID, colors: ['#9b3dff', '#c266ff'], heavy: 125, flow: 1, carries: 16, pour: 80, burns: { at: 240, heat: 560, lasts: 20 }, glow: 18, about: 'Grows over whatever once lived. Fears salt and lime.' },
  { id: 'ant', name: 'Ant', form: CREATURE, colors: ['#ff3b30', '#ff6b52'], heavy: 130, carries: 16, pour: 3, burns: { at: 90, heat: 400, lasts: 8 }, food: true, about: 'Digs through sand and soil, climbs, and eats seed and plants.' },
  { id: 'bee', name: 'Bee', form: CREATURE, colors: ['#ffd000', '#ffef70'], heavy: 30, carries: 16, pour: 3, burns: { at: 90, heat: 400, lasts: 8 }, food: true, glow: 12, about: 'Goes from bloom to bloom. Seeds fall where it has been.' },
  { id: 'fish', name: 'Fish', form: CREATURE, colors: ['#ff8a00', '#ffb84d'], heavy: 100, carries: 30, pour: 3, burns: { at: 90, heat: 400, lasts: 8 }, food: true, about: 'Eats ants, seeds and slime. Out of water it does not last.' },
];

/** The number of each substance by its id. */
export const NUMBER = Object.fromEntries(SUBSTANCES.map((s, i) => [s.id, i]));

/**
 * @typedef {object} Meeting
 * @property {string} a
 * @property {string} b
 * @property {number} often The chance, in a thousand, each time the two are looked at together: about 15 times a second a side.
 * @property {string | null} toA What `a` becomes, or null for what it was.
 * @property {string | null} toB
 * @property {string} [say] What the book says of it. One without it is not in the book.
 * @property {number} [heat] °C added to both.
 * @property {number} [push] Pressure it adds.
 * @property {number} [above] Only when one of the two is at least this hot, in °C.
 * @property {string} [sound]
 */

/** @type {(a: string, b: string, often: number, toA: string | null, toB: string | null, say?: string, more?: Partial<Meeting>) => Meeting} */
const meet = (a, b, often, toA, toB, say, more) => ({ a, b, often, toA, toB, say, ...more });

/** @type {Meeting[]} */
export const MEETINGS = [
  meet('quicklime', 'water', 420, 'mortar', 'steam', 'Quicklime boils the water that wets it, and is mortar.', { heat: 240, push: 14, sound: 'hiss' }),
  meet('quicklime', 'brine', 420, 'mortar', 'steam', undefined, { heat: 240, push: 14, sound: 'hiss' }),
  meet('quicklime', 'ice', 120, 'mortar', 'water', 'Quicklime burns its way into ice.', { heat: 160, sound: 'hiss' }),
  meet('quicklime', 'snow', 160, 'mortar', 'water', undefined, { heat: 160, sound: 'hiss' }),
  meet('quicklime', 'carbon-dioxide', 60, 'limestone', 'air', 'Quicklime takes carbon dioxide back and is limestone.'),
  meet('quicklime', 'slime', 200, null, 'air', 'Quicklime eats slime away.', { heat: 30, sound: 'hiss' }),
  meet('quicklime', 'acid', 300, 'brine', 'air', 'Quicklime and acid cancel out, and leave salt water.', { heat: 200, sound: 'hiss' }),
  meet('mortar', 'carbon-dioxide', 250, 'limestone', 'air', 'Mortar sets at once in carbon dioxide.'),
  meet('water', 'lava', 500, 'steam', 'stone', 'Water turns lava to stone and flies off as steam.', { push: 10, sound: 'hiss' }),
  meet('brine', 'lava', 500, 'steam', 'stone', undefined, { push: 10, sound: 'hiss' }),
  meet('water', 'molten-metal', 400, 'steam', 'metal', 'Molten metal, quenched.', { push: 18, sound: 'hiss' }),
  meet('water', 'molten-glass', 400, 'steam', 'sand', 'Glass cooled in a hurry falls to sand.', { push: 10, sound: 'hiss' }),
  meet('water', 'glass', 300, null, 'sand', 'Hot glass, wetted, shatters.', { above: 280, sound: 'crack' }),
  meet('water', 'stone', 260, 'steam', 'sand', 'Heat stone, wet it, and it cracks to sand.', { above: 330, sound: 'crack' }),
  meet('cryo', 'glass', 90, 'air', 'sand', 'Glass cannot bear cryo when it is hot.', { above: 120, sound: 'crack' }),
  meet('water', 'fire', 500, 'steam', 'air', 'Water puts fire out.', { sound: 'hiss' }),
  meet('brine', 'fire', 500, 'steam', 'air', undefined, { sound: 'hiss' }),
  meet('carbon-dioxide', 'fire', 700, null, 'smoke', 'Carbon dioxide smothers fire.'),
  meet('water', 'salt', 300, 'brine', 'air', 'Salt goes into water and makes brine.'),
  meet('salt', 'ice', 160, 'air', 'brine', 'Salt melts ice, however cold it is.', { sound: 'fizz' }),
  meet('salt', 'snow', 220, 'air', 'brine'),
  meet('salt', 'slime', 500, 'air', 'air', 'Salt dries slime up to nothing.', { sound: 'fizz' }),
  meet('salt', 'plant', 150, 'air', 'air', 'Salt withers plants.'),
  meet('brine', 'plant', 14, null, 'ash', 'Brine withers plants.'),
  meet('brine', 'metal', 1.2, null, 'rust', 'Brine rusts metal.'),
  meet('water', 'rust', 0, null, null),
  meet('rust', 'coal', 160, 'molten-metal', 'carbon-dioxide', 'Rust and hot coal make metal: this is smelting.', { above: 420, heat: 800, sound: 'hiss' }),
  meet('acid', 'limestone', 260, 'air', 'carbon-dioxide', 'Acid fizzes on limestone: carbon dioxide.', { push: 6, sound: 'fizz' }),
  meet('acid', 'mortar', 300, 'water', 'carbon-dioxide', undefined, { sound: 'fizz' }),
  meet('acid', 'metal', 90, 'hydrogen', 'air', 'Acid eats metal and gives off hydrogen.', { sound: 'fizz' }),
  meet('acid', 'rust', 200, 'water', 'air', undefined, { sound: 'fizz' }),
  meet('acid', 'oil', 40, 'nitro', 'air', 'Acid and oil make nitro. Stand back.', { heat: 8 }),
  meet('acid', 'ash', 200, 'brine', 'air', 'Ash tames acid: salt and water are left.', { sound: 'fizz' }),
  meet('acid', 'water', 4, 'water', null, 'Enough water thins acid to nothing.'),
  meet('acid', 'plant', 200, 'air', 'air', undefined, { sound: 'fizz' }),
  meet('mercury', 'gold', 200, null, 'mercury', 'Mercury swallows gold.'),
  meet('cryo', 'water', 300, 'air', 'ice', 'Cryo freezes water where it stands.', { sound: 'crack' }),
  meet('cryo', 'brine', 200, 'air', 'ice'),
  meet('cryo', 'steam', 500, null, 'snow', 'Steam in the cold is snow.'),
  meet('cryo', 'lava', 400, 'air', 'stone', undefined, { push: 12, sound: 'hiss' }),
  meet('cryo', 'fire', 500, null, 'air'),
  meet('plant', 'water', 34, null, 'plant', 'Plants drink water and grow.'),
  meet('plant', 'carbon-dioxide', 40, null, 'plant', 'Plants breathe carbon dioxide in.'),
  meet('plant', 'ash', 5, null, 'plant', 'Plants feed on ash.'),
  meet('brine', 'slime', 50, null, 'water', 'Brine is too salty for slime.'),
  meet('steam', 'metal', 60, 'water', null, 'Steam beads on metal.'),
  meet('slime', 'wood', 3, null, 'slime', 'Slime grows over wood.', { sound: 'glop' }),
  meet('slime', 'plant', 30, null, 'slime', 'Slime grows over plants.', { sound: 'glop' }),
  meet('slime', 'bloom', 30, null, 'slime'),
  meet('slime', 'seed', 40, null, 'slime'),
  meet('slime', 'ant', 60, null, 'slime', 'Slime catches ants.', { sound: 'glop' }),
  meet('slime', 'bee', 60, null, 'slime'),
  meet('slime', 'oil', 8, null, 'slime', 'Slime lives on spilt oil.', { sound: 'glop' }),
  meet('fish', 'slime', 500, null, 'water', 'Fish clean slime up.'),
  meet('fish', 'acid', 300, 'air', null),
  meet('gold', 'acid', 0, null, null),
];
/** Acid eats everything it has no row of its own with, but for these. */
const ACID_PROOF = ['air', 'wall', 'glass', 'gold', 'echo', 'drain', 'battery', 'salt', 'sand', 'molten-glass', 'brine', 'mercury', 'nitro', 'cryo', 'steam', 'smoke', 'hydrogen', 'carbon-dioxide', 'fire', 'spark', 'lava', 'molten-metal', 'ice', 'snow', 'thermite'];
for (const { id } of SUBSTANCES) {
  if (id === 'acid' || ACID_PROOF.includes(id) || MEETINGS.some((m) => [m.a, m.b].includes('acid') && [m.a, m.b].includes(id))) continue;
  MEETINGS.push(meet('acid', id, id === 'stone' ? 50 : 110, 'air', 'air', id === 'stone' ? 'Acid eats stone.' : id === 'wood' ? 'Acid eats wood.' : undefined, { heat: 6, sound: 'fizz' }));
}

/**
 * What else there is to find out: things one substance does by itself or under a spark, a flame or pressure. The number is
 * the one the simulation marks them with, so it does not change.
 */
export const EVENTS = {
  sprout: [128, 'seed', 'A seed on wet soil comes up.'],
  bloom: [129, 'plant', 'A plant that has grown up opens a bloom.'],
  pollen: [130, 'bee', 'A bee on a bloom: seed falls.'],
  sleep: [131, 'bee', 'Smoke puts a bee to sleep, and so does cold.'],
  antEats: [132, 'ant', 'Ants eat seeds, blooms and plants.'],
  antBorn: [133, 'ant', 'A well fed ant is soon two.'],
  fishEats: [134, 'fish', 'Fish eat ants and seeds.'],
  fishBorn: [135, 'fish', 'A well fed fish is soon two.'],
  fishDies: [136, 'fish', 'A fish out of water does not last.'],
  current: [137, 'spark', 'A spark runs along metal.'],
  electrolysis: [138, 'spark', 'A spark in brine frees hydrogen.'],
  bang: [139, 'gunpowder', 'Gunpowder goes off.'],
  knock: [140, 'nitro', 'Nitro goes off at a knock.'],
  hydrogenBurns: [141, 'hydrogen', 'Hydrogen burns to water.'],
  charcoal: [142, 'wood', 'Wood cooked without air is coal.'],
  amalgam: [143, 'mercury', 'Boil the mercury off and the gold is back.'],
  brineBoils: [144, 'brine', 'Brine boils away and leaves salt.'],
  sets: [145, 'mortar', 'Mortar sets as limestone.'],
  wetSoil: [146, 'soil', 'Soil drinks water.'],
  smother: [147, 'fire', 'A fire with no air goes out.'],
  drowned: [148, 'ant', 'Ants drown.'],
  meltsStone: [160, 'stone', 'Stone melts to lava.'],
  meltsMetal: [161, 'metal', 'Metal melts.'],
  meltsSand: [162, 'sand', 'Sand melts to glass.'],
  burnsLime: [163, 'limestone', 'Limestone, burned, is quicklime.'],
  rain: [164, 'steam', 'Steam cools and it rains.'],
  freezes: [165, 'water', 'Water freezes.'],
  glassSets: [166, 'molten-glass', 'Molten glass sets clear.'],
  lavaSets: [167, 'lava', 'Lava cools to stone.'],
  boils: [168, 'water', 'Water boils.'],
  burnsWood: [170, 'wood', 'Wood burns to ash.'],
  burnsCoal: [171, 'coal', 'Coal burns, long and hot.'],
  burnsOil: [172, 'oil', 'Oil burns on water.'],
  burnsThermite: [173, 'thermite', 'Thermite burns, and metal runs out of it.'],
  burnsLife: [174, 'plant', 'Living things burn.'],
  glassBreaks: [175, 'glass', 'Pressure bursts glass.'],
  stoneBreaks: [176, 'stone', 'More pressure bursts stone.'],
  iceBreaks: [177, 'ice', 'Ice, crushed, is snow.'],
};

/** Everything the book has a line for: the name it is kept by, the number the simulation marks, who takes part, and the line. */
export const FINDS = [
  ...MEETINGS.map((m, i) => ({ key: `${m.a}+${m.b}`, mark: i + 1, who: [m.a, m.b], say: m.say })).filter((f) => f.say),
  ...Object.entries(EVENTS).map(([key, [mark, who, say]]) => ({ key, mark: Number(mark), who: [String(who)], say: String(say) })),
];

/** The tray, by family: what people reach for first, then the rest by how it moves. */
export const FAMILIES = [
  { name: 'First', ids: ['sand', 'water', 'fire', 'lava', 'wood', 'stone', 'seed', 'spark'] },
  { name: 'Grains', ids: ['quicklime', 'gunpowder', 'salt', 'soil', 'coal', 'thermite', 'gold', 'rust', 'snow', 'ash'] },
  { name: 'Liquids', ids: ['acid', 'oil', 'nitro', 'cryo', 'mercury', 'brine', 'mortar', 'molten-metal', 'molten-glass'] },
  { name: 'Solids', ids: ['metal', 'glass', 'ice', 'limestone', 'fuse', 'battery', 'echo', 'drain', 'wall'] },
  { name: 'Gases', ids: ['hydrogen', 'steam', 'smoke', 'carbon-dioxide'] },
  { name: 'Life', ids: ['ant', 'bee', 'fish', 'plant', 'bloom', 'slime'] },
];
export const TRAY = FAMILIES.flatMap((f) => f.ids);
