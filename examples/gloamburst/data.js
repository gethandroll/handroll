// Everything in Gloamburst that is a number or a name: tools, charms, creatures, lanterns, nights and the run's timetable.
// The rules that read it are in sim.js, tools.js and greats.js.

/** The level a tool has once it is blended with its partner charm. */
export const BLEND = 6;
export const TOOL_TOP = 5;
export const CHARM_TOP = 3;

/**
 * The twelve tools. `stats` holds a value for each level, the sixth being the blend's. `with` names the charm it blends
 * with. Distances are in units (a phone's screen is about 400 across), times in seconds.
 */
export const TOOLS = {
  flies: {
    name: 'Glowflies',
    line: 'Fly out, seek what is near and burst on it.',
    with: 'tinder',
    blend: ['Wildfire', 'A fly that fells a creature flies on, and sets alight all it touches.'],
    stats: { power: [9, 11, 13, 15, 18, 23], count: [2, 3, 4, 5, 6, 8], size: [10, 16, 20, 24, 28, 32], every: [1.3, 1.25, 1.2, 1.1, 1, 0.85] },
  },
  sickle: {
    name: 'Moon Sickle',
    line: 'Thrown at what is nearest. Cuts going out and coming back.',
    with: 'coin',
    blend: ['Harvest Moon', 'Grows with each creature it fells, until you catch it.'],
    stats: { power: [15, 18, 21, 25, 29, 34], count: [1, 1, 2, 2, 3, 3], size: [22, 22, 24, 27, 30, 34], every: [1.9, 1.8, 1.7, 1.6, 1.5, 1.35] },
  },
  kite: {
    name: 'Kite',
    line: 'Swings behind you on a string. Turn hard to whip it.',
    with: 'soles',
    blend: ['Dragon Kite', 'A long tail follows the kite, and all of it cuts.'],
    stats: { power: [16, 21, 27, 34, 42, 43], size: [22, 25, 28, 32, 36, 40], length: [85, 92, 100, 108, 116, 125] },
  },
  brambles: {
    name: 'Brambles',
    line: 'Grow where you have walked. They hold and scratch.',
    with: 'bloom',
    blend: ['Rose Maze', 'Each patch ends in a burst of thorns.'],
    stats: { power: [6, 7, 9, 11, 13, 15], size: [38, 42, 46, 51, 56, 62], every: [1.7, 1.55, 1.4, 1.25, 1.1, 1], last: [4, 4.5, 5, 5.5, 6, 6] },
  },
  storm: {
    name: 'Storm Jar',
    line: 'Lightning leaps from creature to creature, and singes what is beside them.',
    with: 'string',
    blend: ['Thunder Loom', 'The lightning forks at every creature it strikes.'],
    stats: { power: [19, 24, 30, 36, 43, 50], jumps: [4, 5, 6, 8, 10, 22], size: [16, 20, 24, 28, 32, 32], every: [1.7, 1.6, 1.5, 1.4, 1.3, 1.25] },
  },
  bell: {
    name: 'Tide Bell',
    line: 'A ring of sound that throws creatures back.',
    with: 'shell',
    blend: ['Drowned Bell', 'The ring comes back in, and strikes again.'],
    stats: { power: [14, 16, 19, 22, 26, 28], size: [120, 128, 140, 155, 170, 190], every: [2.1, 2.05, 2, 1.95, 1.9, 1.8] },
  },
  carp: {
    name: 'Lantern Carp',
    line: 'Swim round you and bite what comes close.',
    with: 'jar',
    blend: ['Golden Shoal', 'A second ring swims the other way.'],
    stats: { power: [15, 17, 19, 21, 24, 28], count: [3, 3, 4, 5, 6, 8], size: [13, 14, 15, 16, 17, 18] },
  },
  beam: {
    name: 'Lighthouse',
    line: 'A beam of light turns round you and burns through all.',
    with: 'lens',
    blend: ['High Noon', 'Three beams, all of them wide.'],
    stats: { power: [8, 10, 12, 14, 17, 15], length: [175, 195, 215, 235, 260, 280], size: [11, 13, 15, 17, 19, 24], turn: [1.5, 1.6, 1.7, 1.8, 1.9, 1.5] },
  },
  rockets: {
    name: 'Fireworks',
    line: 'Rise, and burst where the crowd is thickest.',
    with: 'glass',
    blend: ['Grand Finale', 'Each burst throws out four more.'],
    stats: { power: [19, 23, 28, 34, 41, 48], count: [1, 2, 2, 3, 3, 4], size: [46, 50, 55, 60, 66, 70], every: [2.1, 2.1, 1.9, 1.9, 1.7, 1.7] },
  },
  fox: {
    name: 'Ember Fox',
    line: 'Hunts on its own, and always comes home.',
    with: 'coat',
    blend: ['Fox Court', 'Four foxes, and each bite is a blast.'],
    stats: { power: [17, 21, 25, 30, 36, 37], count: [1, 1, 2, 2, 3, 4], size: [24, 26, 28, 30, 32, 44] },
  },
  breath: {
    name: 'Winter Breath',
    line: 'Breathes cold on what is nearest. Chilled things are slow.',
    with: 'fern',
    blend: ['Deep Winter', 'You breathe all ways at once, and what you breathe on freezes.'],
    stats: { power: [9, 12, 16, 21, 27, 32], size: [130, 142, 154, 168, 184, 170], every: [1.15, 1.1, 1.05, 1, 0.9, 1] },
  },
  drum: {
    name: 'Step Drum',
    line: 'Every few steps you take shake the ground.',
    with: 'still',
    blend: ['Heart of the Hill', 'It beats while you stand still, too.'],
    stats: { power: [18, 22, 27, 33, 39, 46], size: [84, 88, 92, 96, 104, 118], steps: [100, 98, 95, 92, 88, 84] },
  },
};

