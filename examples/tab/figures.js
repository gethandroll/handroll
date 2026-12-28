// The numerals. Money is the picture of this app, and no phone has a heavy condensed face that all the others have too, so
// the figures are drawn here: one stroke, corners cut off as with scissors, 100 units high.
const HOLE = 'M19 15H27L30 18V82L27 85H19L16 82V18Z';
const GLYPHS = {
  0: [46, `M8 0H38L46 8V92L38 100H8L0 92V8Z${HOLE}`],
  1: [31, 'M15 0H31V100H15V25H0V13Z'],
  2: [46, 'M0 31V8L8 0H38L46 8V43L16 79V85H46V100H0V73L30 38V18L27 15H19L16 18V31Z'],
  3: [46, 'M0 8L8 0H38L46 8V42L39 49.5 46 57V92L38 100H8L0 92V70H16V82L19 85H27L30 82V61L26 57H12V42H26L30 38V18L27 15H19L16 18V30H0Z'],
  4: [50, 'M20 0H41V63H50V78H41V100H25V78H0V62ZM25 26L14 63H25Z'],
  5: [46, 'M0 0H44V15H16V37H38L46 45V92L38 100H8L0 92V70H16V82L19 85H27L30 82V55L27 52H0Z'],
  6: [46, 'M8 0H38L46 8V28H30V18L27 15H19L16 18V39H38L46 47V92L38 100H8L0 92V8ZM16 54V82L19 85H27L30 82V57L27 54Z'],
  7: [44, 'M0 0H44V17L25 100H8L27 15H0Z'],
  8: [46, 'M8 0H38L46 8V41L39 49 46 57V92L38 100H8L0 92V57L7 49 0 41V8ZM19 14L16 17V38L20 42H26L30 38V17L27 14ZM20 56L16 60V83L19 86H27L30 83V60L26 56Z'],
  9: [46, 'M38 100H8L0 92V72H16V82L19 85H27L30 82V61H8L0 53V8L8 0H38L46 8V92ZM30 46V18L27 15H19L16 18V43L19 46Z'],
  '.': [16, 'M0 84H16V100H0Z'],
  ',': [16, 'M0 84H16V99L8 114H1L4 100H0Z'],
  '+': [42, 'M14 34H28V48H42V62H28V76H14V62H0V48H14Z'],
  '−': [38, 'M0 47H38V64H0Z'],
  '£': [48, 'M10 8L18 0H40L48 8V28H32V15H26V42H40V56H26V85H48V100H0V85H10V56H1V42H10Z'],
  '€': [52, 'M12 8L20 0H44L52 8V28H36V15H28V34H42V46H28V54H42V66H28V85H36V72H52V92L44 100H20L12 92V66H0V54H12V46H0V34H12Z'],
  $: [46, 'M0 8L8 0H16V-9H30V0H38L46 8V28H30V18L27 15H19L16 18V38L19 42H38L46 50V92L38 100H30V109H16V100H8L0 92V72H16V82L19 85H27L30 82V60L27 57H8L0 49Z'],
  '¥': [50, 'M0 0H17L25 32 33 0H50L37 47H47V58H33V66H47V77H33V100H17V77H3V66H17V58H3V47H13Z'],
  A: [48, 'M16 0H32L48 100H31L29 82H19L17 100H0ZM24 34L21 67H27Z'],
  B: [46, 'M0 0H37L45 8V41L38 49 46 57V92L38 100H0ZM16 15V42H26L29 39V18L26 15ZM16 57V85H27L30 82V60L27 57Z'],
  C: [46, 'M8 0H38L46 8V31H30V18L27 15H19L16 18V82L19 85H27L30 82V69H46V92L38 100H8L0 92V8Z'],
  D: [46, 'M0 0H38L46 8V92L38 100H0ZM16 15V85H27L30 82V18L27 15Z'],
  E: [40, 'M0 0H40V15H16V42H36V57H16V85H40V100H0Z'],
  F: [40, 'M0 0H40V15H16V43H36V58H16V100H0Z'],
  G: [46, 'M8 0H38L46 8V31H30V18L27 15H19L16 18V82L19 85H27L30 82V62H24V48H46V92L38 100H8L0 92V8Z'],
  H: [46, 'M0 0H16V42H30V0H46V100H30V57H16V100H0Z'],
  I: [16, 'M0 0H16V100H0Z'],
  J: [40, 'M24 0H40V92L32 100H8L0 92V68H16V82L18 85H22L24 82Z'],
  K: [48, 'M0 0H16V38L30 0H47L31 45 48 100H31L20 62 16 72V100H0Z'],
  L: [38, 'M0 0H16V85H38V100H0Z'],
  M: [58, 'M0 0H20L29 44 38 0H58V100H43V40L34 80H24L15 40V100H0Z'],
  N: [48, 'M0 0H17L32 54V0H48V100H32L16 46V100H0Z'],
  O: [46, 'M8 0H38L46 8V92L38 100H8L0 92V8ZM19 15L16 18V82L19 85H27L30 82V18L27 15Z'],
  P: [46, 'M0 0H38L46 8V53L38 61H16V100H0ZM16 15V46H27L30 43V18L27 15Z'],
  Q: [46, 'M8 0H38L46 8V92L42 96 46 106 34 110 30 100H8L0 92V8ZM19 15L16 18V82L19 85H27L30 82V18L27 15Z'],
  R: [47, 'M0 0H38L46 8V48L38 56 47 100H30L23 60H16V100H0ZM16 15V46H27L30 43V18L27 15Z'],
  S: [46, 'M8 0H38L46 8V28H30V18L27 15H19L16 18V38L19 42H38L46 50V92L38 100H8L0 92V72H16V82L19 85H27L30 82V60L27 57H8L0 49V8Z'],
  T: [44, 'M0 0H44V15H30V100H14V15H0Z'],
  U: [46, 'M0 0H16V82L19 85H27L30 82V0H46V92L38 100H8L0 92Z'],
  V: [48, 'M0 0H17L24 66 31 0H48L33 100H15Z'],
  W: [66, 'M0 0H16L21 60 27 0H39L45 60 50 0H66L55 100H39L33 48 27 100H11Z'],
  X: [48, 'M0 0H17L24 30 31 0H48L33 49 48 100H31L24 68 17 100H0L15 49Z'],
  Y: [48, 'M0 0H17L24 34 31 0H48L32 60V100H16V60Z'],
  Z: [42, 'M0 0H42V17L17 85H42V100H0V83L25 15H0Z'],
};
const GAP = 6;
const SMALL = 0.56; // the currency beside the figures, and what comes after the point
const SVG = 'http://www.w3.org/2000/svg';

