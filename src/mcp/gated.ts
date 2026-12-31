import type { CallToolResult } from '@modelcontextprotocol/server';
import { waitUntil } from 'cloudflare:workers';
import { CoreError, LIMITS, type AppDetail, type ApprovalView, type Gated } from '../contract';
import { approvals } from '../core/approvals';
import { apps, publishWaits } from '../core/apps';
import { push } from '../core/push';
import { isWithdrawn } from '../headline';
import { appView, approvalShort, installUrl } from './schemas';
import { agentNow, followsTasks, ok, throughChatGPT, type Agent, type Call } from './tool';

// A change that needs the owner's yes. Core leaves an approval and the owner decides on a passkey-protected page;
// this file is how the agent's client learns of it and of the outcome. Two ways, the better the request allows:
//
//  1. A task (the Tasks extension). The call is answered at once with a task; the client follows it with tasks/get
//     while the agent goes on working, and gets the tool's result when the owner has decided. Minutes or days.
//  2. The plain answer: pending, with the link for the agent to pass on and the id to ask about (get_approval). Nothing
//     wakes such an agent once its reply has ended, so for the first minutes get_approval waits for the owner, and the
//     agent is told to stay in its reply and call it again.
//
// In both the approval is the only state: it is in D1 before the call is answered, the owner's phone hears of it,
// and get_approval and list_approvals find it whatever became of the client's task.
//
// Neither way asks the client a question, so the link is never an elicitation and a task is never "input_required".
// A client says it can show a link on connections where nobody is there to see one (a scheduled run, a session
// watched from somewhere its dialogs do not reach): the call would then be held until it times out, with the
// approval's id lost to the agent, and a task that asks is cancelled outright. Waiting must never depend on a
// person being in front of the agent's client: the owner may be on their phone.

const SHUT = {
  owner: 'they keep their agents out of what is in this app',
  sharing: 'sharing this app shut their agents out of what is in it',
  unknown: 'their agents are kept out of what is in this app',
};

/**
 * What to do with pages that use a change of kinds which waits. Published before it is approved, they would be live and
 * their writes refused, so they are sent now only where they would wait too.
 */
const pagesNext = async (env: Env, actor: Agent, a: ApprovalView) =>
  a.type !== 'change_kinds' || a.status !== 'pending' || !a.app_id
    ? ''
    : (await publishWaits(env, actor.owner, a.app_id))
      ? ' publish_app would wait as well: if new pages use this change, call it now, and tell the user there are two taps, this one first.'
      : ' publish_app would not wait: if new pages use this change, call it only once this is approved.';

/** Whether the request is so new that its agent stays in its reply for the answer. */
const stays = (a: ApprovalView) => Date.now() < a.created + LIMITS.approval_stay_ms;

/**
 * The approval once the owner has decided, or as it is when this call has waited long enough, and the agent as it is by
 * then. An older request is answered at once.
 *
 * What the agent may do was read when the call arrived, and the owner can change it while the call waits: they may
 * disconnect the agent, and a yes to a new app puts that app on a limited agent's list. So the wait looks only at the
 * agent's own request, whatever its list says, and what is answered is read again as the agent is now.
 */
export async function awaited(env: Env, actor: Agent, id: string): Promise<{ actor: Agent; approval: ApprovalView }> {
  const until = Date.now() + LIMITS.approval_hold_ms;
  let approval = await approvals.get(env, actor, id);
  const holds = () => approval.status === 'pending' && stays(approval) && Date.now() < until;
  if (!holds()) return { actor, approval };
  while (holds()) {
    await scheduler.wait(2_000);
    approval = await approvals.get(env, { ...actor, reach: null }, id);
  }
  const now = await agentNow(env, actor);
  return { actor: now, approval: approval.status === 'pending' ? approval : await approvals.get(env, now, id) };
}

/** What the agent does while a request waits. Only a client that follows tasks hears of the answer after its reply has ended. */
const meanwhile = (a: ApprovalView, follows: boolean) =>
  follows
    ? `To learn the outcome, call get_approval with approval_id "${a.id}".`
    : stays(a)
      ? `Once they have the link, stay in this reply and call get_approval with approval_id "${a.id}": it waits a while for their answer. While it says pending, call it again; once they approve, carry on.`
      : `They have not answered yet, so end your reply: ask them to tell you here once they have approved, and then call get_approval with approval_id "${a.id}".`;

/**
 * An applied change as its agent reads it. After a publish of an app that is signed in on none of the owner's devices, it says
 * to hand on the install link: an agent told nothing gives the app's address, or no link.
 */
const applied = (app: AppDetail, published: boolean) => ({
  status: 'applied' as const,
  value: appView(app, !throughChatGPT()),
  ...(published &&
    installUrl(app) &&
    app.devices.installed === 0 && {
      message: `The app is live, and signed in on none of the user's devices. Give them this link to install it: ${installUrl(app)} . It opens on a phone or a computer, asks them to sign in to Handroll if they are not, and shows how to add the app there.`,
    }),
});

/**
 * One approval as the agent should read it. An approved one reads like a call that applied at once: the app as it is
 * now, as this agent sees it. `follows`: its client follows tasks.
 */
