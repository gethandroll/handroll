// What Marmalanche is made of: the fruit, the stalls and what each improvement does, the recipes, the streets and their
// spills. Numbers only the rules (sim.js) read, and the words the screens show beside them. No DOM, no clock.

export const COLS = 7;
export const ROWS = 11;
export const HZ = 30; // ticks a second
export const CLOTH = 20; // squares of clean tablecloth at the start

/**
 * The fruit. `hp` is how much squashing it takes, `speed` in steps a second, `coin` what it pays, `cloth` how many squares
 * of the tablecloth it ruins, `size` its radius in steps. `takes` changes what a kind of harm does to it. `into` is what it
 * bursts into. `value` is what it counts for when a spill is made up.
 */
export const FRUIT = {
  orange: { name: 'Orange', many: 'oranges', hp: 9, speed: 1.05, coin: 2, cloth: 1, size: 0.2, value: 1, tip: 'Plain and round. Anything stops it.' },
  lemon: { name: 'Lemon', many: 'lemons', hp: 7, speed: 1.75, coin: 2, cloth: 1, size: 0.17, value: 1.1, tip: 'Quick. Slow it down, or it is past before the second swing.' },
  cherry: { name: 'Cherry', many: 'cherries', hp: 4, speed: 1.3, coin: 1, cloth: 1, size: 0.11, value: 0.5, takes: { pop: 0.5 }, tip: 'Small and never alone. Hit many at once.' },
  grape: { name: 'Grape', many: 'grapes', hp: 9, speed: 0.95, coin: 2, cloth: 1, size: 0.13, value: 1.4, hops: true, takes: { pop: 0.4 }, tip: 'Bounces over stalls and houses, straight down. A long way round does not hold it.' },
  coconut: { name: 'Coconut', many: 'coconuts', hp: 38, speed: 0.8, coin: 6, cloth: 2, size: 0.24, value: 3.6, takes: { cut: 0.12, heat: 0.2, pop: 0.5, squash: 1.4 }, tip: 'Knives slide off its shell. Squash it.' },
  pineapple: { name: 'Pineapple', many: 'pineapples', hp: 34, speed: 0.95, coin: 6, cloth: 2, size: 0.25, value: 3.6, takes: { squash: 0.12, heat: 0.3, cut: 1.5 }, tip: 'Too spiky for mallets. Slice it.' },
  banana: { name: 'Banana', many: 'bananas', hp: 22, speed: 1.45, coin: 5, cloth: 2, size: 0.22, value: 3, slips: true, takes: { heat: 1.6, pop: 0.3 }, tip: 'Slips out of ice, caramel and spilt jam. Cook it.' },
  melon: { name: 'Watermelon', many: 'watermelons', hp: 90, speed: 0.6, coin: 10, cloth: 4, size: 0.36, value: 9, takes: { squash: 0.6, cut: 0.6, heat: 0.45, pop: 1.8 }, into: ['lime', 6], tip: 'A thick rind: most things do half. Then it is all limes.' },
  lime: { name: 'Lime', many: 'limes', hp: 9, speed: 1.5, coin: 1, cloth: 1, size: 0.15, value: 1, tip: 'What a watermelon leaves behind.' },
  pomegranate: { name: 'Pomegranate', many: 'pomegranates', hp: 64, speed: 0.85, coin: 7, cloth: 3, size: 0.28, value: 7.5, takes: { squash: 0.45, cut: 0.5, heat: 0.4, pop: 1.8 }, into: ['cherry', 10], tip: 'Tough, and full of cherries. Burst it early.' },
  pumpkin: { name: 'Prize pumpkin', many: 'prize pumpkins', hp: 900, speed: 0.42, coin: 90, cloth: 10, size: 0.52, value: 60, prize: true, takes: { squash: 0.5, cut: 0.5, heat: 0.5, pop: 1.4 }, into: ['melon', 2], tip: 'Best in show. Hard to slow, and two watermelons ride inside.' },
  jackfruit: { name: 'Jackfruit', many: 'jackfruit', hp: 1500, speed: 0.4, coin: 130, cloth: 10, size: 0.54, value: 100, prize: true, takes: { squash: 0.4, cut: 0.35, heat: 0.6, pop: 1.2 }, into: ['pineapple', 5], tip: 'A hide like a football boot. Mallets, knives and flames do half or less. Corks bite.' },
};

