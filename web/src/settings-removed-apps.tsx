import { useState } from 'preact/hooks';
import { api, send } from './api';
import { touch } from './signin';
import { Confirm, Failed, Problem, useAction, useLoad } from './ui';
import { count, day, fileSize } from './words';

const list = () => send(api['removed-apps'].$get()).then((r) => r.apps);

/** Settings: the apps the owner removed, which keep what was saved in them until each is deleted forever. */
export function RemovedApps() {
  const removed = useLoad(list);
  const act = useAction();
  const [forever, setForever] = useState<{ id: string; name: string } | null>(null);
  if (!removed.error && !removed.data?.length) return null;
  return (
    <section aria-labelledby="s-removed-apps">
      <h2 id="s-removed-apps">Removed apps</h2>
      <p class="muted">
        A removed app keeps what you saved in it until the day shown, then it is deleted forever. Until then it counts toward what your account may keep.
      </p>
      <Problem>{act.error}</Problem>
      {removed.error && <Failed error={removed.error} />}
      <ul class="cards">
        {removed.data?.map((a) => (
          <li key={a.id}>
            <div>
              <strong>{a.name}</strong>
              <div class="muted">
                {count(a.records, 'record')}, {fileSize(a.file_bytes)} of files. Deleted forever on {day(a.delete_on)}
              </div>
            </div>
            <button class="danger" disabled={act.busy} onClick={() => setForever(a)}>
              Delete forever
            </button>
          </li>
        ))}
      </ul>
      {forever && (
        <Confirm
          title={`Delete ${forever.name} forever?`}
          yes="Delete forever"
          onYes={() =>
            void act.run(async () => {
              await send(api['removed-apps'][':id'].$delete({ param: { id: forever.id }, json: await touch('nothing was deleted') }));
              removed.reload();
            })
          }
          onNo={() => setForever(null)}
        >
          What you saved in it is deleted. This cannot be undone. Handroll asks for your passkey first.
        </Confirm>
      )}
    </section>
  );
}