const make = (tag, attributes) => {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  return el;
};

/** A few words in the same letters, for what a screen says loudest. A picture too. */
export function lettering(text) {
  const svg = make('svg', { class: 'figures letters', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMinYMid meet' });
  let x = 0;
  for (const letter of text.toUpperCase()) {
    const glyph = GLYPHS[letter];
    if (glyph) svg.append(make('path', { d: glyph[1], 'fill-rule': 'evenodd', transform: `translate(${x} 0)` }));
    x += glyph ? glyph[0] + GAP + 2 : 24;
  }
  svg.setAttribute('viewBox', `0 0 ${x - GAP - 2} 100`);
  return svg;
}

/**
 * An amount drawn, from `{sign, before, whole, part, after}` as `moneyParts` gives it. A currency whose sign is not drawn here
 * has its three letters: "kr" would not say which krona anyway. It is a picture: the words for it are the caller's.
 */
export function figures({ sign = '', before = '', whole, part = '', after = '' }, currency) {
  const svg = make('svg', { class: 'figures', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMinYMid meet' });
  let x = 0;
  const draw = (text, size, y) => {
    for (const letter of text) {
      const glyph = GLYPHS[letter];
      if (!glyph) {
        x += 12 * size; // the thin space some languages put between thousands
        continue;
      }
      svg.append(make('path', { d: glyph[1], 'fill-rule': 'evenodd', transform: `translate(${x} ${y})${size === 1 ? '' : ` scale(${size})`}` }));
      x += (glyph[0] + GAP) * size;
    }
  };
  const beside = (text) => {
    if (text.trim()) draw([...text.trim()].every((letter) => GLYPHS[letter]) ? text.trim() : currency, SMALL, 0);
  };
  draw(sign, 0.8, 16);
  beside(before);
  if (before.trim()) x += 4;
  draw(whole, 1, 0);
  draw(part, SMALL, 100 * (1 - SMALL));
  if (after.trim()) x += 4;
  beside(after);
  const width = Math.max(x - GAP * SMALL, 1);
  svg.setAttribute('viewBox', `0 -6 ${width.toFixed(1)} 122`);
  return svg;
}