/**
 * The stalls. `base` holds what the rules read. Each improvement of its two sides changes that: a number under `x` multiplies,
 * under `add` adds, under `set` replaces. A side's second and third improvements close the other side's.
 */
export const STALLS = {
  mallet: {
    name: 'Mallet',
    price: 70,
    kind: 'squash',
    does: 'Thumps the fruit around it.',
    base: { damage: 7, every: 1.15, range: 1.5, hits: 7 },
    sides: [
      { name: 'Weight', ups: [
        { name: 'Oak head', price: 60, does: 'Thumps harder.', x: { damage: 1.7 } },
        { name: 'Two hands', price: 170, does: 'Harder still, and what it hits is dazed for a moment.', x: { damage: 1.7 }, set: { daze: 0.35 } },
        { name: 'Pile driver', price: 520, does: 'Shakes the whole street around it.', x: { damage: 2.8 }, add: { range: 0.5, hits: 12 } },
      ] },
      { name: 'Swing', ups: [
        { name: 'Long handle', price: 55, does: 'Reaches further.', add: { range: 0.5, hits: 3 } },
        { name: 'Loose wrists', price: 150, does: 'Swings much faster.', x: { every: 0.6 } },
        { name: 'Drum roll', price: 460, does: 'Hardly stops.', x: { every: 0.42 }, add: { hits: 8 } },
      ] },
    ],
  },
  slicer: {
    name: 'Knives',
    price: 60,
    kind: 'cut',
    does: 'Throws a knife straight through a line of fruit, and leaves it cut.',
    base: { damage: 6, every: 0.95, range: 2.9, hits: 3, knives: 1 },
    sides: [
      { name: 'Edge', ups: [
        { name: 'Whetstone', price: 60, does: 'Cuts deeper.', x: { damage: 1.6 } },
        { name: 'Cleaver', price: 170, does: 'Goes through twice as many, and deeper.', x: { damage: 1.6, hits: 2 } },
        { name: 'Mandoline', price: 500, does: 'Slices everything in its way, to the end of the street.', x: { damage: 2.3 }, add: { range: 3, hits: 30 } },
      ] },
      { name: 'Hands', ups: [
        { name: 'Quick hands', price: 60, does: 'Throws faster.', x: { every: 0.7 } },
        { name: 'A knife each', price: 180, does: 'Throws two at once, at two targets.', add: { knives: 1 } },
        { name: 'Knife wheel', price: 480, does: 'Throws six at once, all round.', add: { knives: 4 } },
      ] },
    ],
  },
  gelato: {
    name: 'Gelato',
    price: 80,
    kind: 'cold',
    does: 'Chills fruit around it: slower, then frozen solid.',
    base: { damage: 1, every: 1, range: 1.9, hits: 6, chill: 0.34, freeze: 1.3 },
    sides: [
      { name: 'Cold', ups: [
        { name: 'More salt', price: 70, does: 'Freezes sooner.', x: { chill: 1.5 } },
        { name: 'Hard frost', price: 170, does: 'Frozen fruit stays frozen longer.', x: { freeze: 1.7 } },
        { name: 'Cold snap', price: 480, does: 'Most fruit freezes at the first breath, and it bites.', x: { chill: 2 }, set: { damage: 12 } },
      ] },
      { name: 'Scoop', ups: [
        { name: 'Bigger tubs', price: 60, does: 'Reaches further.', add: { range: 0.6, hits: 4 } },
        { name: 'Whipped', price: 160, does: 'Serves faster.', x: { every: 0.6 } },
        { name: 'Glacier', price: 450, does: 'Chills everything in a wide ring.', add: { range: 0.9, hits: 40 } },
      ] },
    ],
  },
  pan: {
    name: 'Jam pan',
    price: 90,
    kind: 'heat',
    does: 'Heats fruit close by, which goes on cooking as it rolls. Thaws frozen fruit.',
    base: { damage: 2, every: 0.9, range: 1.5, hits: 8, burn: 4 },
    sides: [
      { name: 'Fire', ups: [
        { name: 'Higher flame', price: 70, does: 'Cooks hotter.', x: { burn: 1.7 } },
        { name: 'Copper pan', price: 180, does: 'Hotter still, for longer.', x: { burn: 1.7 }, set: { cooks: 5 } },
        { name: 'Rolling boil', price: 520, does: 'Fruit falls apart on the way past.', x: { burn: 2.2, damage: 4 } },
      ] },
      { name: 'Room', ups: [
        { name: 'Second burner', price: 60, does: 'Reaches further.', add: { range: 0.5, hits: 4 } },
        { name: 'Preserving pan', price: 170, does: 'Its jam lies thicker on the steps, and longer.', add: { hits: 8 }, set: { thick: 1 } },
        { name: 'Jam factory', price: 460, does: 'Leaves jam under all it cooks, cut or not.', add: { range: 0.6 }, x: { burn: 1.6 }, set: { spills: 1 } },
      ] },
    ],
  },
  corks: {
    name: 'Corks',
    price: 130,
    kind: 'pop',
    does: 'Pops a champagne cork at one fruit, from far off.',
    base: { damage: 20, every: 1.8, range: 4.2, shots: 1 },
    sides: [
      { name: 'Bottle', ups: [
        { name: 'Magnum', price: 100, does: 'A bigger bottle: twice the pop.', x: { damage: 2 } },
        { name: 'Jeroboam', price: 240, does: 'Twice that again, and what it hits is dazed.', x: { damage: 2 }, set: { daze: 0.5 } },
        { name: 'Nebuchadnezzar', price: 680, does: 'Three times that, and what is near feels it too.', x: { damage: 3 }, set: { splash: 0.9 } },
      ] },
      { name: 'Party', ups: [
        { name: 'Well shaken', price: 90, does: 'Pops faster.', x: { every: 0.65 } },
        { name: 'Two bottles', price: 220, does: 'Two corks at once.', add: { shots: 1 } },
        { name: 'Grand finale', price: 620, does: 'Five corks at once, and they carry further.', add: { shots: 3, range: 1.2 } },
      ] },
    ],
  },
  sugar: {
    name: 'Sugar',
    price: 60,
    kind: 'sugar',
    does: 'Dusts fruit with sugar, which softens it: all else does a third more harm. Better still with other stalls.',
    base: { damage: 0, every: 1.4, range: 2.1, hits: 7, rock: 4 / 3 },
    sides: [
      { name: 'Candy', ups: [
        { name: 'Icing sugar', price: 50, does: 'Dusts faster, and more at once.', x: { every: 0.7 }, add: { hits: 5 } },
        { name: 'Candyfloss', price: 150, does: 'Sugared fruit drags its feet.', set: { drag: 0.65 } },
        { name: 'Rock sugar', price: 420, does: 'Sugared fruit takes twice the harm, from everything.', set: { rock: 2 }, add: { range: 0.6, hits: 10 } },
      ] },
      { name: 'Trade', ups: [
        { name: 'Sweet deal', price: 70, does: 'Fruit stopped with its sugar on pays 1 coin more.', set: { sweet: 1 } },
        { name: 'Sugar cloud', price: 140, does: 'Reaches much further.', add: { range: 1, hits: 5 } },
        { name: 'Confectioner', price: 380, does: 'That is 3 coins more, not 1.', set: { sweet: 3 }, add: { hits: 10 } },
      ] },
    ],
  },
  fan: {
    name: 'Fan',
    price: 90,
    kind: 'air',
    does: 'Blows fruit back the way it came, and fans a fire.',
    base: { damage: 0, every: 2, range: 2.3, hits: 6, push: 1.5 },
    sides: [
      { name: 'Gale', ups: [
        { name: 'Bigger blades', price: 70, does: 'Blows fruit further back.', add: { push: 0.8 } },
        { name: 'Storm glass', price: 180, does: 'Blows twice as much fruit.', x: { hits: 2 } },
        { name: 'Hurricane', price: 520, does: 'A long way back, and it bruises.', add: { push: 1.5, hits: 12 }, set: { damage: 25 } },
      ] },
      { name: 'Breeze', ups: [
        { name: 'Well oiled', price: 60, does: 'Blows more often.', x: { every: 0.75 } },
        { name: 'Long ducts', price: 150, does: 'Reaches further.', add: { range: 1, hits: 2 } },
        { name: 'Bellows', price: 440, does: 'Blows more often still, and its flames burn half as hot again.', x: { every: 0.6 }, set: { stoke: 1.5 } },
      ] },
    ],
  },
  crate: {
    name: 'Crates',
    price: 15,
    kind: 'none',
    does: 'Stands in the way, and fruit goes round it. Improved, it is a band or a juice bar.',
    base: { damage: 0, every: 0, range: 1.5 },
    sides: [
      { name: 'Band', ups: [
        { name: 'Accordion', price: 80, does: 'Stalls touching it work 15% faster.', set: { haste: 0.15 } },
        { name: 'Brass band', price: 200, does: 'That is 30% faster.', set: { haste: 0.3 } },
        { name: 'Carnival', price: 500, does: 'That is 50% faster, two steps around.', set: { haste: 0.5 }, add: { range: 1 } },
      ] },
      { name: 'Shop', ups: [
        { name: 'Juice bar', price: 90, does: 'Pays 14 coins after every spill.', set: { pays: 14 } },
        { name: 'Smoothies', price: 180, does: 'Pays 40 coins after every spill.', set: { pays: 40 } },
        { name: 'Franchise', price: 450, does: 'Pays 120 coins after every spill.', set: { pays: 120 } },
      ] },
    ],
  },
};
export const ORDER = ['mallet', 'slicer', 'gelato', 'pan', 'corks', 'sugar', 'fan', 'crate'];

