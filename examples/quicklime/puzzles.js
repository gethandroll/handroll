// The puzzles, in the form an agent writes one as a record: a world of shapes, what the player may pour, and what must be true at
// the same time. Each has answers that differ in what they use. The app shows one when asked, and the tests play them all.
// Places are [left, top, width, height] in a world 208 wide and 288 high; `at` and `for` in an answer are ticks, 60 a second.

export const CHAPTERS = [
  { name: 'Pour', about: 'What falls, floats and burns' },
  { name: 'Mix', about: 'Two things that should not meet' },
  { name: 'Heat', about: 'Melt it, freeze it, shut it in' },
  { name: 'Life', about: 'Things that grow, bite and buzz' },
  { name: 'Think', about: 'The long way round' },
];

export const PUZZLES = [
  // ---- Pour ----
  {
    id: 'fill', chapter: 0, name: 'Fill it up', say: 'Fill the cup up to the line.',
    hint: 'Hold a finger over the cup. A narrow brush spills less.',
    build: [{ put: 'stone', cup: [64, 196, 80, 70] }, { put: 'stone', box: [92, 266, 24, 22] }],
    give: { water: 4150, sand: 4500 }, par: 2700,
    goals: [{ of: ['water', 'sand'], least: 2400, in: [68, 226, 72, 36] }],
    answers: [
      [{ at: 0, with: 'water', r: 6, from: [104, 60], for: 76 }],
      [{ at: 0, with: 'sand', r: 4, from: [76, 150], to: [132, 150], for: 200 }],
    ],
  },
  {
    id: 'gap', chapter: 0, name: 'Mind the gap', say: 'Get water into the cup. Nothing can be poured in the striped part.',
    hint: 'Wood stays where you draw it.',
    build: [{ put: 'wall', line: [0, 110, 112, 166], thick: 5 }, { put: 'stone', cup: [138, 214, 60, 74] }],
    closed: [[148, 0, 60, 288]],
    give: { water: 2800, wood: 300 }, par: 750,
    goals: [{ of: 'water', least: 500, in: [142, 214, 52, 70] }],
    answers: [
      [{ at: 0, with: 'wood', r: 1, from: [112, 170], to: [147, 190], for: 20 }, { at: 40, with: 'water', r: 5, from: [40, 60], for: 60 }],
      [{ at: 0, with: 'water', r: 1, from: [146, 180], for: 700 }],
    ],
  },
  {
    id: 'out', chapter: 0, name: 'Put it out', say: 'Put the fire out before the house is gone.',
    hint: 'Go over the flames, not beside them, and keep on until nothing glows.',
    build: [
      { put: 'wood', box: [44, 200, 10, 88] }, { put: 'wood', box: [154, 200, 10, 88] }, { put: 'wood', line: [34, 204, 104, 150], thick: 11 }, { put: 'wood', line: [104, 150, 174, 204], thick: 11 },
      { put: 'wood', box: [92, 140, 24, 16], at: 500 }, { put: 'fire', box: [90, 130, 28, 10] },
    ],
    give: { water: 2500, 'carbon-dioxide': 2900, sand: 600 }, par: 1450,
    goals: [{ of: 'fire', most: 0 }, { of: 'wood', least: 2600 }],
    answers: [
      [{ at: 20, with: 'water', r: 6, from: [92, 116], to: [116, 116], for: 70 }],
      [{ at: 20, with: 'carbon-dioxide', r: 12, from: [80, 126], to: [120, 126], for: 76 }],
    ],
  },
  {
    id: 'ice', chapter: 0, name: 'Break the ice', say: 'The gold is stuck on the ice. Bring it down into the cup.',
    hint: 'Ice melts for more things than heat.',
    build: [
      { put: 'wall', box: [76, 90, 6, 110] }, { put: 'wall', box: [126, 90, 6, 110] }, { put: 'ice', box: [82, 152, 44, 16], at: -120 }, { put: 'gold', box: [96, 142, 16, 10] },
      { put: 'stone', cup: [66, 230, 76, 58] },
    ],
    open: [[0, 0, 208, 128]],
    give: { salt: 900, lava: 500, quicklime: 500 }, par: 300,
    goals: [{ of: 'gold', least: 90, in: [70, 230, 68, 54] }],
    answers: [
      [{ at: 0, with: 'salt', r: 8, from: [92, 104], to: [96, 104], for: 8 }],
      [{ at: 0, with: 'lava', r: 5, from: [94, 104], to: [98, 104], for: 8 }],
    ],
  },
  {
    id: 'fuse', chapter: 0, name: 'Short fuse', say: 'Burst the glass box.',
    hint: 'The end of the fuse sticks out at the top left. Light it there, with the brush right on it.',
    build: [
      { put: 'wall', box: [60, 258, 88, 30] }, { put: 'glass', frame: [64, 188, 80, 70] }, { put: 'gunpowder', box: [68, 236, 72, 18] }, { put: 'fuse', line: [104, 244, 104, 150], thick: 2 },
      { put: 'fuse', line: [104, 150, 40, 112], thick: 2 },
    ],
    open: [[0, 0, 208, 120]],
    give: { fire: 200, spark: 80, lava: 120 }, par: 60,
    goals: [{ of: 'glass', most: 500 }],
    answers: [
      [{ at: 0, with: 'fire', r: 4, from: [40, 112], for: 12 }],
      [{ at: 0, with: 'spark', r: 3, from: [41, 112], for: 16 }],
    ],
  },
  {
    id: 'green', chapter: 0, name: 'Green fingers', say: 'Grow a garden: 120 cells of green above the pots.',
    hint: 'Wet the soil first, then sow.',
    build: [{ put: 'stone', cup: [20, 236, 76, 52] }, { put: 'stone', cup: [112, 236, 76, 52] }, { put: 'soil', box: [24, 246, 68, 38] }, { put: 'soil', box: [116, 246, 68, 38] }],
    give: { seed: 30, water: 2700, plant: 80 }, par: 1550,
    goals: [{ of: ['plant', 'bloom'], least: 120, in: [0, 100, 208, 144] }],
    answers: [
      [{ at: 0, with: 'water', r: 6, from: [36, 180], to: [80, 180], for: 16 }, { at: 40, with: 'water', r: 6, from: [128, 180], to: [160, 180], for: 12 }, { at: 200, with: 'seed', r: 5, from: [34, 200], to: [41, 200], for: 4 }],
      [{ at: 0, with: 'plant', r: 2, from: [40, 236], to: [76, 236], for: 2 }, { at: 20, with: 'water', r: 4, from: [40, 200], to: [54, 200], for: 91 }],
    ],
  },
  {
    id: 'window', chapter: 0, name: 'A pane of glass', say: 'Make a pane of glass out of the sand.',
    hint: 'It needs more than fire: something molten, spread over all of the sand.',
    build: [{ put: 'wall', cup: [54, 216, 100, 40] }, { put: 'sand', box: [58, 240, 92, 12] }],
    give: { lava: 2200, thermite: 1300, fire: 400, coal: 550 }, par: 650,
    goals: [{ of: 'glass', least: 240, in: [54, 200, 100, 56] }],
    answers: [
      [{ at: 0, with: 'lava', r: 4, from: [64, 160], to: [133, 160], for: 40 }],
      [{ at: 0, with: 'thermite', r: 0, from: [62, 200], to: [146, 200], for: 20 }, { at: 50, with: 'fire', r: 3, from: [66, 236], to: [142, 236], for: 40 }, { at: 110, with: 'lava', r: 1, from: [62, 200], to: [146, 200], for: 40 }],
    ],
  },
  // ---- Mix ----
  {
    id: 'circuit', chapter: 1, name: 'Close the circuit', say: 'Let the battery set the gunpowder off.',
    hint: 'Pure water does not carry a spark. Give it something that does.',
    build: [
      { put: 'battery', box: [10, 190, 10, 10] }, { put: 'metal', line: [20, 194, 70, 194], thick: 3 }, { put: 'wall', cup: [66, 180, 76, 40] }, { put: 'metal', box: [66, 193, 6, 23] }, { put: 'metal', box: [136, 193, 6, 23] },
      { put: 'water', box: [72, 200, 64, 16] }, { put: 'metal', line: [142, 194, 176, 194], thick: 3 }, { put: 'metal', line: [176, 194, 176, 250], thick: 3 }, { put: 'gunpowder', box: [150, 256, 52, 32] }, { put: 'metal', line: [176, 250, 176, 262], thick: 3 },
    ],
    open: [[60, 0, 88, 200]],
    give: { salt: 750, metal: 350, mercury: 1500 }, par: 250,
    goals: [{ of: 'gunpowder', most: 200 }],
    answers: [
      [{ at: 0, with: 'salt', r: 7, from: [78, 150], to: [89, 150], for: 7 }],
      [{ at: 0, with: 'metal', r: 1, from: [71, 194], to: [137, 194], for: 30 }],
    ],
  },
  {
    id: 'house', chapter: 1, name: 'Something in the attic', say: 'Get rid of the slime. Leave the house standing.',
    hint: 'A dry white powder is death to slime. Cover it from end to end.',
    build: [
      { put: 'wood', box: [40, 180, 10, 108] }, { put: 'wood', box: [158, 180, 10, 108] }, { put: 'wood', box: [30, 170, 148, 10] }, { put: 'wood', box: [50, 230, 70, 8] },
      { put: 'wood', box: [30, 140, 8, 30] }, { put: 'wood', box: [170, 140, 8, 30] }, { put: 'slime', box: [60, 162, 40, 8] }, { put: 'slime', box: [130, 164, 30, 6] },
    ],
    give: { salt: 4500, quicklime: 4450, fire: 400 }, par: 2600,
    goals: [{ of: 'slime', most: 0 }, { of: 'wood', least: 3000 }],
    answers: [
      [{ at: 0, with: 'salt', r: 2, from: [44, 110], to: [164, 110], for: 260 }],
      [{ at: 0, with: 'quicklime', r: 2, from: [44, 110], to: [164, 110], for: 260 }],
    ],
  },
  {
    id: 'plug', chapter: 1, name: 'The plug', say: 'The gold is shut in by limestone. Bring it down into the cup.',
    hint: 'Limestone hates acid. A fine stream at the edges leaves the gold no ledge to sit on.',
    build: [
      { put: 'wall', box: [76, 80, 6, 120] }, { put: 'wall', box: [126, 80, 6, 120] }, { put: 'limestone', box: [82, 160, 44, 10] }, { put: 'gold', box: [98, 150, 12, 10] },
      { put: 'wall', cup: [62, 232, 84, 56] },
    ],
    open: [[0, 0, 208, 130]],
    give: { acid: 1300, lava: 1650, water: 600 }, par: 1000,
    goals: [{ of: 'gold', least: 60, in: [66, 232, 76, 52] }],
    answers: [
      [{ at: 0, with: 'acid', r: 1, from: [94, 110], for: 200 }, { at: 210, with: 'acid', r: 1, from: [113, 110], for: 200 }],
      [{ at: 0, with: 'lava', r: 6, from: [94, 90], to: [110, 90], for: 21 }],
    ],
  },
  {
    id: 'pit', chapter: 1, name: 'Heavy air', say: 'Coal burns in the pit. Put it out, and save what coal you can.',
    hint: 'Fire needs air. A gas that is heavier than air would fill the pit.',
    build: [
      { put: 'wall', box: [0, 140, 70, 148] }, { put: 'wall', box: [138, 140, 70, 148] }, { put: 'coal', box: [70, 264, 68, 24] }, { put: 'coal', box: [70, 262, 68, 2], at: 700 }, { put: 'fire', box: [70, 250, 68, 12] },
    ],
    open: [[0, 0, 208, 200]],
    give: { limestone: 500, acid: 1100, snow: 1650 }, par: 950,
    goals: [{ of: 'fire', most: 0 }, { of: 'coal', least: 900 }],
    answers: [
      [{ at: 0, with: 'limestone', r: 4, from: [80, 196], to: [105, 196], for: 11 }, { at: 30, with: 'acid', r: 6, from: [80, 170], to: [97, 170], for: 15 }],
      [{ at: 0, with: 'snow', r: 8, from: [78, 180], to: [97, 180], for: 15 }],
    ],
  },
  {
    id: 'smelter', chapter: 1, name: 'Smelter', say: 'Make metal in the pot. Rust and coal are in it already.',
    hint: 'Rust and coal are there. All that is missing is a great heat.',
    build: [{ put: 'wall', cup: [54, 200, 100, 60] }, { put: 'rust', box: [58, 236, 92, 20] }, { put: 'coal', box: [58, 236, 92, 20], every: 3 }, { put: 'wall', box: [84, 260, 40, 28] }],
        give: { fire: 400, thermite: 1650, lava: 1650 }, par: 1000,
    goals: [{ of: 'metal', least: 340, in: [58, 180, 92, 76] }],
    answers: [
      [{ at: 0, with: 'lava', r: 4, from: [62, 140], to: [114, 140], for: 30 }],
      [{ at: 0, with: 'thermite', r: 6, from: [66, 120], to: [116, 120], for: 16 }, { at: 90, with: 'lava', r: 4, from: [70, 140], to: [138, 140], for: 12 }],
    ],
  },
  {
    id: 'tame', chapter: 1, name: 'Tame the acid', say: 'Turn the acid into something you could swim in.',
    hint: 'Lime is what acid is afraid of.',
    build: [{ put: 'glass', cup: [44, 190, 120, 90] }, { put: 'glass', box: [80, 280, 48, 8] }, { put: 'gold', box: [60, 264, 88, 12] }, { put: 'acid', box: [48, 250, 112, 26] }, { put: 'gold', box: [70, 266, 68, 10] }],
    give: { quicklime: 9000, limestone: 3000, ash: 8400 }, par: 4900,
    goals: [{ of: 'acid', most: 80 }, { of: ['water', 'brine'], least: 600 }],
    answers: [
      [{ at: 0, with: 'quicklime', r: 9, from: [58, 100], to: [150, 100], for: 26 }, { at: 200, with: 'quicklime', r: 9, from: [150, 100], to: [58, 100], for: 24 }, { at: 700, with: 'quicklime', r: 9, from: [58, 100], to: [58, 100], for: 1 }],
      [{ at: 0, with: 'ash', r: 9, from: [58, 100], to: [150, 100], for: 26 }, { at: 200, with: 'ash', r: 9, from: [150, 100], to: [58, 100], for: 24 }, { at: 700, with: 'ash', r: 9, from: [58, 100], to: [150, 100], for: 10 }],
    ],
  },
  {
    id: 'crow', chapter: 1, name: 'The crow and the jug', say: 'Oil lies deep in the jug. Get it over the lip into the tray.',
    hint: 'What is heavier goes under, and the oil comes up.',
    build: [
      { put: 'wall', box: [40, 130, 6, 158] }, { put: 'wall', box: [96, 150, 6, 138] }, { put: 'oil', box: [46, 270, 50, 18] },
      { put: 'wall', line: [100, 152, 150, 176], thick: 5 }, { put: 'wall', cup: [140, 200, 64, 50] },
    ],
    open: [[0, 0, 96, 140]],
    give: { water: 15450, sand: 16200 }, par: 9000,
    goals: [{ of: 'oil', least: 300, in: [144, 180, 56, 66] }],
    answers: [
      [{ at: 0, with: 'water', r: 9, from: [70, 100], for: 260 }],
      [{ at: 0, with: 'sand', r: 8, from: [56, 90], to: [84, 90], for: 278 }],
    ],
  },
  // ---- Heat ----
  {
    id: 'rain', chapter: 2, name: 'Make it rain', say: 'Get water into the high tray. It is out of reach.',
    hint: 'Boil the pool. Steam rises, and drips off cold metal.',
    build: [
      { put: 'wall', cup: [14, 210, 180, 70] }, { put: 'water', box: [18, 248, 172, 28] }, { put: 'metal', box: [14, 84, 180, 6] }, { put: 'wall', cup: [80, 140, 48, 24] },
    ],
    closed: [[0, 0, 208, 190]],
    give: { lava: 3250, quicklime: 3250, coal: 600 }, par: 1950,
    goals: [{ of: 'water', least: 60, in: [84, 140, 40, 20] }],
    answers: [
      [{ at: 0, with: 'lava', r: 5, from: [40, 196], to: [135, 196], for: 45 }],
      [{ at: 0, with: 'quicklime', r: 5, from: [40, 196], to: [138, 196], for: 46 }],
    ],
  },
  {
    id: 'crack', chapter: 2, name: 'The dam', say: 'Get through the stone and let the water run into the cup.',
    hint: 'The thin wall on the left has its top just at the stripes. Drip something on it.',
    build: [
      { put: 'wall', box: [60, 70, 6, 110] }, { put: 'wall', box: [142, 70, 6, 110] }, { put: 'wall', box: [66, 140, 20, 10] }, { put: 'stone', box: [86, 100, 5, 50] }, { put: 'stone', box: [91, 143, 51, 7] }, { put: 'water', box: [66, 122, 20, 18] },
      { put: 'wall', cup: [48, 226, 112, 62] },
    ],
    open: [[86, 0, 56, 143]],
    give: { lava: 500, acid: 900, nitro: 900 }, par: 550,
    goals: [{ of: 'water', least: 120, in: [52, 226, 104, 58] }],
    answers: [
      [{ at: 0, with: 'acid', r: 1, from: [88, 90], for: 174 }],
      [{ at: 0, with: 'nitro', r: 3, from: [100, 40], for: 46 }],
    ],
  },
  {
    id: 'snow', chapter: 2, name: 'Snow in the cellar', say: 'Make it snow: 150 grains.',
    hint: 'Snow is also what is left of ice after a bang.',
    build: [{ put: 'wall', cup: [30, 190, 148, 98] }, { put: 'ice', box: [54, 246, 100, 38], at: -120 }],
    give: { cryo: 2900, water: 900, lava: 1000, gunpowder: 750, fire: 90 }, par: 500,
    goals: [{ of: 'snow', least: 150 }],
    answers: [
      [{ at: 0, with: 'gunpowder', r: 6, from: [104, 200], for: 12 }, { at: 90, with: 'fire', r: 3, from: [104, 238], for: 10 }],
      [{ at: 100, with: 'lava', r: 5, from: [104, 180], for: 20 }, { at: 150, with: 'water', r: 4, from: [104, 170], for: 27 }, { at: 200, with: 'cryo', r: 5, from: [80, 150], to: [129, 150], for: 59 }],
    ],
  },
  {
    id: 'cold', chapter: 2, name: 'Cold room', say: 'Freeze the water in the shut room.',
    hint: 'Metal carries cold as well as heat. Keep its top covered in cryo.',
    build: [
      { put: 'wall', cup: [44, 190, 120, 98] }, { put: 'metal', box: [48, 256, 112, 4] }, { put: 'water', box: [48, 276, 112, 8] },
      { put: 'metal', box: [66, 260, 6, 22] }, { put: 'metal', box: [101, 260, 6, 22] }, { put: 'metal', box: [136, 260, 6, 22] },
    ],
    open: [[0, 0, 208, 256]],
    give: { cryo: 7200, ice: 1200, snow: 2200 }, par: 4050,
    goals: [{ of: 'ice', least: 300, in: [48, 260, 112, 24] }],
    answers: [
      [{ at: 0, with: 'cryo', r: 8, from: [60, 200], to: [147, 200], for: 69 }],
      [{ at: 0, with: 'cryo', r: 6, from: [60, 220], to: [148, 220], for: 60 }, { at: 70, with: 'snow', r: 6, from: [60, 210], to: [127, 210], for: 23 }],
    ],
  },
  {
    id: 'oven', chapter: 2, name: 'Bake the brick', say: 'Get the stone in the shut oven to 150 °C.',
    hint: 'Heat goes through metal. Pile something very hot on the lid.',
    build: [{ put: 'metal', frame: [64, 200, 80, 60], thick: 5 }, { put: 'stone', box: [86, 205, 36, 50] }, { put: 'wall', box: [64, 260, 80, 28] }, { put: 'wall', box: [40, 180, 5, 108] }, { put: 'wall', box: [163, 180, 5, 108] }],
    open: [[0, 0, 208, 200], [45, 200, 19, 88], [144, 200, 19, 88]],
    give: { lava: 2700, coal: 1500, fire: 400, thermite: 900 }, par: 1300,
    goals: [{ of: 'stone', hotter: 150, in: [86, 205, 36, 50] }],
    answers: [
      [{ at: 0, with: 'lava', r: 6, from: [70, 180], to: [131, 180], for: 36 }],
      [{ at: 0, with: 'thermite', r: 5, from: [80, 180], to: [108, 180], for: 12 }, { at: 60, with: 'coal', r: 4, from: [80, 170], to: [128, 170], for: 20 }, { at: 120, with: 'fire', r: 6, from: [80, 190], to: [128, 190], for: 30 }],
    ],
  },
  {
    id: 'bridge', chapter: 2, name: 'Pave the way', say: 'Close the gap in the road with something that lasts.',
    hint: 'Two things here turn to stone when they meet water.',
    build: [
      { put: 'wall', box: [0, 180, 70, 108] }, { put: 'wall', box: [138, 180, 70, 108] }, { put: 'wall', box: [70, 226, 68, 62] }, { put: 'water', box: [70, 206, 68, 20] },
    ],
    give: { lava: 2550, quicklime: 2900, sand: 300 }, par: 1500,
    goals: [{ of: ['stone', 'limestone', 'glass'], least: 700, in: [70, 176, 68, 50] }],
    answers: [
      [{ at: 0, with: 'lava', r: 6, from: [76, 150], to: [119, 150], for: 31 }],
      [{ at: 0, with: 'quicklime', r: 6, from: [76, 150], to: [125, 150], for: 35 }],
    ],
  },
  {
    id: 'boiler', chapter: 2, name: 'The boiler', say: 'Burst the glass box. Nothing can be poured over it.',
    hint: 'Heat the plate from the sides. Water that boils in a shut box pushes.',
    build: [
      { put: 'glass', frame: [70, 150, 68, 80] }, { put: 'water', box: [74, 196, 60, 30] }, { put: 'metal', box: [62, 230, 84, 6] }, { put: 'wall', cup: [40, 180, 128, 66] },
    ],
    closed: [[62, 0, 84, 230]],
    give: { lava: 3250, thermite: 1300, coal: 700, fire: 300 }, par: 850,
    goals: [{ of: 'glass', most: 990 }],
    answers: [
      [{ at: 0, with: 'lava', r: 5, from: [53, 160], for: 100 }, { at: 101, with: 'lava', r: 5, from: [155, 160], for: 11 }],
      [{ at: 0, with: 'thermite', r: 5, from: [53, 200], for: 30 }, { at: 80, with: 'lava', r: 3, from: [53, 200], for: 20 }],
    ],
  },
  // ---- Life ----
  {
    id: 'pond', chapter: 3, name: 'The green pond', say: 'Clean the slime out of the pond. The water stays.',
    hint: 'Something here is hungry for slime.',
    build: [{ put: 'stone', cup: [24, 190, 160, 98] }, { put: 'water', box: [28, 226, 152, 58] }, { put: 'slime', box: [90, 280, 36, 4] }],
    give: { fish: 30, salt: 1650 }, par: 20,
    goals: [{ of: 'slime', most: 12 }, { of: ['water', 'brine'], least: 6000 }],
    answers: [
      [{ at: 0, with: 'fish', r: 6, from: [60, 240], to: [69, 240], for: 5 }],
      [{ at: 0, with: 'salt', r: 8, from: [64, 200], to: [95, 200], for: 12 }],
    ],
  },
  {
    id: 'ants', chapter: 3, name: 'A bigger family', say: 'Three ants live here. Make it eight.',
    hint: 'An ant that has eaten three times is two ants. Spread the food out.',
    build: [{ put: 'soil', box: [0, 250, 208, 38] }, { put: 'wood', line: [40, 249, 60, 210], thick: 5 }, { put: 'wood', line: [60, 210, 90, 200], thick: 4 }, { put: 'ant', box: [100, 248, 1, 1] }, { put: 'ant', box: [110, 248, 1, 1] }, { put: 'ant', box: [120, 248, 1, 1] }],
    give: { seed: 110, bloom: 110, plant: 60 }, par: 60,
    goals: [{ of: 'ant', least: 8 }],
    answers: [
      [{ at: 0, with: 'seed', r: 2, from: [70, 240], to: [112, 240], for: 69 }],
      [{ at: 0, with: 'bloom', r: 1, from: [70, 247], to: [109, 247], for: 22 }],
    ],
  },
  {
    id: 'meadow', chapter: 3, name: 'Meadow', say: 'Get four flowers open at once: 20 cells of bloom.',
    hint: 'Seeds want wet soil. Snow is water that takes its time.',
    build: [{ put: 'soil', box: [0, 240, 208, 48] }],
    give: { seed: 30, water: 2200, snow: 2550 }, par: 1350,
    goals: [{ of: 'bloom', least: 20 }],
    answers: [
      [{ at: 0, with: 'water', r: 7, from: [20, 160], to: [101, 160], for: 12 }, { at: 200, with: 'seed', r: 6, from: [16, 200], to: [20, 200], for: 2 }],
      [{ at: 0, with: 'snow', r: 8, from: [20, 200], to: [96, 200], for: 14 }, { at: 900, with: 'seed', r: 6, from: [16, 200], to: [23, 200], for: 3 }],
    ],
  },
  {
    id: 'bees', chapter: 3, name: 'Smoke the bees', say: 'Get five bees down on the ground, alive.',
    hint: 'Bees fall asleep in smoke.',
    build: [{ put: 'wall', box: [0, 60, 208, 4] }, { put: 'wall', box: [30, 64, 4, 190] }, { put: 'wall', box: [174, 64, 4, 190] }, { put: 'bee', box: [60, 100, 90, 60], every: 397 }],
    open: [[34, 64, 140, 224]],
    give: { smoke: 2900, cryo: 2900, fire: 80 }, par: 1700,
    goals: [{ of: 'bee', least: 5, in: [0, 268, 208, 20] }],
    answers: [
      [{ at: 0, with: 'smoke', r: 9, from: [44, 200], to: [117, 200], for: 43 }],
      [{ at: 0, with: 'cryo', r: 5, from: [40, 72], to: [125, 72], for: 40 }],
    ],
  },
  {
    id: 'weeds', chapter: 3, name: 'Weeds', say: 'The pipe is overgrown. Clear it, so that the gold comes down.',
    hint: 'Dry weeds have one great enemy, and it is hot.',
    build: [
      { put: 'wall', box: [70, 60, 6, 140] }, { put: 'wall', box: [132, 60, 6, 140] }, { put: 'plant', box: [76, 130, 56, 18] }, { put: 'gold', box: [96, 120, 16, 10] }, { put: 'wall', cup: [58, 230, 92, 58] },
    ],
    open: [[0, 0, 208, 136]],
    give: { fire: 400, salt: 1650, slime: 200, ant: 6 }, par: 200,
    goals: [{ of: 'gold', least: 55, in: [62, 230, 84, 54] }],
    answers: [
      [{ at: 0, with: 'fire', r: 5, from: [82, 126], to: [121, 126], for: 18 }],
      [{ at: 0, with: 'salt', r: 7, from: [84, 100], to: [102, 100], for: 27 }],
    ],
  },
  {
    id: 'break', chapter: 3, name: 'Firebreak', say: 'Save the barn on the right, until the fire has died down.',
    hint: 'Cut the beam where it meets the barn.',
    build: [
      { put: 'wood', box: [22, 274, 6, 10] }, { put: 'wood', box: [22, 270, 6, 4], at: 700 }, { put: 'fire', box: [18, 262, 10, 8] }, { put: 'wood', box: [28, 274, 112, 4] }, { put: 'wood', box: [140, 200, 60, 88] },
    ],
    closed: [[0, 0, 56, 288], [136, 0, 72, 288]],
    give: { acid: 550, water: 6900, slime: 60 }, par: 550,
    goals: [{ of: 'wood', least: 5000, in: [140, 200, 60, 88] }, { of: 'fire', most: 45 }],
    answers: [
      [{ at: 0, with: 'acid', r: 1, from: [62, 266], to: [78, 266], for: 160 }],
      [{ at: 0, with: 'water', r: 8, from: [96, 200], for: 120 }],
    ],
  },
  {
    id: 'fishbowl', chapter: 3, name: 'Fishbowl', say: 'Four fish, alive, in the bowl. The way in is narrow.',
    hint: 'Water first, then the fish, straight down the middle.',
    build: [{ put: 'glass', cup: [50, 200, 108, 88] }, { put: 'glass', box: [54, 200, 42, 4] }, { put: 'glass', box: [112, 200, 42, 4] }, { put: 'wall', line: [20, 130, 92, 180], thick: 4 }, { put: 'wall', line: [188, 130, 116, 180], thick: 4 }],
    open: [[0, 0, 208, 128]],
    give: { fish: 30, water: 3000, snow: 4700 }, par: 1800,
    goals: [{ of: 'fish', least: 4, in: [54, 204, 100, 80] }, { of: ['water', 'brine'], least: 600, in: [54, 204, 100, 80] }],
    answers: [
      [{ at: 0, with: 'water', r: 7, from: [104, 80], for: 40 }, { at: 150, with: 'fish', r: 4, from: [104, 100], for: 18 }],
      [{ at: 0, with: 'snow', r: 8, from: [104, 80], for: 56 }, { at: 2200, with: 'fish', r: 4, from: [104, 100], for: 8 }],
    ],
  },
  // ---- Think ----
  {
    id: 'amalgam', chapter: 4, name: 'The flat road', say: 'Get the gold along the road and into the cup.',
    hint: 'Gold does not flow. Mercury does, and it swallows gold. It can be boiled off afterwards.',
    build: [{ put: 'wall', box: [0, 216, 134, 8] }, { put: 'gold', box: [16, 206, 40, 10] }, { put: 'wall', cup: [128, 238, 74, 50] }],
    give: { mercury: 2700, lava: 2200, gunpowder: 900, fire: 130 }, par: 600,
    goals: [{ of: 'gold', least: 100, in: [132, 220, 66, 64] }],
    answers: [
      [{ at: 0, with: 'mercury', r: 4, from: [20, 150], to: [50, 150], for: 60 }, { at: 700, with: 'lava', r: 5, from: [140, 200], to: [181, 200], for: 33 }],
      [{ at: 0, with: 'gunpowder', r: 4, from: [8, 190], for: 40 }, { at: 100, with: 'fire', r: 4, from: [10, 200], for: 10 }],
    ],
  },
  {
    id: 'vault', chapter: 4, name: 'No powder, no fuse', say: 'Break the vault: 230 cells of its stone must go.',
    hint: 'Two of these are harmless apart.',
    build: [{ put: 'wall', box: [54, 280, 100, 8] }, { put: 'stone', frame: [64, 220, 80, 60], thick: 12 }, { put: 'gold', box: [76, 256, 56, 12] }],
    give: { oil: 900, acid: 900, fire: 60, thermite: 1800, lava: 200 }, par: 1100,
    goals: [{ of: 'stone', most: 2554 }],
    answers: [
      [{ at: 0, with: 'oil', r: 4, from: [84, 200], to: [118, 200], for: 17 }, { at: 30, with: 'acid', r: 4, from: [84, 200], to: [114, 200], for: 23 }],
      [{ at: 0, with: 'thermite', r: 5, from: [80, 190], to: [114, 190], for: 29 }, { at: 90, with: 'lava', r: 4, from: [104, 190], for: 20 }],
    ],
  },
  {
    id: 'charcoal', chapter: 4, name: 'The charcoal burner', say: 'Make 200 coal. Wood that burns in the open will not do.',
    hint: 'Wood cooks to coal where no air gets in. Bury it, and heat the lid.',
    build: [{ put: 'wall', cup: [54, 220, 100, 68], thick: 6 }],
    give: { wood: 1400, sand: 1500, lava: 2550, limestone: 900 }, par: 2300,
    goals: [{ of: 'coal', least: 200 }],
    answers: [
      [{ at: 0, with: 'wood', r: 4, from: [66, 276], to: [142, 276], for: 10 }, { at: 20, with: 'lava', r: 5, from: [66, 250], to: [136, 250], for: 37 }],
      [{ at: 0, with: 'wood', r: 4, from: [66, 276], to: [142, 276], for: 10 }, { at: 20, with: 'sand', r: 3, from: [64, 250], to: [144, 250], for: 40 }, { at: 80, with: 'lava', r: 5, from: [66, 240], to: [136, 240], for: 37 }],
    ],
  },
  {
    id: 'cycle', chapter: 4, name: 'Round and round', say: 'Move the block of limestone down into the mould.',
    hint: 'Burn the block to powder and let it fall. Then wet the powder, and wait.',
    build: [
      { put: 'wall', box: [74, 90, 6, 120] }, { put: 'wall', box: [128, 90, 6, 120] }, { put: 'limestone', box: [80, 150, 48, 10] }, { put: 'wall', cup: [62, 240, 84, 48] },
    ],
    give: { lava: 900, coal: 500, snow: 1650, water: 1650 }, par: 1500,
    open: [[80, 0, 48, 150]],
    goals: [{ of: 'limestone', least: 60, in: [66, 230, 76, 54] }],
    answers: [
      [{ at: 0, with: 'lava', r: 4, from: [88, 110], to: [110, 110], for: 17 }, { at: 1200, with: 'water', r: 4, from: [90, 110], to: [115, 110], for: 36 }],
      [{ at: 0, with: 'lava', r: 4, from: [88, 110], to: [110, 110], for: 17 }, { at: 1000, with: 'snow', r: 4, from: [86, 110], to: [104, 110], for: 41 }],
    ],
  },
  {
    id: 'balloon', chapter: 4, name: 'Lighter than air', say: 'Fill the bell with hydrogen: 60 cells of it.',
    hint: 'There is metal in the pool. What eats metal?',
    build: [
      { put: 'glass', box: [54, 100, 100, 4] }, { put: 'glass', box: [54, 104, 4, 60] }, { put: 'glass', box: [150, 104, 4, 60] }, { put: 'wall', cup: [30, 210, 148, 60] }, { put: 'wall', box: [84, 270, 40, 18] },
      { put: 'metal', box: [90, 256, 30, 10] }, { put: 'battery', box: [100, 250, 10, 6] }, { put: 'water', box: [34, 244, 140, 6] },
    ],
    closed: [[0, 0, 208, 190]],
    give: { salt: 1350, acid: 1650, water: 900 }, par: 800,
    goals: [{ of: 'hydrogen', least: 60, in: [58, 104, 92, 80] }],
    answers: [
      [{ at: 0, with: 'acid', r: 5, from: [50, 196], to: [93, 196], for: 25 }],
      [{ at: 0, with: 'salt', r: 2, from: [50, 196], to: [156, 196], for: 60 }],
    ],
  },
  {
    id: 'locks', chapter: 4, name: 'Three locks', say: 'Wood, limestone and ice lie one below the other. Bring the gold all the way down.',
    hint: 'One lock at a time: what burns, what fizzes, what melts. Go gently, or the gold hangs on.',
    build: [
      { put: 'wall', box: [74, 60, 6, 160] }, { put: 'wall', box: [128, 60, 6, 160] }, { put: 'gold', box: [98, 82, 12, 10] }, { put: 'wood', box: [80, 92, 48, 6] },
      { put: 'limestone', box: [80, 140, 48, 6] }, { put: 'ice', box: [80, 190, 48, 8], at: -150 }, { put: 'wall', cup: [62, 240, 84, 48] },
    ],
    open: [[0, 0, 208, 92]],
    give: { salt: 500, acid: 1650, lava: 900, fire: 180 }, par: 1050,
    goals: [{ of: 'gold', least: 50, in: [66, 240, 76, 44] }],
    answers: [
      [{ at: 0, with: 'fire', r: 3, from: [84, 90], to: [124, 90], for: 20 }, { at: 400, with: 'acid', r: 1, from: [84, 70], to: [122, 70], for: 284 }, { at: 1400, with: 'salt', r: 4, from: [88, 70], to: [120, 70], for: 40 }],
      [{ at: 0, with: 'acid', r: 1, from: [84, 70], to: [113, 70], for: 291 }, { at: 1200, with: 'lava', r: 4, from: [88, 70], to: [103, 70], for: 19 }],
    ],
  },
];
