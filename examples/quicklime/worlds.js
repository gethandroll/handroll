// The worlds there are to begin with. The first one is what a new player sees.
export const STARTERS = [
  {
    id: 'valley', name: 'The valley',
    build: [
      { put: 'stone', box: [0, 262, 208, 26] }, { put: 'stone', line: [150, 264, 176, 176], thick: 26 }, { put: 'stone', line: [206, 264, 192, 176], thick: 22 }, { put: 'lava', box: [178, 190, 12, 74] }, { put: 'stone', box: [160, 236, 44, 40] },
      { put: 'air', box: [174, 160, 18, 26] }, { put: 'lava', box: [172, 186, 22, 50] }, { put: 'soil', box: [0, 236, 62, 28] }, { put: 'soil', line: [58, 246, 78, 264], thick: 16 }, { put: 'soil', disc: [28, 236, 14] },
      { put: 'water', box: [78, 244, 60, 18] }, { put: 'stone', line: [132, 262, 150, 236], thick: 12 }, { put: 'fish', box: [90, 252, 40, 6], every: 47 },
      { put: 'plant', line: [22, 224, 18, 190], thick: 2 }, { put: 'plant', line: [18, 202, 30, 186], thick: 2 }, { put: 'plant', line: [44, 234, 50, 206], thick: 2 }, { put: 'plant', line: [48, 216, 40, 200], thick: 1 },
      { put: 'bloom', disc: [18, 188, 2] }, { put: 'bloom', disc: [31, 184, 2] }, { put: 'bloom', disc: [50, 204, 2] }, { put: 'bloom', disc: [40, 198, 1] }, { put: 'bee', box: [30, 160, 40, 24], every: 229 },
      { put: 'ant', box: [6, 214, 50, 6], every: 61 }, { put: 'wood', box: [96, 214, 3, 32] }, { put: 'wood', box: [122, 214, 3, 32] }, { put: 'wood', box: [90, 208, 42, 6] }, { put: 'snow', disc: [150, 170, 0] },
    ],
  },
  { id: 'empty', name: 'Nothing yet', build: [{ put: 'stone', box: [0, 276, 208, 12] }] },
  {
    id: 'kiln', name: 'The lime kiln',
    build: [
      { put: 'wall', box: [0, 276, 208, 12] }, { put: 'wall', line: [30, 150, 78, 214], thick: 6 }, { put: 'wall', line: [130, 150, 104, 214], thick: 6 }, { put: 'limestone', line: [54, 168, 108, 168], thick: 18 }, { put: 'coal', box: [66, 186, 50, 10] },
      { put: 'wood', box: [70, 198, 40, 4] }, { put: 'wall', box: [76, 214, 6, 16] }, { put: 'wall', box: [101, 214, 6, 16] }, { put: 'glass', cup: [52, 240, 80, 36] }, { put: 'water', box: [56, 256, 72, 16] },
      { put: 'echo', box: [170, 40, 4, 4] }, { put: 'sand', box: [166, 200, 30, 76] },
    ],
  },
  {
    id: 'works', name: 'The works',
    build: [
      { put: 'wall', box: [0, 270, 208, 18] }, { put: 'glass', frame: [16, 200, 70, 70] }, { put: 'brine', box: [20, 236, 62, 30] }, { put: 'metal', box: [48, 214, 4, 46] }, { put: 'metal', line: [50, 214, 50, 180], thick: 4 }, { put: 'metal', line: [50, 180, 150, 180], thick: 4 },
      { put: 'battery', box: [148, 176, 10, 10] }, { put: 'metal', line: [153, 186, 153, 240], thick: 4 }, { put: 'gunpowder', box: [140, 244, 40, 26] }, { put: 'stone', frame: [130, 226, 60, 44] }, { put: 'thermite', box: [100, 250, 20, 20] }, { put: 'rust', box: [94, 230, 14, 20] },
    ],
  },
  {
    id: 'cave', name: 'The ice cave',
    build: [
      { put: 'ice', box: [0, 0, 208, 44], at: -60 }, { put: 'ice', box: [0, 44, 40, 200], at: -60 }, { put: 'ice', box: [172, 44, 36, 200], at: -60 }, { put: 'ice', line: [70, 40, 74, 110], thick: 12, at: -60 }, { put: 'ice', line: [130, 40, 126, 90], thick: 14, at: -60 },
      { put: 'stone', box: [0, 256, 208, 32] }, { put: 'snow', box: [40, 236, 132, 20] }, { put: 'gold', box: [92, 246, 26, 10] }, { put: 'cryo', box: [120, 226, 40, 12] },
    ],
  },
  {
    id: 'garden', name: 'Slime garden',
    build: [
      { put: 'stone', box: [0, 278, 208, 10] }, { put: 'wood', box: [20, 210, 168, 6] }, { put: 'wood', box: [30, 216, 6, 62] }, { put: 'wood', box: [172, 216, 6, 62] }, { put: 'plant', box: [40, 202, 60, 8] }, { put: 'slime', box: [150, 200, 20, 10] },
      { put: 'oil', box: [60, 268, 90, 10] }, { put: 'salt', box: [4, 250, 20, 28] }, { put: 'bee', box: [60, 120, 80, 40], every: 331 }, { put: 'bloom', box: [50, 200, 40, 2], every: 5 }, { put: 'ant', box: [120, 200, 24, 6], every: 37 },
    ],
  },
];
