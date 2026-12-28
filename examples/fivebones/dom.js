// The few things every screen uses to put words on the page.
export const $ = (id) => document.getElementById(id);

export function make(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const one = new Intl.PluralRules('en');
const count = new Intl.NumberFormat('en');
export const number = (n) => count.format(n);
export const plural = (n, single, many) => `${number(n)} ${one.select(n) === 'one' ? single : many}`;
export const listed = (names) => new Intl.ListFormat('en-GB').format(names);

/** Sets a line as large as its place is wide, up to `most` times the text of the page. */
export function fit(node, most) {
  node.style.fontSize = '';
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  node.style.whiteSpace = 'nowrap';
  node.style.fontSize = '100px';
  const range = document.createRange();
  range.selectNodeContents(node);
  const wide = range.getBoundingClientRect().width;
  if (wide) node.style.fontSize = `${Math.floor(Math.min(most * rem, (98 * node.clientWidth) / wide))}px`;
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const dayText = (date) => (date ? DAY.format(new Date(`${date}T00:00:00Z`)) : 'No date');

/** For a screen reader: what just happened. */
export const say = (text) => void ($('say').textContent = text);

let gone = 0;
/** A line at the foot of the screen, with one thing to do about it when `act` is given. */
export function toast(text, label, act) {
  clearTimeout(gone);
  const box = $('toast');
  const [words, button] = box.children;
  box.hidden = false;
  words.textContent = text;
  button.hidden = !act;
  button.textContent = label ?? '';
  button.onclick = () => {
    box.hidden = true;
    act();
  };
  // Long enough to be read and reached; one with nothing to do goes sooner.
  gone = setTimeout(() => (box.hidden = true), act ? 9000 : 5000);
}
