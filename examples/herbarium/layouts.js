// The sheets: where the tiles of a deal lie, each on a table of its own colour. A layer is `[across, down, rows]`: `#` is
// a tile, and the layer is moved by that many half tiles. Layers go from the table up. At most 6 tiles across and 7 down,
// so that a tile is never small on a phone held upright. They lie in the order the first sheets take them, from few tiles to many.
const SHEETS = [
  { id: 'posy', name: 'Posy', table: '#1430c8', layers: [[0, 0, '.##./####/####/####/.##.'], [1, 1, '#.#/.../.../#.#'], [2, 3, '##/##']] },
  { id: 'river', name: 'River', table: '#006e7a', layers: [[0, 0, '###.../.###../..###./...###/..###./.###../###...'], [1, 0, '#./.#./..#./...#./..#./.#./#.']] },
  { id: 'leaf', name: 'Leaf', table: '#1a7a1a', layers: [[0, 0, '...##/..###/.####/####./###../##...'], [1, 1, '..#./.##./##../#...']] },
  { id: 'gate', name: 'Garden gate', table: '#4a3dd6', layers: [[0, 0, '.####./##..##/#....#/#....#/#....#/##..##'], [0, 0, '..##../#....#/#....#/#....#/#....#/#....#']] },
  { id: 'daisy', name: 'Daisy', table: '#00704a', layers: [[1, 0, '.##./####'], [0, 4, '#####/#####'], [1, 8, '####/.##.'], [2, 3, '###/#.#/###'], [3, 4, '##/##']] },
  { id: 'sundial', name: 'Sundial', table: '#b34400', layers: [[0, 0, '.###./#####/##.##/#####/.###.'], [1, 0, '.##./.../#..#/#..#/..../.##.'], [4, 1, '#/./#']] },
  { id: 'snail', name: 'Snail', table: '#7a1066', layers: [[0, 0, '.####./#....#/#.##.#/#.##.#/#...../.#####'], [0, 0, '.#..#./#....#/..##../#....#/....../.#...#'], [0, 5, '..##..']] },
  { id: 'steps', name: 'Garden steps', table: '#b00f73', layers: [[0, 0, '..###/..###/#####/#####/###../###..'], [0, 0, '...##/..###/..##./.##../###../##...'], [0, 0, '...##/...#./...../...../.#.../##...']] },
  { id: 'pots', name: 'Flowerpots', table: '#c2330a', layers: [[0, 0, '##.##/##.##/...../...../##.##/##.##'], [3, 4, '##/##'], [0, 0, '##.##/##.##/...../...../##.##/##.##'], [3, 4, '##/##'], [1, 1, '#..#/..../..../..../#..#']] },
  { id: 'windmill', name: 'Windmill', table: '#0b57c2', layers: [[0, 0, '##..##/###.##/.####./..##../.####./##.###/##..##'], [0, 0, '#....#/.#..#./..##../..##../..##../.#..#./#....#'], [5, 5, '#/#']] },
  { id: 'beds', name: 'Two beds', table: '#6b2fa0', layers: [[0, 0, '######/######/....../######/######'], [1, 0, '#.#.#/#.#.#/...../#.#.#/#.#.#'], [1, 1, '#...#/.../.../#...#']] },
  { id: 'bridge', name: 'Bridge', table: '#1f6a3a', layers: [[0, 0, '..##../.####./######/##..##/##..##/#....#'], [0, 0, '..##../.####./######/#....#/#....#/#....#'], [0, 1, '..##../..##../#....#/#....#']] },
  { id: 'ladybird', name: 'Ladybird', table: '#a80f1f', layers: [[0, 0, '.#..#./..##../.####./######/######/######/.####.'], [0, 4, '.#..#./#.##.#/#.##.#/#.##.#/.#..#.'], [0, 6, '..##../..##../..##..']] },
  { id: 'butterfly', name: 'Butterfly', table: '#5a18b8', layers: [[0, 0, '##..##/######/######/.####./######/##..##'], [0, 2, '##..##/.####./..##../##..##'], [0, 2, '.#..#./..##../..##../.#..#.'], [0, 5, '..##..']] },
  { id: 'wall', name: 'Garden wall', table: '#0a6f86', layers: [[0, 0, '#####'], [1, 2, '#####'], [0, 4, '#####'], [1, 6, '#####'], [0, 8, '#####'], [1, 10, '#####'], [1, 1, '####/####/####/####/####'], [3, 3, '##./.../.##']] },
  { id: 'fountain', name: 'Fountain', table: '#0d4fa8', layers: [[0, 0, '#.##.#/######/.####./..##../..##../.####./######'], [0, 0, '#....#/.####./..##../..##../..##../..##../######'], [0, 2, '.#..#./..##../....../..##../....../..##..']] },
  { id: 'vase', name: 'Vase', table: '#11479e', layers: [[0, 0, '##..##/######/.####./..##../.####./######/.####.'], [0, 0, '#....#/.####./..##../..##../.####./.####./..##..'], [0, 2, '..##../..##../....../..##../..##..'], [0, 9, '..##..']] },
  { id: 'pond', name: 'Lily pond', table: '#0f5fae', layers: [[0, 0, '###.../######/.#####/######/#####./######/...###'], [0, 2, '##.##./..####/####../####../.##.##'], [1, 3, '#.#../..##./.##../...#.'], [5, 6, '#']] },
  { id: 'crown', name: 'Crown', table: '#3a22b8', layers: [[0, 0, '#.##.#/#.##.#/######/######/######/######'], [0, 0, '#.##.#/....../#.##.#/######/#....#/######'], [0, 6, '.#..#./..##../.#..#.']] },
  { id: 'wreath', name: 'Wreath', table: '#a3123c', layers: [[0, 0, '.####./######/##..##/##..##/##..##/######/.####.'], [0, 0, '.####./##..##/#....#/#....#/#....#/##..##/.####.'], [0, 0, '..##../.#..#./....../#....#/....../.#..#./..##..']] },
  { id: 'trellis', name: 'Trellis', table: '#00693a', layers: [[0, 0, '######/#.##.#/######/#.##.#/######/#.##.#/######'], [0, 0, '#.##.#/#.##.#/#.##.#/....../#.##.#/#.##.#/#.##.#'], [0, 2, '#....#/..##../....../..##../#....#']] },
  { id: 'greenhouse', name: 'Greenhouse', table: '#006655', layers: [[0, 0, '..##../.####./######/######/######/######/######'], [0, 2, '..##../.####./#.##.#/#.##.#/#.##.#/######'], [0, 4, '#.##.#/....../#.##.#/....../#....#']] },
  { id: 'beehive', name: 'Beehive', table: '#8a1fa8', layers: [[0, 0, '..##../.####./######/######/######/######/######'], [1, 2, '.#.#./#####/#####/#####/#####'], [2, 4, '.##./####/####/.##.'], [3, 6, '###/###'], [4, 7, '##']] },
  { id: 'bouquet', name: 'Bouquet', table: '#c01452', layers: [[0, 0, '.####./######/######/######/.####./..##../.####.'], [0, 0, '.####./.####./######/.####./.####./..##../..##..'], [1, 1, '.###./.###./.###./.###.'], [2, 2, '.##./.##./.##.'], [3, 3, '.#./.#.']] },
];

