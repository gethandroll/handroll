import { CoreError, type ForeverCore, type Owner } from '../contract';
import { apps, loadApp } from './apps';
import { freshTouch, saveChallenge, takeChallenge } from './auth';
import { exportWait } from './ratelimit';
import { records } from './records';
import { mustBeRemoved, removedApps } from './removed-apps';

// The owner's way to what no button takes back, and to a copy of everything: each takes a fresh touch of their passkey,
// so a stolen session, or a signed-in device left open, does none of it alone. The refusals that need no passkey come
// first, so nobody is asked for one in vain. What does the work checks them again after the touch.

/** The `purpose` of the challenge row that stands for one download: whose it is. */
const ticketFor = (owner: Owner) => `export:${owner}`;

export const forever: ForeverCore = {
  async eraseRecord(env, session, appId, id, assertion) {
    if (!(await records.get(env, session, appId, id)).deleted) throw new CoreError(409, 'conflict', `record ${id} is not in the trash`);
    await freshTouch(env, session.owner, assertion);
    await records.purge(env, session, appId, id);
  },

  async removeApp(env, session, appId, assertion) {
    await loadApp(env, session, appId);
    await freshTouch(env, session.owner, assertion);
    await apps.remove(env, session, appId);
  },

  async eraseRemovedApp(env, session, appId, assertion) {
    await mustBeRemoved(env, session.owner, appId);
    await freshTouch(env, session.owner, assertion);
    await removedApps.erase(env, session, appId);
  },

  async exportTicket(env, session, assertion) {
    await freshTouch(env, session.owner, assertion);
    // The wait starts as it is checked, so only a touch that passed starts one.
    const wait = await exportWait(env, session.owner);
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60_000);
      const message = `You exported your data a moment ago. You can export it again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
      throw new CoreError(429, 'rate_limited', message, { retry_after: Math.ceil(wait / 1000) });
    }
    return saveChallenge(env, '', ticketFor(session.owner));
  },

  async takeExportTicket(env, session, ticket) {
    const row = await takeChallenge(env, ticket).catch((error: unknown) => {
      if (error instanceof CoreError) return null;
      throw error;
    });
    return row?.purpose === ticketFor(session.owner);
  },
};
