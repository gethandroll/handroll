// What the platform's browser checks on a game's page, after a play. Each check gets a Playwright page already showing
// the app, and what the page logged and was refused, and answers `true` or one sentence on what failed.
//
// What runs in the page is a string, never a function: this file is bundled for the Worker, and a bundler may rewrite a
// function's body into code that needs helpers the page does not have.

/** @typedef {import('../../../src/contract').Check} Check */

/** The screen of the phone a game is made for. */
const SCREEN = { width: 390, height: 844 };

/** In the page: waits two frames for the app to answer a resize, then looks at what scrolls and where the canvas lies. */
const LOOK = `(async () => {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const root = document.documentElement;
  const down = root.scrollHeight - innerHeight;
  const across = root.scrollWidth - innerWidth;
  if (down > 1) return 'The page scrolls down by ' + Math.round(down) + ' px on a ${SCREEN.width} by ${SCREEN.height} screen: size it to the screen with 100% or dvh, and no margin.';
  if (across > 1) return 'The page scrolls sideways by ' + Math.round(across) + ' px on a ${SCREEN.width} by ${SCREEN.height} screen: nothing may be wider than the screen.';
  let largest;
  for (const canvas of document.querySelectorAll('canvas')) {
    const box = canvas.getBoundingClientRect();
    if (!largest || box.width * box.height > largest.width * largest.height) largest = box;
  }
  if (largest && (largest.left < -1 || largest.top < -1 || largest.right > innerWidth + 1 || largest.bottom > innerHeight + 1))
    return 'The largest canvas, ' + Math.round(largest.width) + ' by ' + Math.round(largest.height) + ' px at ' + Math.round(largest.left) + ', ' + Math.round(largest.top) + ', does not lie inside a ${SCREEN.width} by ${SCREEN.height} screen.';
  return true;
})()`;

/** In a blank page: whether any of the PNGs, given as base64, holds more than one colour. */
const coloured = (pngs) => `(async () => {
  for (const base64 of ${JSON.stringify(pngs)}) {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 4; i < pixels.length; i += 4)
      if (pixels[i] !== pixels[0] || pixels[i + 1] !== pixels[1] || pixels[i + 2] !== pixels[2] || pixels[i + 3] !== pixels[3]) return true;
  }
  return false;
})()`;

/** @type {Check} At 390 by 844 the page scrolls neither down nor sideways, and the largest canvas lies inside the screen. */
export const fits = async (page) => {
  await page.setViewportSize(SCREEN);
  return page.evaluate(LOOK);
};

/** @type {Check} Two screenshots 500 ms apart are not both one colour, whether the page is drawn in 2D or in WebGL. */
export const draws = async (page) => {
  const first = (await page.screenshot()).toString('base64');
  await page.waitForTimeout(500);
  const second = (await page.screenshot()).toString('base64');
  // The page's own policy may refuse a data: image, so the pictures are read in a page of no app's.
  const reader = await page.context().newPage();
  try {
    if (await reader.evaluate(coloured([first, second]))) return true;
  } finally {
    await reader.close();
  }
  return 'The page shows one colour, twice, 500 ms apart: nothing is drawn.';
};

/** @type {Check} The page logged no error and threw nothing, and every request it made was let through. */
export const clean = async (_page, seen) => {
  const error = seen.console.find((line) => line.level === 'error');
  if (error) return `The page logged an error: ${error.text}`;
  if (seen.refused.length) return `The page asked for ${seen.refused.join(', ')}, which its policy refuses: an app loads nothing from another host.`;
  return true;
};

export default { fits, draws, clean };
