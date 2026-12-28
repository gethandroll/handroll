// A form in a sheet. What is typed is written down on this phone at each key, so a refresh, a change made by somebody else or
// an app that was closed gives it back; and it is saved against what the record said when the form was opened, so what
// somebody else changed meanwhile stays.
import { button, finish, h, say, sheet, warn } from './page.js';
import { app, local } from './state.js';
import { same } from './merge.js';

const opened = {};
/** Tells the app how to open the form called `name` again: `open(id)`. */
export const formNamed = (name, open) => (opened[name] = open);
/** Opens again the form that was being filled in when the app was closed. */
export function resume() {
  const draft = local.get('draft');
  if (draft && opened[draft.name]) opened[draft.name](draft.id, draft.more);
}

/**
 * `start` is what the fields begin with, `build(v, set)` gives the fields: `set(patch)` writes a value down and `set(patch, true)`
 * draws the fields again too. `save(v, was, form, set)` returns false when something is missing. `about` is the record it changes.
 */
export function form(name, id, title, { start, build, save, label = 'Save', more, about = id, extra = [] }) {
  const draft = local.get('draft');
  const mine = draft?.name === name && draft.id === id;
  const was = mine ? draft.was : structuredClone(start);
  const v = mine ? draft.v : structuredClone(start);
  const el = h('form', { id: 'form', novalidate: true });
  const set = (patch, again) => {
    Object.assign(v, patch);
    local.set('draft', { name, id, was, v, more });
    if (again) draw();
  };
  const left = () => {
    const dropped = structuredClone(v);
    local.set('draft', null);
    if (same(dropped, was)) return;
    say('Not saved.', {
      buttons: [
        button('Go on with it', () => {
          local.set('draft', { name, id, was, v: dropped, more });
          opened[name](id, more);
        }),
      ],
    });
  };
  const draw = () => {
    const focus = el.contains(document.activeElement) ? document.activeElement : null;
    const [key, at] = [focus?.id || focus?.dataset.key, focus?.value];
    el.replaceChildren(...build(v, set).flat(9).filter(Boolean));
    if (key) {
      const again = el.querySelector(`#${CSS.escape(key)}, [data-key="${CSS.escape(key)}"]`) ?? [...el.querySelectorAll('input')].find((i) => i.name && i.value === at);
      again?.focus({ preventScroll: true });
    }
  };
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    if (about && !app.store.find(about)) return warn('Somebody deleted this meanwhile, so there is nothing to change.');
    if (save(v, was, el, set) !== false) finish();
  });
  draw();
  sheet(name, title, [el, extra], { foot: [h('button', { type: 'submit', form: 'form', class: 'primary' }, label)], closed: left, done: () => local.set('draft', null) });
}