export async function settled(env: Env, actor: Agent, a: ApprovalView, follows: boolean) {
  if (a.status === 'approved') {
    const app = a.app_id
      ? await apps.get(env, actor, a.app_id).catch((error) => (error instanceof CoreError && error.code === 'not_found' ? null : Promise.reject(error)))
      : null;
    return app ? applied(app, a.type === 'publish') : { status: 'applied' as const, message: 'The change was applied. The app has since been removed.' };
  }
  const sites = a.script_sites?.map((s) => (s.secret === undefined ? s.host : `${s.host} with "${s.secret}"`)) ?? [];
  const whatever = ' It waits even if they turned off approval for publishing, because';
  const why = [
    sites.length && `${whatever} script.js is new and may contact ${sites.join(', ')}: tell them what the new code sends there.`,
    a.agents_off &&
      `${whatever} ${SHUT[a.agents_off]}, which new code can read: tell them what the new code does with it, and that they can let you in again on the app's page, under "Use it together".`,
  ]
    .filter(Boolean)
    .join('');
  const message =
    a.status === 'pending'
      ? `Nothing has changed yet: this waits for the user's approval at ${a.url} . Only they can approve, on that page, with their passkey. Give them the link.${why}${await pagesNext(env, actor, a)} ${meanwhile(a, follows)}`
      : isWithdrawn(a)
        ? 'You withdrew this request before the user decided, so nothing changed. Ask again only if the user still wants it.'
        : 'This request was not applied: the user denied it, or it could no longer be applied (see approval.result). Do not send it again unchanged; ask the user what they want.';
  return { status: a.status === 'pending' ? ('pending' as const) : ('denied' as const), approval: approvalShort(a), message };
}

// ---- the approval as a task ------------------------------------------------------------------------------------

const TASK_ID = /^apr-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export const taskIdOf = (approvalId: string) => `apr-${approvalId}`;
/** The approval a task id names, or null for an id this server never gave out. */
export const approvalIdOf = (taskId: string) => TASK_ID.exec(taskId)?.[1] ?? null;

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * The approval as the task that follows it: working while the owner has not decided, completed once they have, with
 * the result the tool would have given, and cancelled when the agent withdrew it. One that waits is kept until it is
 * decided, and then for `LIMITS.history_days`: the task's time to live, counted from its creation.
 */
export async function taskOf(env: Env, actor: Agent, a: ApprovalView) {
  const ttlMs = a.decided === null ? null : a.decided - a.created + LIMITS.history_days * 24 * 3_600_000;
  const task = { taskId: taskIdOf(a.id), createdAt: iso(a.created), lastUpdatedAt: iso(a.decided ?? a.created), ttlMs };
  if (isWithdrawn(a)) return { ...task, status: 'cancelled' as const, statusMessage: 'The request was withdrawn before the user decided.' };
  if (a.status !== 'pending')
    return {
      ...task,
      status: 'completed' as const,
      statusMessage: a.status === 'approved' ? 'The user approved it.' : 'The user did not approve it.',
      result: ok(await settled(env, actor, a, true)),
    };
  // People decide in seconds when they are there and in hours when they are not: ask often at first, then rarely.
  const age = Date.now() - a.created;
  return {
    ...task,
    status: 'working' as const,
    statusMessage: `Waiting for the user to approve at ${a.url}`,
    pollIntervalMs: age < 120_000 ? 3_000 : age < 600_000 ? 10_000 : 30_000,
  };
}

/**
 * The answer to a tools/call that became a task: the task, and with it the tool's own "pending" answer, as any
 * result of the tool carries one. A client that follows the task has no use for that answer; one that shows it to
 * its model has told it where the user approves; and the tool's result schema holds for every answer the tool gives.
 */
async function created(env: Env, actor: Agent, a: ApprovalView, said: { check?: string }) {
  // The SDK's types know the result types of the core protocol; "task" is the extension's.
  return { ...ok({ ...(await settled(env, actor, a, true)), ...said }), resultType: 'task', ...(await taskOf(env, actor, a)) } as unknown as CallToolResult;
}

// ---- the tool's side -----------------------------------------------------------------------------------------

/**
 * Makes one gated change and answers in the better way this request's client can take. `check` is what a publish says
 * of the version it was given, beside whatever became of the call; `published`: another version is live than before.
 */
export async function gated(
  { env, actor, ctx }: Call,
  change: () => Promise<Gated<AppDetail> & { check?: string; published?: boolean }>,
): Promise<CallToolResult> {
  const { check, published = false, ...result } = await change();
  const said = check === undefined ? {} : { check };
  if (result.status !== 'pending')
    return ok({ ...(result.status === 'applied' ? applied(result.value, published) : await settled(env, actor, result.approval, false)), ...said });
  const { approval } = result;
  waitUntil(push.notifyApproval(env, actor.owner, approval)); // the owner's phone hears of it; the call does not wait
  return followsTasks(ctx) ? created(env, actor, approval, said) : ok({ ...(await settled(env, actor, approval, false)), ...said });
}