/** What two stalls make between them. `hint` is shown until it has been made once, and `does` after. */
export const RECIPES = {
  granita: { name: 'Granita', of: ['gelato', 'mallet'], hint: 'Something frozen, something heavy.', does: 'A mallet on frozen fruit does three times the harm, and the splinters hit and chill what is near.' },
  jam: { name: 'Jam', of: ['slicer', 'pan'], hint: 'Cut it, then cook it.', does: 'Cut fruit that is heated bursts, and leaves jam on the step that slows all that rolls through.' },
  caramel: { name: 'Caramel', of: ['sugar', 'pan'], hint: 'Something sweet meets a flame.', does: 'Sugared fruit that is heated sticks where it is, in a hard glaze.' },
  sorbet: { name: 'Sorbet', of: ['sugar', 'gelato'], hint: 'Something sweet meets the cold.', does: 'Sugared fruit that is chilled freezes at once.' },
  brittle: { name: 'Brittle', of: ['sugar', 'pan', 'gelato'], hint: 'Three stalls. Glaze it, then shock it.', does: 'Caramel that is chilled goes brittle: it takes double from everything for three seconds.' },
  salad: { name: 'Fruit salad', of: ['slicer', 'sugar'], hint: 'Cut it and sweeten it. Guests pay well.', does: 'Cut fruit with sugar on it pays double when it is stopped.' },
  flambe: { name: 'Flambé', of: ['pan', 'fan'], hint: 'A flame, and some wind.', does: 'Blowing on cooking fruit spreads the fire to all that is near, twice as hot.' },
  candy: { name: 'Popping candy', of: ['sugar', 'corks'], hint: 'Something sweet, and a loud pop.', does: 'A cork in sugared fruit goes off, and hits everything close by.' },
};

