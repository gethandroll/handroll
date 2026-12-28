import { Act, Line, Top } from './admin-list';
import { api, send } from './api';
import { touch } from './signin';
import { Failed, Loading, Problem, useAction, useLoad } from './ui';

/** The door, open or closed, and how many spots there are for those who come without an invite. */
export function SignUp() {
  const { data, error, reload } = useLoad(() => send(api.admin.signup.$get()));
  const door = useAction();
  const save = useAction(); // its own, so that what is wrong with the number is said by its field
  return (
    <>
      <Top title="Sign-up" />
      {error ? <Failed error={error} /> : !data && <Loading />}
      {data && (
        <>
          <ul class="cards door">
            <Line title={data.open ? 'Open' : 'Closed'} detail={data.says} error={door.error}>
              {/* Opening takes the passkey again, as saving a key does. */}
              <Act
                label={data.open ? 'Close sign-up' : 'Open sign-up'}
                act={door}
                run={async () => {
                  await send(api.admin.signup.$put({ json: data.open ? { open: false } : { open: true, ...(await touch('sign-up stayed closed')) } }));
                  reload();
                }}
              />
            </Line>
          </ul>
          <form
            class="card"
            onSubmit={(e) => {
              e.preventDefault();
              const spots = Number(new FormData(e.currentTarget).get('spots'));
              void save.run(() => send(api.admin.signup.$put({ json: { spots } })).then(reload));
            }}
          >
            <label for="spots">Spots for people without an invite, in all</label>
            <input id="spots" name="spots" type="text" inputmode="numeric" autocomplete="off" defaultValue={String(data.spots)} aria-invalid={!!save.error} />
            <Problem>{save.error}</Problem>
            <button type="submit" class="action wide" disabled={save.busy}>
              Save the number
            </button>
          </form>
        </>
      )}
    </>
  );
}
