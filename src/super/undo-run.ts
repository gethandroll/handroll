import { CoreError, type Actor, type RecordView } from '../contract';
import { records } from '../core/records';
import { cap, recordTitle, singular } from '../../web/src/words';

/** Why a run could not be undone, as Activity says it: which item got in the way, and that nothing was undone. */
function why(e: CoreError) {
  if (e.status === 404) return 'This run changed nothing that can be undone.';
  if (e.detail.record_id) {
    const current = e.detail.current as RecordView | null;
    const item = current ? `${cap(singular(current.kind))} “${recordTitle(current.data)}”` : 'An item';
    return `${item} was changed after this run, so the run cannot be undone. Nothing was undone.`;
  }
  return /already undone/.test(e.message)
    ? 'This run was already undone.'
    : 'Something changed while this run was being undone, so nothing was undone. Try again.';
}

/** Undoes every change of one run. Core's refusals name ids, for agents; the owner's are in plain words, with the same code and details. */
export async function undoRun(env: Env, me: Actor, appId: string, runId: string) {
  try {
    return await records.undoRun(env, me, appId, runId);
  } catch (e) {
    if (!(e instanceof CoreError) || (e.status !== 409 && e.status !== 404)) throw e;
    throw new CoreError(e.status, e.code, why(e), e.detail);
  }
}
