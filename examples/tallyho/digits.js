// The numerals, drawn as on a team's shirt: strokes on a cell of 60 by 100, so they fill whatever room there is.
import { h } from './page.js';

const PATHS = {
  0: 'M10 22 22 10H38L50 22V78L38 90H22L10 78Z',
  1: 'M12 28 31 12V90M10 90H52',
  2: 'M10 34V22L22 10H38L50 22V38L10 78V90H59',
  3: 'M10 32V22L22 10H38L50 22V38L39 49 50 60V78L38 90H22L10 78V68M20 49H39',
  4: 'M41 99V14L10 58V70H59',
  5: 'M58 10H12V43H38L50 55V78L38 90H22L10 78V68',
  6: 'M50 30V22L38 10H22L10 22V78L22 90H38L50 78V58L38 46H10',
  7: 'M1 10H50V24L25 99',
  8: 'M22 49 10 38V22L22 10H38L50 22V38L38 49 50 60V78L38 90H22L10 78V60ZM22 49H38',
  9: 'M10 70V78L22 90H38L50 78V22L38 10H22L10 22V42L22 54H50',
  '-': 'M8 50H44',
  '.': 'M8 90H26',
  ',': 'M20 80V94L10 106',
};
const WIDTHS = { '-': 52, '.': 34, ',': 34 };

/** A number as a picture. Its words are the business of whoever shows it. */
export function digits(text) {
  let x = 0;
  const marks = [...text].map((c) => {
    const at = x;
    x += (WIDTHS[c] ?? 60) + 8;
    return h('path', { d: PATHS[c], transform: `translate(${at} 0)` });
  });
  return h('svg', { class: 'digits', viewBox: `0 0 ${Math.max(60, x - 8)} 104`, 'aria-hidden': 'true' }, marks);
}
