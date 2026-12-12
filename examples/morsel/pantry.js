import { parseNum, formatNum, isHeader, aisleOf } from './lib.js';

// Copied from lib.js: the leading quantity and kitchen units.
const UNI = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5 };
const UNI_CHARS = Object.keys(UNI).join('');
const NUM = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*\\.\\d+|\\d+[${UNI_CHARS}]|\\d+|[${UNI_CHARS}])`;
const QTY_RE = new RegExp(`^(~?\\s*)(${NUM})(?:\\s*(?:–|-|to)\\s*(${NUM}))?`);

const UNIT_RE = /^\s*(fl\.?\s*oz|cups?|tablespoons?|tbsps?|tbs|teaspoons?|tsps?|ounces?|oz|pounds?|lbs?|pints?|quarts?)\b\.?/i;
const UNITS = {
  cup: { f: 240, u: 'ml' }, tablespoon: { f: 15, u: 'ml' }, teaspoon: { f: 5, u: 'ml' },
  floz: { f: 30, u: 'ml' }, pint: { f: 473, u: 'ml' }, quart: { f: 946, u: 'ml' },
  ounce: { f: 28.35, u: 'g' }, pound: { f: 453.6, u: 'g' },
};
function unitKey(raw) {
  const s = raw.toLowerCase().replace(/[.\s]/g, '');
  if (s.startsWith('fl')) return 'floz';
  if (s.startsWith('cup')) return 'cup';
  if (s.startsWith('tablesp') || s.startsWith('tbs')) return 'tablespoon';
  if (s.startsWith('teasp') || s.startsWith('tsp')) return 'teaspoon';
  if (s.startsWith('ounce') || s === 'oz') return 'ounce';
  if (s.startsWith('pound') || s.startsWith('lb')) return 'pound';
  if (s.startsWith('pint')) return 'pint';
  if (s.startsWith('quart')) return 'quart';
  return null;
}
function roundMetric(v, u) {
  if (u === 'ml' && v >= 1000) return `${Math.round(v / 50) / 20} l`;
  if (u === 'g' && v >= 1000) return `${Math.round(v / 50) / 20} kg`;
  if (v < 10) return `${Math.round(v * 2) / 2} ${u}`;
  if (v < 100) return `${Math.round(v)} ${u}`;
  return `${Math.round(v / 5) * 5} ${u}`;
}

// ---------- pantry ----------
const COUNT_UNITS = /^\s*(cloves?|cans?|jars?|bunch(?:es)?|heads?|pinch(?:es)?|dash(?:es)?|sprigs?|stalks?|sticks?|slices?|packages?|pkgs?|bags?|handfuls?|g|grams?|kg|ml|l|liters?|litres?)\b\.?/i;
const UNIT_LABEL = { cup: 'cup', tablespoon: 'tbsp', teaspoon: 'tsp', floz: 'fl oz', ounce: 'oz', pound: 'lb', pint: 'pint', quart: 'quart' };
const DESCRIPTORS = new Set(('large medium small fresh freshly chopped minced diced sliced thinly thickly finely roughly coarsely grated shredded crushed packed '
  + 'heaping level about plus more to taste optional good quality extra virgin unsalted salted kosher fine flaky ground boneless skinless pounded '
  + 'peeled deveined trimmed halved quartered cubed softened melted cold warm hot room temperature divided ripe of a an the for serving').split(' '));

export function singular(w) {
  if (/(ss|us|is)$/.test(w)) return w;
  if (w.endsWith('oes')) return w.slice(0, -2);
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (/(ch|sh|x)es$/.test(w)) return w.slice(0, -2);
  if (/[^s]s$/.test(w)) return w.slice(0, -1);
  return w;
}
function countUnitKey(raw) {
  const s = raw.toLowerCase().replace(/\.$/, '');
  if (/^(g|grams?)$/.test(s)) return 'g';
  if (s === 'kg') return 'kg';
  if (/^(ml)$/.test(s)) return 'ml';
  if (/^(l|liters?|litres?)$/.test(s)) return 'l';
  if (/^pkgs?$/.test(s)) return 'package';
  return singular(s.replace(/es$/, (m) => (/(ch|sh)es$/.test(s) ? '' : m)));
}

const MEATS = /^(beef|pork|turkey|chicken|lamb|veal|bison|sausage)$/;
const SALT_PEPPER = /^\s*(?:kosher\s+|sea\s+|fine\s+)?salt\s+(?:and|&)\s+(?:freshly\s+)?(?:ground\s+)?(?:black\s+)?pepper\b/i;

function pantryAisle(name) {
  if (/\b(chil[ie] powder|spices?|seasoning|bouillon)\b/.test(name)) return 'Spices';
  if (/\b(tortillas?|bread|buns?|pita|baguette)\b/.test(name)) return 'Bakery';
  return aisleOf(name);
}

/** Split an ingredient line into quantity, unit and a name that matches the same ingredient in other recipes. */
export function parseIngredient(line) {
  let rest = String(line).trim();
  let qty = null;
  let hi = null;
  const m = QTY_RE.exec(rest);
  if (m) { qty = parseNum(m[2]); hi = m[3] ? parseNum(m[3]) : null; rest = rest.slice(m[0].length); }
  rest = rest.replace(/\(.*?\)/g, ' ');
  let unit = null;
  const u = UNIT_RE.exec(rest);
  if (u) { unit = unitKey(u[1]); rest = rest.slice(u[0].length); }
  else {
    const c = COUNT_UNITS.exec(rest);
    if (c) { unit = countUnitKey(c[1]); rest = rest.slice(c[0].length); }
  }
  let name = rest.split(/,|;|\s+-\s+|\s+—\s+/)[0]
    .replace(/^\s*of\s+/i, '').replace(/-/g, ' ').toLowerCase();
  // "ground" stays when it names the meat ("ground beef"), not when it describes a spice.
  let words = name.split(/[^a-z0-9'éñ]+/).filter(Boolean)
    .filter((w, i, all) => !DESCRIPTORS.has(w) || (w === 'ground' && MEATS.test(all[i + 1] || '')));
  // "4 garlic cloves" names the same thing as "4 cloves garlic".
  if (!unit && words.length > 1 && /^cloves?$/.test(words[words.length - 1])) { unit = 'clove'; words = words.slice(0, -1); }
  if (!words.length) words = rest.toLowerCase().split(/[^a-z]+/).filter(Boolean).slice(0, 3);
  const display = words.join(' ');
  const key = words.map(singular).join(' ');
  return { qty: Number.isFinite(qty) ? qty : null, hi: Number.isFinite(hi) ? hi : null, unit, name: display, key };
}

function amountText(qty, unit) {
  const n = formatNum(qty);
  if (!unit) return n;
  if (unit === 'g' || unit === 'kg' || unit === 'ml' || unit === 'l') return `${n} ${unit}`;
  const label = UNIT_LABEL[unit] || unit;
  const plural = qty > 1 && !/^(tbsp|tsp|oz|lb|fl oz)$/.test(label) ? (/(ch|sh)$/.test(label) ? `${label}es` : `${label}s`) : label;
  return `${n} ${plural}`;
}

/**
 * Combine the ingredients of several recipes into one pantry list.
 * uses: [{ recipe: {id, title}, lines: [ingredient lines] }]
 * Returns [{ key, name, aisle, amount, recipes: [titles] }], same ingredient merged across recipes.
 */
export function pantryItems(uses, metric = false) {
  const byKey = new Map();
  for (const { recipe, lines } of uses) {
    // "Salt and pepper, to taste" is two things to have on hand.
    const split = lines.flatMap((l) => (SALT_PEPPER.test(l) ? ['salt', 'black pepper'] : [l]));
    for (const line of split) {
      if (isHeader(line)) continue;
      const p = parseIngredient(line);
      if (!p.key) continue;
      let item = byKey.get(p.key);
      if (!item) { item = { key: p.key, name: p.name, aisle: pantryAisle(p.name), amounts: new Map(), loose: 0, recipes: [] }; byKey.set(p.key, item); }
      if (!item.recipes.includes(recipe.title)) item.recipes.push(recipe.title);
      if (p.qty == null) { item.loose++; continue; }
      let q = p.hi != null ? p.hi : p.qty;
      let unit = p.unit;
      if (metric && unit && UNITS[unit]) { q *= UNITS[unit].f; unit = UNITS[unit].u; }
      item.amounts.set(unit || '', (item.amounts.get(unit || '') || 0) + q);
    }
  }
  return [...byKey.values()].map((it) => {
    const parts = [...it.amounts.entries()].map(([unit, q]) =>
      (metric && (unit === 'g' || unit === 'ml') ? roundMetric(q, unit) : amountText(q, unit || null)));
    return { key: it.key, name: it.name, aisle: it.aisle, amount: parts.join(' + '), recipes: it.recipes };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
