# Shared apps

Only the owner shares an app, from its page in Handroll, with up to 5 people, fewer on some plans. No tool does. Those who join use its records within its grants, nothing else. The first link turns its agent switch off, unless they turn it on. Then your calls on its records and script are refused as 403: tell the owner why you need it and that "Use it together" on its page allows it. Do not work around it.

## Who did it

`handroll.me()` also answers `me: {id, name}` and `people: [{id, name, left}]`. The owner has `id: null`; a closed account is absent. A record has `created_by` and `updated_by`, a person's id, absent for the owner's side (the owner, their agent or the script). Apps cannot set them. Never store a name in a record.

```js
let me, people;
const who = async () => ({ me, people } = await handroll.me()); // at each `change` too
const by = (r) => (r.made_here ? me.id : (r.created_by ?? null)); // made on this device, no maker named yet
const nameOf = (id) => people.find((p) => p.id === id)?.name ?? 'Someone who left';
// nameOf(by(record)), then add " (left)" where `left` is true
```

## What others change

`handroll.on('change', ({ why }) => …)` fires with `why: 'shared'` within about 15 seconds of another person's change. Read again, keeping what is typed.

**Turns.** To show moves in about a second, ask for the game's one record: `handroll.records.get(id)` a second after each answer or error, on one timer, only while this player waits for a move and `!document.hidden`, for at most five minutes. Start when the game opens, after each move and at each `change`; draw when it changed.

## A leaderboard

Daily Links (`get_example`) has one. With a kind `round`, `{date, score}`:

```js
const table = (rounds, day) => {
  const first = new Map(); // a person's first of the day counts
  const oldest = rounds.filter((r) => r.data.date === day).sort((a, b) => !!a.made_here - !!b.made_here || a.created - b.created);
  for (const r of oldest) if (!first.has(by(r))) first.set(by(r), r.data.score);
  const place = (score) => 1 + [...first.values()].filter((s) => s > score).length; // a tie shares it; for fewest points, s < score
  return [...first].map(([id, score]) => ({ name: nameOf(id), score, place: place(score) })).sort((a, b) => a.place - b.place);
};
```

- Say in the app what counts and whose date the day is. With one in `people`, show no table.
- Friends can send any score, and edit or delete yours.

## Two people, one record

Keep one record for each item, never a list in one record. Of two edits to one, the later is refused as `stale`: join them as in the core guide; where both changed a field, show theirs and let the person choose. A write that waited offline comes to `write-failed` with `error.current`, not which fields changed: show both.

People may undo only their own changes. On a device two people use, the queue keeps each person's writes apart. In `localStorage`, put `me.id` (`null` for the owner) in the key.
