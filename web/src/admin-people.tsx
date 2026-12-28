import { useState } from 'preact/hooks';
import type { PersonView } from '../../src/contract';
import { Act, useLink, type RowProps } from './admin-list';
import { api, send } from './api';
import { Problem, useAction } from './ui';
import { when } from './words';

/** One person: who and since when, and once opened, what they keep and what the admin can do. */
export function Person({ item }: RowProps<PersonView>) {
  const [p, setPerson] = useState(item);
  const { make, shown } = useLink();
  const act = useAction();
  const { id, username, removed, suspended } = p;
  const name = username || (removed ? 'Name released' : 'No username yet');
  /** Gives a plan with no payment, until this day some months on; `free` ends one. */
  const grant = async (plan: 'free' | 'hobby' | 'pro', months: number, note: string) => {
    const until = new Date().setMonth(new Date().getMonth() + months);
    setPerson({ ...p, ...(await send(api.admin.users[':id'].plan.$post({ param: { id }, json: { plan, until, note } }))) });
  };
  const can = !removed && p.plan?.can;
  return (
    <li>
      <details>
        <summary>
          {name}
          {(removed || suspended) && <span class="tag">{removed ? 'Removed' : 'Suspended'}</span>}
          <div class="muted">
            {removed ? 'Removed' : 'Joined'} {when(removed ?? p.created)}
            {p.how && ` · ${p.how}`}
          </div>
        </summary>
        <p>{p.about}</p>
        {!removed && p.plan && <p>{p.plan.says}</p>}
        <div class="row">
          {can === 'give' && (
            <>
              <Act label="Give Hobby for three months" of={`to ${name}`} field="What it is for" act={act} run={(note) => grant('hobby', 3, note)} />
              <Act label="Give Pro for a year" of={`to ${name}`} act={act} run={() => grant('pro', 12, 'admin')} />
            </>
          )}
          {can === 'end' && <Act label="End the grant" of={`of ${name}`} act={act} run={() => grant('free', 0, '')} />}
          {p.can_release && (
            <Act
              label="Release name"
              of={name}
              act={act}
              run={() =>
                send(api.admin.users[':id']['release-username'].$post({ param: { id } })).then(() => setPerson({ ...p, username: '', can_release: false }))
              }
            />
          )}
          {!removed && username && (
            <Act
              label="Recovery link"
              of={`for ${name}`}
              act={act}
              run={() => make({ kind: 'recover', note: `Recovery for ${name}`, owner: id }, 'no recovery link was made')}
            />
          )}
          {!removed && !p.admin && (
            <Act
              label={suspended ? 'Unsuspend' : 'Suspend'}
              of={name}
              ask={!suspended && 'They are signed out, and their apps and agents stop until you unsuspend them.'}
              act={act}
              run={async () => {
                await send(api.admin.users[':id'].suspend.$post({ param: { id }, json: { on: !suspended } }));
                setPerson({ ...p, suspended: !suspended });
              }}
            />
          )}
        </div>
        {shown}
        <Problem>{act.error}</Problem>
      </details>
    </li>
  );
}