/** The twelve charms, each with a value for its three levels, which its line shows at `{}`. A charm changes how every tool works, not one of them. */
export const CHARMS = {
  lens: { name: 'Big Lens', line: 'Tools reach {} wider.', v: [0.16, 0.3, 0.42] },
  shell: { name: 'Echo Shell', line: 'Tools strike a second time, at {} strength.', v: [0.25, 0.38, 0.5] },
  tinder: { name: 'Tinderbox', line: 'Hits set alight, for {} more damage.', v: [0.45, 0.72, 1] },
  fern: { name: 'Frost Fern', line: 'Hits chill. The chilled are slow, and take {} more damage.', v: [0.07, 0.12, 0.18] },
  soles: { name: 'Swift Soles', line: 'Walk {} faster, and hit {} harder while you walk.', v: [0.13, 0.22, 0.31] },
  still: { name: 'Still Stone', line: 'Stand still, and tools work up to {} faster.', v: [0.55, 0.95, 1.35] },
  glass: { name: 'Glass Heart', line: 'Hit {} harder. Each level of this costs a tenth of your light.', v: [0.28, 0.5, 0.72] },
  string: { name: 'Red String', line: 'Two creatures beside the one you hit take {} of it.', v: [0.2, 0.34, 0.48] },
  jar: { name: 'Spark Jar', line: 'Sparks you gather make tools up to {} faster.', v: [0.6, 1, 1.35] },
  bloom: { name: 'Night Bloom', line: 'Felled creatures burst {} of the time.', v: [0.1, 0.17, 0.24] },
  coat: { name: 'Thorn Coat', line: 'Take {} less from hits, and strike back at all around.', v: [0.2, 0.33, 0.45] },
  coin: { name: 'Lucky Coin', line: '{} of hits land three times as hard.', v: [0.13, 0.21, 0.29] },
};

/** The tool a charm blends with. */
export const PARTNER = Object.fromEntries(Object.entries(TOOLS).map(([id, tool]) => [tool.with, id]));

/** What a number on a tool's card is called. */
export const LABELS = {
  power: 'Damage',
  count: 'How many',
  jumps: 'Leaps',
  size: 'Wider',
  length: 'Longer',
  last: 'Lasts longer',
  turn: 'Turns faster',
  every: 'More often',
  steps: 'More often',
};

/** The creatures. `move` names how it comes for you; the drawings are in art.js under the same names. */
export const KINDS = [
  { id: 'snuffer', name: 'Snuffer', hp: 11, speed: 50, r: 11, bite: 7, spark: 1, move: 'walk' },
  { id: 'flitter', name: 'Flitter', hp: 7, speed: 84, r: 9, bite: 6, spark: 1, move: 'flutter' },
  { id: 'inkcap', name: 'Inkcap', hp: 24, speed: 66, r: 12, bite: 8, spark: 2, move: 'hop' },
  { id: 'burr', name: 'Burr', hp: 30, speed: 40, r: 12, bite: 11, spark: 3, move: 'charge' },
  { id: 'spitter', name: 'Spitter', hp: 26, speed: 46, r: 12, bite: 7, spark: 3, move: 'spit' },
  { id: 'stumpjaw', name: 'Stumpjaw', hp: 120, speed: 40, r: 19, bite: 14, spark: 6, move: 'walk' },
  { id: 'keyhole', name: 'Keyhole', hp: 36, speed: 80, r: 11, bite: 10, spark: 2, move: 'walk' },
  { id: 'velvet', name: 'Old Velvet', hp: 4400, speed: 0, r: 46, bite: 14, spark: 0, move: 'great' },
  { id: 'warden', name: 'The Bell Warden', hp: 16500, speed: 0, r: 50, bite: 18, spark: 0, move: 'great' },
  { id: 'dark', name: 'The Last Dark', hp: 58000, speed: 0, r: 56, bite: 20, spark: 0, move: 'great' },
];
export const KIND = Object.fromEntries(KINDS.map((kind, i) => [kind.id, i]));

