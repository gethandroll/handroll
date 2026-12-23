# Shared apps

Only the owner shares an app, from its page in Handroll, with at most 5 people, fewer on some plans: no tool does it, so ask them. The people who join use the owner's records within the app's grants, and reach nothing else. If the owner switched the app's agent switch off, your calls on its records and script are refused as 403, naming the switch: tell the owner what you need and do not work around it.

## Who did it

`handroll.me()` also answers `me: {id, name}` and `people: [{id, name, left}]`. The owner has `id: null`; someone who left has `left: true`; a person who closed their account is absent. A record has `created_by` and `updated_by`, a person's id, absent when the owner's side did it (the owner, their agent or the script). An app cannot set them. Look names up, never store one in a record.

```js
const { people } = await handroll.me();
const nameOf = (id) => people.find((p) => p.id === (id ?? null))?.name ?? 'Someone who left';
// nameOf(record.created_by), then add " (left)" where `left` is true
```

## What others change

`handroll.on('change', ({ why }) => …)` fires with `why: 'shared'` when another person may have changed something, within about 15 seconds. Read again, and keep what is being typed. This is the `change` event, not the `'shared'` event of the share sheet.

## Two people, one record

Keep one record for each item, never a list in one record: two people then rarely edit the same one. When they do, the later write is refused as `stale` with `error.current`: show that record and say it changed.

A person may undo only their own changes. Purging is the owner's. On a device two people use, changes are named for whoever signed in there last.
