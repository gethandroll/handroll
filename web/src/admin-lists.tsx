// What the rows of the admin's lists say and do, and making an invite. A person's row is in admin-people.tsx.
import { useState } from 'preact/hooks';
import type { AdminFeedback, InviteView, WaitlistEntry } from '../../src/contract';
import { Act, Line, List, useLink, type RowProps } from './admin-list';
import { api, send } from './api';
import { Problem, useAction } from './ui';
import { when } from './words';

/** Someone who waits for an invite. */
export function Entry({ item: { email, created }, gone }: RowProps<WaitlistEntry>) {
  const act = useAction();
  return (
    <Line title={email} detail={`Joined ${when(created)}`} error={act.error}>
      <Act
        label="Remove"
        of={email}
        ask="The address is deleted from the waitlist. Database backups can hold it for up to 30 days."
        act={act}
        run={() => send(api.admin.waitlist.$delete({ json: { email } })).then(gone)}
      />
    </Line>
  );
}

/** Feedback from a person or their agent. */
export function Note({ item: f }: RowProps<AdminFeedback>) {
  const [done, setDone] = useState(f.done);
  const act = useAction();
  const from = f.username || 'A removed account';
  return (
    <Line title={from} tag={done && 'Done'} detail={`${f.from}, ${when(f.created)}`} text={f.text} error={act.error}>
      {/* It stays on the list, so that one marked by mistake is open again with a second press. */}
      <Act
        label={done ? 'Open again' : 'Mark as done'}
        of={`the feedback of ${from}, ${when(f.created)}`}
        act={act}
        run={() => send(api.admin.feedback[':id'].done.$post({ param: { id: f.id }, json: { done: !done } })).then(() => setDone(!done))}
      />
    </Line>
  );
}

function Invite({ item: i }: RowProps<InviteView>) {
  const [state, setState] = useState(i.state);
  const act = useAction();
  const open = state === 'Open';
  const name = i.note || 'No note';
  return (
    <Line
      title={name}
      tag={state}
      detail={`${i.kind === 'recover' ? 'Recovery, made' : 'Made'} ${when(i.created)}${open ? `, open until ${when(i.expires)}` : ''}`}
      error={act.error}
    >
      {open && (
        <Act
          label="Revoke"
          of={`the invite for ${name}`}
          ask="The link stops working at once."
          act={act}
          run={() => send(api.admin.invites[':id'].$delete({ param: { id: i.id } })).then(() => setState('Revoked'))}
        />
      )}
    </Line>
  );
}

/** Making an invite, and those made, newest first. */
export function Invites() {
  const act = useAction();
  const { link, make, shown } = useLink();
  return (
    <List at="invites" shows={['open', 'used', 'ended']} Item={Invite} again={link}>
      <form
        class="card"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          void act.run(() => make({ kind: 'join', note: (new FormData(form).get('note') as string).trim() }, 'no invite was made').then(() => form.reset()));
        }}
      >
        <label for="invite-note">Who it is for</label>
        <input id="invite-note" name="note" type="text" required maxLength={80} autocomplete="off" />
        <button type="submit" class="action wide" disabled={act.busy}>
          Make an invite
        </button>
        {shown}
        <Problem>{act.error}</Problem>
      </form>
    </List>
  );
}