/** The night's timetable: from each second on, how many creatures it wants around you, and which. */
export const WAVES = [
  { at: 0, want: 36, kinds: { snuffer: 1 } },
  { at: 28, want: 50, kinds: { snuffer: 3, flitter: 1 } },
  { at: 70, want: 62, kinds: { snuffer: 2, flitter: 2 } },
  { at: 110, want: 85, kinds: { snuffer: 3, flitter: 2, inkcap: 1.4 } },
  { at: 155, want: 150, kinds: { flitter: 3, inkcap: 1.5, snuffer: 3, burr: 0.4 } },
  { at: 250, want: 90, kinds: { snuffer: 3, spitter: 0.35, inkcap: 1 } },
  { at: 285, want: 240, kinds: { snuffer: 4, flitter: 3, spitter: 0.3, burr: 0.5 } },
  { at: 330, want: 370, kinds: { inkcap: 3, flitter: 4, stumpjaw: 0.3, burr: 0.5 } },
  { at: 385, want: 540, kinds: { snuffer: 5, flitter: 4, inkcap: 2, stumpjaw: 0.35, spitter: 0.25 } },
  { at: 475, want: 240, kinds: { keyhole: 3, flitter: 2 } },
  { at: 510, want: 460, kinds: { keyhole: 3, snuffer: 4, burr: 0.5, spitter: 0.2 } },
  { at: 545, want: 520, kinds: { keyhole: 3, flitter: 5, inkcap: 2, stumpjaw: 0.3 } },
  { at: 580, want: 700, kinds: { keyhole: 3, flitter: 5, snuffer: 3, burr: 0.4, stumpjaw: 0.3 } },
  { at: 605, want: 1000, kinds: { keyhole: 4, flitter: 5, snuffer: 5, burr: 0.4, stumpjaw: 0.3 } },
  { at: 625, want: 1500, kinds: { flitter: 6, keyhole: 4, snuffer: 6, stumpjaw: 0.35 } },
];

/** What happens once, at its second: a great creature, a crowned one, or a shape the crowd comes in. */
export const MOMENTS = [
  { at: 60, what: 'crown' },
  { at: 100, what: 'stream' },
  { at: 125, what: 'crown' },
  { at: 172, what: 'ring' },
  { at: 210, what: 'great', kind: 'velvet' },
  { at: 270, what: 'crown' },
  { at: 305, what: 'stream' },
  { at: 345, what: 'crown' },
  { at: 365, what: 'ring' },
  { at: 405, what: 'stream' },
  { at: 435, what: 'great', kind: 'warden' },
  { at: 500, what: 'crown' },
  { at: 535, what: 'ring' },
  { at: 565, what: 'crown' },
  { at: 590, what: 'stream' },
  { at: 615, what: 'crown' },
  { at: 660, what: 'great', kind: 'dark' },
];
export const GREATS = MOMENTS.filter((moment) => moment.what === 'great').map(({ at, kind }) => ({ at, kind }));

/**
 * The lanterns, each a way to begin. `deed` is what lights it for good, in one run; the first needs none.
 * `might`, `life`, `speed`, `light` and `singe` multiply; `tools` and `charms` are how many it holds.
 */
export const LANTERNS = {
  tin: { name: 'Tin Lantern', line: 'Pick any first tool.', deed: '' },
  paper: { name: 'Paper Lantern', line: 'Quick and thin. Begins with the Kite.', tool: 'kite', speed: 1.14, life: 0.8, deed: 'keep your light for four minutes' },
  storm: { name: 'Storm Lantern', line: 'It flashes: all in its light are struck. Begins with the Storm Jar.', tool: 'storm', flash: true, deed: 'fell the first great creature, Old Velvet' },
  coal: { name: 'Coal Lantern', line: 'Slow and stout. Begins with the Step Drum.', tool: 'drum', speed: 0.92, life: 1.35, deed: 'make three blends' },
  glass: { name: 'Glass Lantern', line: 'Its own light burns three times as hot. Begins with the Lighthouse.', tool: 'beam', light: 1.2, singe: 3, life: 0.9, deed: 'see the dawn' },
  moon: { name: 'Moon Lantern', line: 'Five tools, three charms. Begins with the Moon Sickle.', tool: 'sickle', tools: 5, charms: 3, deed: 'see the dawn of a Quick night' },
};

/** Harder nights: seeing the dawn on one opens the next. */
export const NIGHTS = [
  { name: 'Plain night', line: 'As it should be.', hp: 1, bite: 1, speed: 1 },
  { name: 'Quick night', line: 'They are quicker, and a little stronger.', hp: 1.12, bite: 1.1, speed: 1.12 },
  { name: 'Tough night', line: 'They are tougher, too.', hp: 1.4, bite: 1.15, speed: 1.14 },
  { name: 'Biting night', line: 'They bite harder.', hp: 1.55, bite: 1.45, speed: 1.16 },
  { name: 'Longest night', line: 'All of it, and more.', hp: 1.95, bite: 1.6, speed: 1.22 },
];
