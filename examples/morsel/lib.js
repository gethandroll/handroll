// Pure helpers: DOM building, quantities, scaling, units, timers, aisles, paste parsing.

export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

export function safeUrl(u, httpsOnly = false) {
  if (!u) return null;
  try {
    const p = new URL(u);
    if (p.protocol === 'https:') return p.href;
    if (!httpsOnly && p.protocol === 'http:') return p.href;
  } catch {}
  return null;
}

export function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// ---------- quantities ----------
const UNI = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5 };
const UNI_CHARS = Object.keys(UNI).join('');
const NUM = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*\\.\\d+|\\d+[${UNI_CHARS}]|\\d+|[${UNI_CHARS}])`;
const QTY_RE = new RegExp(`^(~?\\s*)(${NUM})(?:\\s*(?:–|-|to)\\s*(${NUM}))?`);

export function parseNum(s) {
  s = s.trim();
  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
  if ((m = s.match(new RegExp(`^(\\d+)([${UNI_CHARS}])$`)))) return +m[1] + UNI[m[2]];
  if (UNI[s] != null) return UNI[s];
  return parseFloat(s);
}

const FRACS = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];

export function formatNum(n) {
  if (!isFinite(n)) return '';
  if (n >= 10) return String(Math.round(n));
  let whole = Math.floor(n);
  const frac = n - whole;
  let best = FRACS[0];
  for (const f of FRACS) if (Math.abs(f[0] - frac) < Math.abs(best[0] - frac)) best = f;
  if (Math.abs(best[0] - frac) > 0.05) return String(Math.round(n * 10) / 10);
  if (best[0] === 1) { whole += 1; best = FRACS[0]; }
  if (!whole) return best[1] || '0';
  return `${whole}${best[1]}`;
}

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

/** Scale the leading quantity of an ingredient line and optionally show it in metric. */
export function transformLine(line, factor = 1, metric = false) {
  if (factor === 1 && !metric) return line;
  const m = QTY_RE.exec(line);
  if (!m) return line;
  const a = parseNum(m[2]) * factor;
  const b = m[3] ? parseNum(m[3]) * factor : null;
  let rest = line.slice(m[0].length);
  if (metric) {
    const u = UNIT_RE.exec(rest);
    const key = u && unitKey(u[1]);
    if (key) {
      const { f, u: unit } = UNITS[key];
      const lo = roundMetric(a * f, unit);
      const text = b != null ? `${lo.split(' ')[0]}–${roundMetric(b * f, unit)}` : lo;
      return m[1] + text + rest.slice(u[0].length);
    }
  }
  const top = b != null ? b : a;
  if (top > 1) rest = rest.replace(/^(\s*)cup\b/, '$1cups');
  else rest = rest.replace(/^(\s*)cups\b/, '$1cup');
  return m[1] + formatNum(a) + (b != null ? `–${formatNum(b)}` : '') + rest;
}

export function metricTemps(text) {
  return text.replace(/(\d{2,3})\s*°\s*F\b(\s*\(\s*\d{2,3}\s*°\s*C\s*\))?/g, (_, f) => {
    const c = ((f - 32) * 5) / 9;
    return `${c < 120 ? Math.round(c) : Math.round(c / 5) * 5}°C`;
  });
}

/** Leading number of a servings string ("4", "Serves 4-6"). */
export function servingsNum(s) {
  const m = String(s || '').match(/\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

// ---------- ingredient and step structure ----------
export function isHeader(line) {
  const t = line.trim();
  return t.length <= 48 && t.endsWith(':') && !QTY_RE.test(t);
}

export function splitStepTitle(step) {
  const m = step.match(/^([^:.]{2,40}):\s+(.+)$/s);
  return m ? { title: m[1].trim(), body: m[2] } : { title: null, body: step };
}

const TIME_RE = /(\d+(?:\.\d+)?)(?:\s*(?:–|-|to)\s*(\d+(?:\.\d+)?))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
/** Split text into plain strings and {label, seconds} timer pieces. */
export function timerPieces(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(TIME_RE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const unit = m[3].toLowerCase();
    const mult = unit.startsWith('h') ? 3600 : unit.startsWith('s') ? 1 : 60;
    out.push({ label: m[0], seconds: Math.round(parseFloat(m[1]) * mult) });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const STOP = new Set(('large medium small fresh freshly chopped minced diced sliced finely roughly grated cup cups tbsp tsp lbs pound pounds ounce ounces whole about plus more taste optional good extra virgin unsalted salted kosher fine ground boneless skinless pounded inch save juice zest from each into with and the for').split(' '));
/** Words that identify an ingredient, for finding it in a step. */
export function ingredientKeys(line) {
  const t = line.replace(QTY_RE, '').replace(UNIT_RE, '').replace(/\(.*?\)/g, '').split(',')[0].toLowerCase();
  return [...new Set(t.match(/[a-z]{4,}/g) || [])].filter((w) => !STOP.has(w));
}

// ---------- grocery aisles ----------
const AISLES = [
  ['Frozen', /\bfrozen\b/],
  ['Spices', /\b(salt|black pepper|peppercorns?|pepper flakes|red-pepper flakes|chili flakes|cumin|paprika|sumac|aleppo|seasoning|cinnamon|nutmeg|oregano|dried|bay lea(f|ves)|turmeric|coriander|cayenne|garlic powder|onion powder|vanilla|cocoa)\b/],
  ['Pantry', /\b(oil|vinegar|sauce|ketchup|paste|stock|broth|flour|sugar|panko|breadcrumbs|bulgur|rice|pasta|orzo|noodles|beans|lentils|chickpeas|canned|honey|syrup|worcestershire|wine|mustard|mayo|mayonnaise|oats|quinoa|barley|baking|yeast|nuts|pine nuts|almonds|walnuts|tahini|cornstarch)\b/],
  ['Dairy & eggs', /\b(milk|butter|cream|cheese|feta|parmesan|mozzarella|cheddar|yogurt|eggs?|buttermilk|ricotta)\b/],
  ['Meat & seafood', /\b(beef|chicken|pork|shrimp|salmon|turkey|sausage|bacon|lamb|fish|tuna|cod|steak|thighs?|breasts?)\b/],
  ['Produce', /\b(onions?|garlic|carrots?|lemons?|limes?|parsley|cilantro|basil|mint|dill|thyme|rosemary|mushrooms?|peppers?|tomato(es)?|potato(es)?|spinach|kale|lettuce|apples?|bananas?|ginger|scallions?|shallots?|celery|cucumbers?|avocados?|zucchini|broccoli|cauliflower|squash|berries|oranges?|herbs?|cabbage|leeks?|jalape(n|ñ)os?|greens|arugula|peas|corn)\b/],
  ['Bakery', /\b(bread|tortillas?|buns?|rolls?|pita|baguette)\b/],
];
export const AISLE_ORDER = ['Produce', 'Meat & seafood', 'Dairy & eggs', 'Bakery', 'Pantry', 'Spices', 'Frozen', 'Other'];
export function aisleOf(name) {
  const t = String(name).toLowerCase();
  if (/\bfish sauce\b/.test(t)) return 'Pantry';
  for (const [aisle, re] of AISLES) if (re.test(t)) return aisle;
  return 'Other';
}

// ---------- paste import ----------
export function parsePasted(text) {
  const raw = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim());
  const lines = raw.filter(Boolean);
  const out = { ingredients: [], steps: [] };
  if (!lines.length) return out;
  const clean = (l) => l.replace(/^([-*•▢◦]|\d+[.)])\s+/, '').trim();
  const isIng = (l) => /^(ingredients?)\b:?$/i.test(l);
  const isDir = (l) => /^(directions?|instructions?|method|steps|preparation)\b:?$/i.test(l);
  const isNotes = (l) => /^(notes?|tips?)\b:?$/i.test(l);
  let section = 'head';
  const notes = [];
  for (const l of lines) {
    if (isIng(l)) { section = 'ing'; continue; }
    if (isDir(l)) { section = 'dir'; continue; }
    if (isNotes(l)) { section = 'notes'; continue; }
    if (section === 'head') {
      if (!out.title) { out.title = l.replace(/^#+\s*/, ''); continue; }
      const sv = l.match(/\b(?:serves|servings|yield|makes)\b:?\s*(\d+(?:\s*[–-]\s*\d+)?)/i);
      if (sv) { out.servings = sv[1].replace(/\s/g, ''); continue; }
      const pt = l.match(/\bprep(?:\s*time)?\b:?\s*(.+)/i);
      if (pt) { out.prep_time = pt[1]; continue; }
      const ct = l.match(/\bcook(?:\s*time)?\b:?\s*(.+)/i);
      if (ct) { out.cook_time = ct[1]; continue; }
      if (QTY_RE.test(clean(l))) out.ingredients.push(clean(l));
      else notes.push(l);
    } else if (section === 'ing') out.ingredients.push(clean(l));
    else if (section === 'dir') out.steps.push(clean(l));
    else notes.push(l);
  }
  // No headings at all: quantity lines are ingredients, the rest are steps.
  if (!out.steps.length && notes.length && out.ingredients.length) { out.steps = notes.splice(0); }
  if (notes.length) out.notes = notes.join('\n');
  return out;
}

// ---------- looks ----------
const TILE_COLORS = ['#b4492a', '#7d5240', '#566f4a', '#946222', '#46626e', '#834456', '#5f5f34', '#6c4f7c'];
export function tileColor(title) {
  let h = 0;
  for (const c of String(title || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TILE_COLORS[h % TILE_COLORS.length];
}

export function fmtClock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// ---------- dates (local) ----------
export function isoDay(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDay(new Date(y, m - 1, d + n));
}
export function dayLabel(iso) {
  const today = isoDay();
  if (iso === today) return 'Today';
  if (iso === addDays(today, 1)) return 'Tomorrow';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