/** Every place of a sheet, from the table up: `x` and `y` of its corner in half tiles, `z` its layer. */
function placesOf(layers) {
  const at = new Map();
  for (const [dx, dy, rows] of layers)
    rows.split('/').forEach((row, r) =>
      [...row].forEach((mark, c) => {
        if (mark !== '#') return;
        const [x, y] = [dx + c * 2, dy + r * 2];
        // On the table, or one above the highest tile it touches.
        let z = 0;
        for (const p of at.values()) if (Math.abs(p.x - x) < 2 && Math.abs(p.y - y) < 2) z = Math.max(z, p.z + 1);
        at.set(`${x},${y},${z}`, { x, y, z });
      }),
    );
  return [...at.values()].sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
}

export const LAYOUTS = SHEETS.map(({ layers, ...sheet }) => {
  const places = placesOf(layers);
  const touch = (a, b) => Math.abs(a.y - b.y) < 2;
  /** For each place, the places that hold it down: on top of it, on the next layer or hanging over it from a higher one, beside it on the left, and on the right. */
  const over = places.map((p) => places.flatMap((q, i) => (q.z > p.z && touch(p, q) && Math.abs(q.x - p.x) < 2 ? [i] : [])));
  const beside = (side) => places.map((p) => places.flatMap((q, i) => (q.z === p.z && touch(p, q) && q.x === p.x + side ? [i] : [])));
  return {
    ...sheet,
    places,
    over,
    left: beside(-2),
    right: beside(2),
    across: Math.max(...places.map((p) => p.x)) / 2 + 1,
    down: Math.max(...places.map((p) => p.y)) / 2 + 1,
    high: Math.max(...places.map((p) => p.z)) + 1,
  };
});

export const layoutById = new Map(LAYOUTS.map((layout) => [layout.id, layout]));
