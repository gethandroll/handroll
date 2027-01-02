import { CoreError, type Actor, type RecordView } from '../contract';
import { records } from '../core/records';
import { cap, recordTitle, singular } from '../../web/src/words';

/** What got in the way of an undo. Core leaves the item out when it is gone. */
function what({ detail }: CoreError, did = 'changed') {
  const current = detail.current as RecordView | null | undefined;
  return `${current ? `${cap(singular(current.kind))} “${recordTitle(current.data)}” was ${did}` : 'An item was deleted for good'} afterwards`;
}

const NOTHING = 'There is nothing here that can be undone.';

/** Why one change could not be undone. */
function whyOne(e: CoreError) {
  if (e.status === 404) return NOTHING;
  if (e.code === 'quota') return e.message;
  if ('current' in e.detail || /was purged/.test(e.message)) {
    return `${what(e, (e.detail.current as RecordView | null)?.deleted ? 'deleted' : 'changed')}, so this change cannot be undone.`;
  }
  return /already undone/.test(e.message)
    ? 'This change was already undone.'
    : 'The item changed while this was being undone, so nothing was undone. Try again.';
}

/** Why the changes of a run or of an agent's call could not be undone, as Activity says it: which item got in the way, and that nothing was undone. */
function why(e: CoreError) {
  if (e.status === 404) return NOTHING;
  if (e.code === 'quota') return e.message;
  if (e.detail.record_id) {
    return `${what(e)}, so these changes cannot be undone together. Nothing was undone.`;
  }
  return /already undone/.test(e.message)
    ? 'These changes were already undone.'
    : 'Something changed while these changes were being undone, so nothing was undone. Try again.';
}

// Core's refusals name ids, for agents; the owner's are in plain words, with the same code and details.

/** Undoes one change. */
export async function undo(env: Env, me: Actor, appId: string, eventId: number) {
  try {
    return await records.undo(env, me, appId, eventId);
  } catch (e) {
    if (!(e instanceof CoreError) || (e.status !== 409 && e.status !== 404)) throw e;
    throw new CoreError(e.status, e.code, whyOne(e), e.detail);
  }
}

/** Undoes every change of one run or call. */
export async function undoRun(env: Env, me: Actor, appId: string, runId: string) {
  try {
    return await records.undoRun(env, me, appId, runId);
  } catch (e) {
    if (!(e instanceof CoreError) || (e.status !== 409 && e.status !== 404)) throw e;
    throw new CoreError(e.status, e.code, why(e), e.detail);
  }
}
