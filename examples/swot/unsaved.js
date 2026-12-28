// Changes made on two devices at once, and changes Handroll did not take: shown with both sides, for the person to choose.
import { INKS, LOOSE } from './model.js';
import { named } from './text.js';
import { button, count, h, sheet, toast, wrong } from './ui.js';

const FIELDS = { front: 'question', back: 'answer', deck: 'deck', state: 'state', name: 'name', by: 'day it is needed by', ink: 'colour', new_a_day: 'number of new cards a day', a_day: 'pace', text: 'text', title: 'title', reply: 'reply' };
const STATES = { live: 'Asked', paused: 'Paused', draft: 'To look over', new: 'Waits for your agent', done: 'Done' };
const KINDS = { card: 'card', pack: 'deck brought in', deck: 'deck', note: 'note', pace: 'pace' };

/** The way in from any screen, or nothing when there is nothing to decide. */
export function unsavedStrip(app) {
  const n = app.store.unsaved().length;
  return n > 0 && h('div', { class: 'strip ink' }, h('p', {}, `${count(n, 'change needs', 'changes need')} your choice.`), button('Look', () => decide(app)));
}

export function decide(app) {
  const { store, model } = app;
  const words = (field, value) => {
    if (value === undefined || value === '') return 'Nothing';
    if (field === 'deck') return model.deckOf.get(value)?.name ?? model.deckOf.get(LOOSE)?.name ?? 'No deck';
    if (field === 'ink') return INKS[value] ?? 'No colour';
    if (field === 'state') return STATES[value] ?? String(value);
    if (field === 'gone') return value ? 'Deleted' : 'Kept';
    return typeof value === 'string' ? named(value) : String(value);
  };
  const about = (data = {}) => named(data.front ?? data.name ?? data.title ?? data.text ?? data.cards?.[0]?.front ?? '').slice(0, 200);
  const both = (data) => [about(data), data.back && named(data.back)].filter(Boolean).join(' / ');
  const version = (label, text) => h('p', { class: 'version', dir: 'auto' }, h('small', {}, label), text);
  /** What happened, both sides of it, and the words on the two buttons: this device's change, and what stands. */
  function told(item) {
    const thing = item.card ? 'card' : (KINDS[item.kind] ?? 'change');
    const now = store.standing(item);
    if (item.what === 'delete' || item.field === 'deleted') return [`You deleted this ${thing}, and it was changed on another device. It is still here.`, [version('It says now', both(now))], 'Delete it', 'Keep it'];
    if (item.what === 'clash')
      return [
        `The ${FIELDS[item.field] ?? item.field} of this ${thing} was changed here and on another device.`,
        [!['front', 'name', 'text'].includes(item.field) && about(now) && h('p', { dir: 'auto' }, h('strong', {}, about(now))), version('On the other device, and kept for now', words(item.field, now[item.field])), version('Yours', words(item.field, item.mine))],
        'Use mine',
        'Keep the other',
      ];
    const mine = item.lost ?? item.mine;
    const yours = [version('Yours', both(mine) || words('', mine.a_day))];
    if (item.what === 'gone') return [`You changed this ${thing}, and it was deleted on another device.`, yours, 'Add it again', 'Leave it deleted'];
    return [`This ${thing} could not be saved. ${item.why ?? ''}`, yours, 'Try again', 'Let it go'];
  }
  const list = h('div', { class: 'choose' });
  const draw = () => {
    const items = store.unsaved();
    if (!items.length) return box.close();
    list.replaceChildren(
      ...items.map((item) => {
        const [what, sides, yes, no] = told(item);
        const act = (mine) => async (e) => {
          const buttons = e.target.closest('footer').querySelectorAll('button');
          for (const b of buttons) b.disabled = true;
          try {
            await store.decide(item, mine);
            draw();
          } catch (error) {
            for (const b of buttons) b.disabled = false;
            toast(wrong(error));
          }
        };
        return h('article', {}, h('p', {}, what), sides, h('footer', {}, button(no, act(false)), button(yes, act(true), { class: 'go' })));
      }),
    );
  };
  const box = sheet('Your choice', list);
  draw();
}
