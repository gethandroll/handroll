// The search for a way to clear the table, off the page's thread, so that a tap never waits for it.
import { layoutById } from './layouts.js';
import { solve } from './rules.js';

onmessage = ({ data: { id, layout, tables } }) => {
  const shape = layoutById.get(layout);
  const way = solve(shape, tables.at(-1));
  // No way from here: how many moves back there was one.
  let back = 0;
  if (way === null) for (back = 1; back < tables.length && !solve(shape, tables.at(-1 - back)); ) back++;
  postMessage({ id, way, back });
};
