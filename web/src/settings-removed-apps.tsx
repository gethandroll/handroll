import { useState } from 'preact/hooks';
import { api, send } from './api';
import { Confirm, Problem, useAction, useLoad } from './ui';
import { day, fileSize } from './words';

const list = () => send(api['removed-apps'].$get()).then((r) => r.apps);

/** Settings: the apps the owner removed, which keep what was saved in them until each is deleted forever. */
export function RemovedApps() {
  const removed = useLoad(list);
  const act = useAction();
  const [forever, setForever] = useState<{ id: string; name: string } | null>(null);
  if (!removed.data?.length) return null;
  return (
    <section aria-labelledby="s-removed-apps">
      <h2 id="s-removed-apps">Removed apps</h2>
      <p class="muted">
        A removed app keeps what you saved in it until the day shown, then it is deleted forever. Until then it counts toward what your account may keep.
      </p>
      <Problem>{act.error}</Problem>
      <ul class="cards">
        {removed.data.map((a) => (
          <li key={a.id}>
            <div>
              <strong>{a.name}</strong>
              <div class="muted">
                {a.records === 1 ? '1 record' : `${a.records} records`}, {fileSize(a.file_bytes)} of files. Deleted forever on {day(a.delete_on)}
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
              await send(api['removed-apps'][':id'].$delete({ param: { id: forever.id } }));
              setForever(null);
              removed.reload();
            })
          }
          onNo={() => setForever(null)}
        >
          What you saved in it is deleted. This cannot be undone.
        </Confirm>
      )}
    </section>
  );
}
