// What somebody else's change did to one's own, in words a person would use for each field: never its name in the records.
import { sayCode } from './rules.js';

/** What a label can warn of. */
export const MARKS = { fragile: 'Fragile', heavy: 'Heavy', first: 'Open first', dry: 'Keep dry' };
export const quoted = (text) => `“${text.length > 60 ? `${text.slice(0, 60)}…` : text}”`;

const CALLED = { name: 'name', note: 'note', qty: 'number', value: 'worth', serial: 'serial number', code: 'code', currency: 'currency', photos: 'photos', sizes: 'photos', tags: 'tags', marks: 'marks on the label' };
const none = (v) => v === null || v === undefined || (Array.isArray(v) && !v.length);

/** The words for the fields that are more than a text; `place` and `money` say a box by its id and an amount. */
export function phrases({ place, money }) {
  const said = (field, v) => {
    if (field === 'qty') return String(v);
    if (field === 'value') return money(v);
    if (field === 'code') return sayCode(v);
    if (field === 'currency') return v;
    if (field === 'photos' || field === 'sizes') return 'other photos';
    if (field === 'marks') return v.map((m) => MARKS[m]).join(', ');
    return quoted(Array.isArray(v) ? v.join(', ') : String(v));
  };
  const isBox = (field) => field === 'box' || field === 'in';
  return {
    /** What somebody did: "moved “Rope” to “Attic”". */
    did(field, title, v) {
      if (isBox(field)) return none(v) ? `took ${title} out of its box` : `moved ${title} to ${place(v)}`;
      if (field === 'packed') return `${v ? 'packed' : 'unpacked'} ${title}`;
      if (field === 'stays') return `said that ${title} is a ${v ? 'place that stays' : 'box that moves'}`;
      if (field === 'currency') return none(v) ? 'cleared the currency' : `changed the currency to ${v}`;
      return none(v) ? `cleared the ${CALLED[field]} of ${title}` : `changed the ${CALLED[field]} of ${title} to ${said(field, v)}`;
    },
    /** What did not stand of one's own. */
    yours(field, v) {
      if (isBox(field)) return none(v) ? 'That you took it out was not saved.' : `Your move to ${place(v)} was not saved.`;
      if (field === 'packed') return `That you ${v ? 'packed' : 'unpacked'} it was not saved.`;
      if (field === 'stays') return `Yours, a ${v ? 'place that stays' : 'box that moves'}, was not saved.`;
      return none(v) ? 'That you cleared it was not saved.' : `Yours, ${said(field, v)}, was not saved.`;
    },
    /** What an undo would have brought back. */
    before(field, v) {
      if (isBox(field)) return none(v) ? 'out of the box' : `to ${place(v)}`;
      if (field === 'packed') return v ? 'to packed' : 'to unpacked';
      if (field === 'stays') return `to a ${v ? 'place that stays' : 'box that moves'}`;
      return none(v) ? 'to none' : `to ${said(field, v)}`;
    },
  };
}
