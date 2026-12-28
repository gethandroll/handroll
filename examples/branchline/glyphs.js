// The six signs, one for each kind of place, as outlines in a box of 24. They are told apart by shape alone: at the size of a
// waiting person's sign there is no room for detail, and colour belongs to the lines.
export const GLYPHS = [
  'M12 2L22 11V22H2V11Z', // a house
  'M12 2.5A9.5 9.5 0 1 1 12 21.5A9.5 9.5 0 1 1 12 2.5Z', // a coin
  'M8.6 2H15.4V8.6H22V15.4H15.4V22H8.6V15.4H2V8.6H8.6Z', // the sails of a mill
  'M12.5 1.5L22 19H1.5Z', // a sail
  'M2 2H7V6H9.5V2H14.5V6H17V2H22V22H2Z', // a tower
  'M12 1.5L15 8.6L22.7 9.2L16.8 14.2L18.7 21.8L12 17.7L5.3 21.8L7.2 14.2L1.3 9.2L9 8.6Z', // a star
];
export const PLACES = ['a village', 'a market', 'a mill', 'the harbour', 'the castle', 'the fair'];
export const PLACE = ['Village', 'Market', 'Mill', 'Harbour', 'Castle', 'Fair'];

/** The colours of the seven lines. Each also has a name and a letter, which the screens show. */
export const LINE_COLOURS = ['#ff2440', '#ffd400', '#2546ff', '#ff7a00', '#00d9c4', '#9a22ff', '#ff5ccf'];
export const INK = '#1b0f3d';

/** The signs drawn into one picture for the 3D view: a row of six, white with a dark edge, then the pin's parts. */
export function signSheet() {
  const canvas = document.createElement('canvas');
  const cell = 96;
  canvas.width = cell * 8;
  canvas.height = cell;
  const ctx = canvas.getContext('2d');
  for (const [i, d] of GLYPHS.entries()) {
    ctx.save();
    ctx.translate(i * cell + 14, 14);
    ctx.scale((cell - 28) / 24, (cell - 28) / 24);
    const path = new Path2D(d);
    ctx.lineJoin = 'round';
    // Red holds the edge and green the face, so one picture serves every colour.
    ctx.strokeStyle = '#f00';
    ctx.lineWidth = 8;
    ctx.stroke(path);
    ctx.fillStyle = '#ff0';
    ctx.fill(path);
    ctx.restore();
  }
  // A plus, for what has just been carried, and a warning.
  ctx.fillStyle = '#ff0';
  ctx.strokeStyle = '#f00';
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  const bang = new Path2D('M40 16H56L53 56H43Z M42 66H54V78H42Z');
  ctx.translate(6 * cell, 0);
  ctx.stroke(bang);
  ctx.fill(bang);
  ctx.translate(cell, 0);
  const ring = new Path2D();
  ring.arc(48, 48, 30, 0, 7);
  ctx.stroke(ring);
  ctx.fill(ring);
  return canvas;
}

