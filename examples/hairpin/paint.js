// The four skies a road can lie under, each with a few inks, as a travel poster is printed: every colour is flat, and light
// comes in three steps. Whatever is near is dark or bright against what is far, so the road is never lost.

export const SKIES = {
  lemon: {
    sky: ['#0a9bff', '#5fd4ff', '#fff27a'], sun: '#fffce0', halo: '#fff9b0', sunAt: [0.55, 0.5, -0.7],
    fog: '#c8f7b4', ridges: ['#7fe3b0', '#35bfae', '#1391a8'], cloud: '#ffffff',
    ground: ['#0fb457', '#35d35a', '#b6ee37'], rock: '#ff5f9e', shade: [0.42, 0.44, 0.86],
    road: { tar: '#40308f', dirt: '#ffb340', snow: '#9be8ff' }, wear: { tar: '#37277f', dirt: '#ff9a2b', snow: '#74ccf5' },
    line: '#ffffff', edge: '#ffd21f', kerb: ['#ff2456', '#ffffff'], rail: ['#ff2456', '#ffffff'],
    leaf: ['#067a52', '#0b9a55', '#045c4e'], trunk: '#5a1f7a', wall: ['#ff7ab0', '#ffd93b', '#ff8a3c'], roof: '#d3134f',
    dust: { tar: '#ffffff', dirt: '#ffd27a', snow: '#ffffff' }, skid: '#1c1052', trees: ['cypress', 'umbrella', 'umbrella', 'bush'],
  },
  ember: {
    sky: ['#4a10b0', '#ff2f86', '#ffc23a'], sun: '#fff3a8', halo: '#ffdd55', sunAt: [-0.5, 0.26, -0.8],
    fog: '#ff9a5a', ridges: ['#ff6a5e', '#d42a86', '#7a1a9c'], cloud: '#ff9ac0',
    ground: ['#e02a5c', '#ff5238', '#ff8a2a'], rock: '#8d1386', shade: [0.5, 0.26, 0.72],
    road: { tar: '#2c1160', dirt: '#ffd256', snow: '#bff2ff' }, wear: { tar: '#241052', dirt: '#ffb52e', snow: '#8fd8ff' },
    line: '#ffe45c', edge: '#19e0c8', kerb: ['#19e0c8', '#ffffff'], rail: ['#19e0c8', '#ffffff'],
    leaf: ['#0a9c98', '#0cc2ae', '#0a6d86'], trunk: '#3a0f5e', wall: ['#ffe45c', '#19e0c8', '#ff7ab0'], roof: '#5a0f86',
    dust: { tar: '#ffe9c2', dirt: '#fff0a6', snow: '#ffffff' }, skid: '#c2541a', trees: ['cypress', 'agave', 'agave', 'umbrella'],
  },
  ice: {
    sky: ['#1530d8', '#3f9bff', '#c4fff2'], sun: '#ffffff', halo: '#e6fffb', sunAt: [0.3, 0.42, -0.85],
    fog: '#b9ecff', ridges: ['#8fc4ff', '#5a8ef8', '#3558dd'], cloud: '#ffffff',
    ground: ['#d9efff', '#f2faff', '#ffffff'], rock: '#5a4be8', shade: [0.44, 0.56, 1],
    road: { tar: '#23248f', dirt: '#ffb340', snow: '#6fd3ff' }, wear: { tar: '#1c1c7c', dirt: '#ff9a2b', snow: '#4fb8f2' },
    line: '#ffffff', edge: '#ff2f8e', kerb: ['#ff2f8e', '#ffffff'], rail: ['#ff2f8e', '#ffe01f'],
    leaf: ['#1148b8', '#0c74c8', '#1a2f9c'], trunk: '#2a1a80', wall: ['#ff5f7e', '#ffd21f', '#19c8c0'], roof: '#ffffff',
    dust: { tar: '#ffffff', dirt: '#ffd27a', snow: '#ffffff' }, skid: '#2f7fd6', trees: ['pine', 'pine', 'pine', 'bush'],
  },
  neon: {
    sky: ['#0a0440', '#4a12a8', '#ff3c98'], sun: '#fff04d', halo: '#ff9a5a', sunAt: [-0.35, 0.34, -0.85],
    fog: '#8a1fa8', ridges: ['#b02aa8', '#6a1cae', '#2f1190'], cloud: '#7a2fd0',
    ground: ['#2b1ca8', '#3a2bd0', '#5a3cf0'], rock: '#a01fc0', shade: [0.4, 0.34, 0.8],
    road: { tar: '#12093f', dirt: '#ff7a4a', snow: '#a8c8ff' }, wear: { tar: '#0d0633', dirt: '#f0602f', snow: '#86a8ff' },
    line: '#36ffd0', edge: '#ff3c98', kerb: ['#36ffd0', '#ff3c98'], rail: ['#36ffd0', '#ff3c98'],
    leaf: ['#0cc8a0', '#089a98', '#0a7a90'], trunk: '#1a0c5a', wall: ['#ffe04a', '#ff5f9e', '#36ffd0'], roof: '#ff3c98',
    dust: { tar: '#e8d8ff', dirt: '#ffc08a', snow: '#ffffff' }, skid: '#05021f', trees: ['cypress', 'cypress', 'umbrella', 'pine'],
  },
};

/** The cars' colours: yours, your best's, and whoever else is on the road. */
export const CARS = { you: { body: '#d7ff1f', dark: '#1a0b3d', trim: '#ff2f7a' }, best: '#ffffff', rival: '#ff2f9a' };
export const MEDALS = { ace: '#c04dff', gold: '#ffc400', silver: '#b8e4ff', bronze: '#ff8a4c' };
