// Choosing exercises: the list the app comes with and the person's own, by name, by part of the body, or made on the spot.
import * as L from './log.js';
import { button, closeSheet, drawSheet, h, icon, openSheet, say } from './page.js';
import { search } from './rules.js';

export const GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core', 'cardio', 'other'];
const title = (word) => word.charAt(0).toUpperCase() + word.slice(1);
export const TRACKS = { weight: 'Weight and reps', body: 'Bodyweight reps, with weight added or none', assisted: 'Assisted: help and reps', time: 'Time, with a weight or none', distance: 'Distance and time' };

/** Opens the list. `done` gets the ids chosen: one at a tap, or several with `many`. */
export function pickExercise({ title: heading, word, many = false, like, done }) {
  let text = '';
  const wanted = L.exercise(like);
  let group = wanted?.group ?? '';
  let room = 40;
  const chosen = [];
  const finish = (ids) => (closeSheet(), done(ids));
  const choose = (id) => {
    if (!many) return finish([id]);
    if (chosen.includes(id)) chosen.splice(chosen.indexOf(id), 1);
    else chosen.push(id);
    drawSheet();
  };
  /** What fits the words typed. */
  const list = () => {
    const times = new Map([...L.times()].map(([id, all]) => [id, all.length]));
    const all = [...L.exercises().values()].filter((e) => !e.hidden && (!group || (group === 'yours' ? times.has(e.id) || e.own : e.group === group)));
    const found = search(all, text, times);
    // Instead of an exercise, those for the same muscle are first, the well-known ones before the rest.
    const near = (e) => (e.id === like ? -1 : e.muscle === wanted.muscle ? 1 + Number(e.also.length > 0) : 0);
    return wanted && !text ? found.sort((a, b) => near(b) - near(a)).filter((e) => e.id !== like) : found;
  };
  const show = () => {
    const found = list();
    const row = (e) => {
      const last = L.lastTime(e.id, Infinity);
      const n = chosen.indexOf(e.id);
      return h(
        'li',
        { 'data-key': e.id },
        h(
          'button',
          { type: 'button', class: 'pick', ...(many && { 'aria-pressed': String(n >= 0) }), onclick: () => choose(e.id) },
          h('span', {}, h('b', {}, e.name), h('small', {}, last ? `${L.told(last.sets.filter((s) => s.type !== 'warmup')[0] ?? last.sets[0], last.entry.tracks, L.unitFor(e.id))}, ${L.ago(last.workout.data.start)}` : [e.muscle ?? e.group, e.equipment].filter(Boolean).join(' · '))),
          many && h('i', { class: 'n' }, n >= 0 ? String(n + 1) : icon('plus')),
        ),
      );
    };
    return [
      heading,
      h(
        'div',
        { class: 'finder', 'data-key': 'finder' },
        h('label', { for: 'find', class: 'vh' }, 'Find an exercise'),
        h('input', { id: 'find', type: 'search', placeholder: 'Find: incline dumbbell', autocomplete: 'off', enterkeyhint: 'search', value: text, oninput: (e) => ((text = e.target.value), (room = 40), drawSheet()) }),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Part of the body' }, ['', 'yours', ...GROUPS.slice(0, 7)].map((g) => button(g ? title(g) : 'All', () => ((group = g), (room = 40), drawSheet()), '', { 'aria-pressed': String(group === g) }))),
      ),
      h('ul', { class: 'picks', 'data-key': 'picks' }, found.slice(0, room).map(row)),
      !found.length && h('p', { class: 'hint' }, group === 'yours' && !text ? 'Exercises you have done, and your own, are here.' : `Nothing matches “${text}”${group ? ` in ${group}` : ''}.`),
      found.length > room && button(`Show more of ${L.number(found.length)}`, () => ((room += 100), drawSheet())),
      button([icon('plus'), text.trim() ? `Make “${text.trim()}” an exercise of your own` : 'Make an exercise of your own'], () => ownExercise(text.trim(), group, (id) => (many ? done([...chosen, id]) : done([id]))), 'wide outline'),
      many && h('div', { class: 'stick', 'data-key': 'stick' }, button(chosen.length ? `${word} ${L.plural(chosen.length, 'exercise')}` : 'Tap the ones you want', () => finish([...chosen]), 'go big', { disabled: !chosen.length })),
    ];
  };
  openSheet(show);
}

/** A new exercise of the person's own, or, with `id`, a change to one. */
export function ownExercise(name = '', group = '', done = () => {}, id = null) {
  const was = id && L.store.get(id);
  openSheet(() => [
    id ? 'Change the exercise' : 'An exercise of your own',
    h(
      'form',
      {
        onsubmit: (e) => {
          e.preventDefault();
          const f = e.target.elements;
          const data = { ...was, name: f.title.value.trim(), group: f.group.value, tracks: f.tracks.value };
          if (!data.name) {
            f.title.setAttribute('aria-invalid', 'true');
            document.getElementById('title-error').textContent = 'Give it a name, like “Landmine press”.';
            return f.title.focus();
          }
          if (id) L.store.edit(id, () => data);
          const made = id ?? L.store.create('exercise', data);
          closeSheet();
          done(made);
          if (!id) say(`${data.name} is in your list.`);
        },
      },
      h('label', { for: 'title' }, 'Name'),
      h('input', { id: 'title', name: 'title', maxlength: 120, autocomplete: 'off', value: was?.name ?? name, 'aria-describedby': 'title-error' }),
      h('p', { id: 'title-error', class: 'error', role: 'alert' }),
      h('label', { for: 'group' }, 'Part of the body'),
      h('select', { id: 'group', name: 'group' }, GROUPS.map((g) => h('option', { value: g, selected: g === (was?.group ?? (GROUPS.includes(group) ? group : 'other')) }, title(g)))),
      // What its sets hold cannot change once there are some.
      h('label', { for: 'tracks' }, 'What a set holds'),
      h('select', { id: 'tracks', name: 'tracks' }, Object.entries(TRACKS).filter(([t]) => !was || !L.times().has(id) || t === was.tracks).map(([t, words]) => h('option', { value: t, selected: t === (was?.tracks ?? 'weight') }, words))),
      h('button', { type: 'submit' }, id ? 'Save exercise' : 'Add exercise'),
    ),
  ]);
}