/**
 * The streets, from the top step down. `.` is a step to build on or roll over, `#` a house, `o` a fountain. `gates` are the
 * columns where the lorry's fruit comes in. `spills` has one line for each: what comes, by letter and weight. `budget` is
 * the worth of the first and how fast it grows, and `ripe` the spill from which fruit gets tougher, and by how much each time.
 */
export const LETTERS = { o: 'orange', l: 'lemon', c: 'cherry', g: 'grape', n: 'coconut', p: 'pineapple', b: 'banana', m: 'melon', r: 'pomegranate', K: 'pumpkin', J: 'jackfruit' };

export const STREETS = [
  {
    id: 'ladder',
    name: 'Ladder Lane',
    about: 'A lane three steps wide at the top. The place to start.',
    stalls: ['mallet', 'slicer', 'gelato', 'crate'],
    coins: 220,
    gates: [3],
    map: ['##...##', '#.....#', '#.....#', '.......', '..#.#..', '.......', '.......', '#.....#', '#.....#', '.......', '...o...'],
    budget: [10, 1.215],
    ripe: [6, 1.1],
    spills: ['o', 'o', 'o3l1', 'l', 'c3p1', 'n', 'o2p1', 'p', 'n1l1', 'm', 'p2c1', 'n1p1m1'],
  },
  {
    id: 'fountain',
    name: 'Fountain Steps',
    about: 'Stalls beside a fountain work a fifth faster.',
    stalls: ['mallet', 'slicer', 'gelato', 'pan', 'crate'],
    coins: 240,
    gates: [1],
    map: ['...####', '....###', '.....##', '..o....', '.......', '....o..', '##.....', '#......', '...o...', '.......', '.......'],
    budget: [11, 1.215],
    spills: ['o', 'l', 'o1c1', 'n', 'p', 'l1c1', 'n1p1', 'b', 'o1l1b1', 'p1c2', 'm1l2', 'b1n2', 'c1l1p2', 'K1n1p1'],
  },
  {
    id: 'twins',
    name: 'Two Taps',
    about: 'Fruit comes in on both sides at once.',
    stalls: ['mallet', 'slicer', 'gelato', 'pan', 'corks', 'crate'],
    coins: 280,
    gates: [0, 6],
    map: ['..###..', '...#...', '...#...', '.......', '.......', '#..o..#', '#.....#', '.......', '..#.#..', '.......', '.......'],
    budget: [13, 1.195],
    spills: ['o', 'l', 'c', 'g', 'p1o1', 'n1g1', 'b', 'c1g1', 'r', 'p1n1', 'm', 'l1b1g1', 'r1n1', 'm1p1', 'K'],
  },
  {
    id: 'orchard',
    name: 'Sugar Hill',
    about: 'The mill opens. Sweet things happen next to it.',
    stalls: ['mallet', 'slicer', 'gelato', 'pan', 'corks', 'sugar', 'crate'],
    coins: 280,
    gates: [5],
    map: ['####...', '###....', '.......', '.......', '...##..', '.......', '.......', '..##...', '.......', '....o..', '.......'],
    budget: [13, 1.195],
    spills: ['o1l1', 'c', 'g', 'n', 'b1l1', 'p1g1', 'r', 'c1l1', 'n1p1', 'm', 'g1b1', 'r2p1', 'm2n1', 'c2b1g1', 'K1r1'],
  },
  {
    id: 'corner',
    name: 'Windy Corner',
    about: 'Wide open, and the wind is yours to use.',
    stalls: ['mallet', 'slicer', 'gelato', 'pan', 'corks', 'sugar', 'fan', 'crate'],
    coins: 300,
    gates: [2, 4],
    map: ['##...##', '.......', '.......', '.......', '..o....', '.......', '.......', '....o..', '.......', '.......', '.......'],
    budget: [15, 1.2],
    spills: ['o1l1', 'g', 'n', 'c1l1', 'p', 'b1g1', 'r', 'n1l1', 'm2c1', 'r1b1', 'K1g1', 'g1r2', 'n1m1b1', 'm2r1', 'c1g1r2', 'J1r1'],
  },
  {
    id: 'wedding',
    name: 'The Long Way Down',
    about: 'The whole lorry. The whole market. The bride is watching.',
    stalls: ['mallet', 'slicer', 'gelato', 'pan', 'corks', 'sugar', 'fan', 'crate'],
    coins: 320,
    gates: [0, 3, 6],
    map: ['.#...#.', '.#...#.', '.......', '.......', '#..o..#', '.......', '.......', '.#...#.', '.......', '...o...', '.......'],
    budget: [17, 1.185],
    spills: ['o1l1', 'c1g1', 'n1o1', 'b1l1', 'p1g1', 'r', 'n1p1', 'm', 'c1b1l1', 'K', 'r2g1', 'm2n1', 'p1b1g1', 'r1m1', 'c1g1l1', 'n1m1b1', 'K1r1', 'J1K1'],
  },
];

/** What is different about a day. `rule` names it to the rules, and `about` is what the player is told. */
export const TWISTS = [
  { rule: 'frost', name: 'Frosty morning', about: 'Frozen fruit stays frozen half as long again.' },
  { rule: 'scorch', name: 'Scorcher', about: 'Jam pans cook half as hot again. Gelato chills a third less.' },
  { rule: 'market', name: 'Market day', about: 'Stalls and improvements cost a fifth less.' },
  { rule: 'wet', name: 'Wet steps', about: 'Everything rolls 15% faster, and every fruit pays 1 coin more.' },
  { rule: 'seedless', name: 'Seedless', about: 'Fruit that bursts leaves half as much behind.' },
  { rule: 'party', name: 'Open bar', about: 'Corks fly a third more often.' },
  { rule: 'tailwind', name: 'Tailwind', about: 'Knives fly one step further. Fans blow half as far again.' },
];
