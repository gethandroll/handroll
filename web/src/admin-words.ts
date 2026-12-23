import type { InviteView, PersonView } from '../../src/contract';

/** Where an invite stands. One that was used or revoked stays so after its time runs out. */
export const inviteState = (i: Pick<InviteView, 'used' | 'used_by_username' | 'revoked' | 'expires'>, now = Date.now()) =>
  i.used ? `Used by ${i.used_by_username || 'someone'}` : i.revoked ? 'Revoked' : i.expires <= now ? 'Expired' : 'Open';

/** How a person came in, for the people list. The first account, made with the setup secret, has neither. */
export const HOW_JOINED = { invite: 'with an invite', open: 'without an invite' } as const;

/** The part of a person's line that says how they joined, or nothing for the first account. */
export const howJoined = (p: Pick<PersonView, 'joined_via' | 'invited_by_username'>) =>
  p.joined_via === 'open'
    ? HOW_JOINED.open
    : p.invited_by_username
      ? `invited by ${p.invited_by_username}`
      : p.joined_via === 'invite'
        ? HOW_JOINED.invite
        : '';

export const DOOR_LABEL = 'Let anyone join without an invite';
export const DOOR_OPEN = 'Open. A stranger can join from the sign-in screen after a Turnstile check.';
export const DOOR_CLOSED = 'Closed. Only an invite lets someone join.';
export const CAP_LABEL = 'Open sign-ups a day';
export const CAP_HINT = 'The most people who may join without an invite in one UTC day. When it is reached, the door stays shut until the next day.';

/** How many joined without an invite today, against the cap. */
export const joinedToday = (n: number) => `${n.toLocaleString('en-US')} joined without an invite today (UTC)`;
export const ofCap = (cap: number) => `of ${cap.toLocaleString('en-US')} a day`;

/** How many live apps name one version of a library. */
export const liveApps = (n: number) => `${n.toLocaleString('en-US')} live ${n === 1 ? 'app' : 'apps'}`;

/** What the counts of apps are of, or that one may be low: it may be until every stored page and script has been read. */
export const filesWaiting = (n: number) =>
  n
    ? `${n.toLocaleString('en-US')} ${n === 1 ? 'file' : 'files'} not read yet, so a count may be low.`
    : 'How many live apps name each version in their files.';

/** Whether a notification that their app needs a safety update went out to a device of the owner's. */
export const noticeReached = (reached: boolean) => `${reached ? 'A' : 'No'} notification went out.`;
