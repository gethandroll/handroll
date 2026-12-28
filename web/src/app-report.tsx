import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { AppDetail } from '../../src/contract';
import { api, send } from './api';
import { Tell, thisDevice } from './tell';
import { AppScreen, Confirm, Problem, appTab, useAction } from './ui';
import { count, dated } from './words';

// On an app's page: Review mode and what the owner sent from inside the app, then "Tell the people who run Handroll",
// feedback that names the app and goes to whoever runs this Handroll.

const DAY_MS = 86_400_000;

const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
const dayOf = (ms: number) => {
  const ago = Math.round((midnight(Date.now()) - midnight(ms)) / DAY_MS);
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : dated(ms);
};

/**
 * The switch for an app's Review mode, with what it does. It moves at once and moves back if the change could not be saved.
 * `app` read again moves it too, for a change on another device; not while a save is in flight, which `refresh` follows.
 */
export function ReviewMode({ app, refresh }: { app: AppDetail; refresh: () => void }) {
  const [on, setOn] = useState(app.review_mode);
  const act = useAction();
  const says = useId();
  useEffect(() => {
    if (!act.busy) setOn(app.review_mode);
  }, [app]);
  const toggle = async () => {
    setOn(!on);
    const saved = await act.run(() => send(api.apps[':id']['review-mode'].$put({ param: { id: app.id }, json: { on: !on } })));
    if (!saved) setOn(on);
    refresh();
  };
  return (
    <div>
      <label class="check">
        {/* A save in flight keeps the next tap out without `disabled`, which would drop the keyboard's place. */}
        <input
          id="review-mode"
          type="checkbox"
          checked={on}
          aria-describedby={says}
          aria-disabled={act.busy}
          onClick={(e) => (act.busy ? e.preventDefault() : void toggle())}
        />
        Review mode
      </label>
      <div id={says} aria-live="polite">
        {on ? (
          <p class="muted">
            It is on for all your devices.{' '}
            <a href={app.url} onClick={appTab}>
              Open {app.name}
            </a>{' '}
            and look for the tab on the right edge.
          </p>
        ) : (
          <>
            <p class="muted">Shows a small tab in {app.name}. Tap it to leave feedback for your agent, with a picture of the screen.</p>
            <p class="muted">Something just went wrong? Turn this on, do it again, then tap the tab.</p>
          </>
        )}
      </div>
      <Problem>{act.error}</Problem>
    </div>
  );
}

/** What the owner sent from inside the app, newest first. Nothing is shown while there is nothing, or when the list cannot be read. */
export function Sent({ app }: { app: AppDetail }) {
  const read = () => send(api.apps[':id'].reports.$get({ param: { id: app.id } })).then((r) => r.reports);
  const [sent, setSent] = useState<Awaited<ReturnType<typeof read>>>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const act = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let live = true;
    read().then(
      (r) => live && setSent(r),
      () => {},
    );
    return () => void (live = false);
  }, [app.id]);
  const remove = (id: string) =>
    act.run(async () => {
      // One already deleted, say in another tab, is gone from the list all the same.
      const failed = await send(api.requests[':id'].$delete({ param: { id } })).then(
        () => null,
        (e: unknown) => e,
      );
      const rest = await read();
      if (failed && rest.some((r) => r.id === id)) throw failed;
      setSent(rest);
      // The button that was pressed is gone: on to what is left, or else to the switch above.
      requestAnimationFrame(() => (rest.length ? heading.current : document.getElementById('review-mode'))?.focus());
    });
  if (!sent.length) return null;
  return (
    <section>
      <h2 ref={heading} tabIndex={-1}>
        What you sent from {app.name}
      </h2>
      <p>These came from inside {app.name}. The app’s own code can send one too, so delete any you do not recognise.</p>
      <ul class="cards">
        {sent.map((r) => {
          const held = [r.picture && 'picture', r.steps > 0 && count(r.steps, 'step'), r.errors > 0 && count(r.errors, 'error')].filter(Boolean);
          return (
            <li key={r.id}>
              <div>
                <p class="words">{r.text || 'No words'}</p>
                <p class="muted">{[dayOf(r.created), held.join(', ')].filter(Boolean).join(' · ')}</p>
              </div>
              <button type="button" class="plain" disabled={act.busy} onClick={() => setDeleting(r.id)}>
                Delete
              </button>
            </li>
          );
        })}
      </ul>
      <Problem>{act.error}</Problem>
      {deleting && (
        <Confirm title="Delete what you sent?" yes="Delete" onYes={() => void remove(deleting)} onNo={() => setDeleting(null)}>
          Your words and everything sent with them are deleted from Handroll, and your agent can no longer read them. Nothing in {app.name} changes.
        </Confirm>
      )}
    </section>
  );
}

export const Report = ({ slug }: { slug: string }) => (
  <AppScreen slug={slug} title="Tell the people who run Handroll" tab={(name) => `Tell the people who run Handroll about ${name}`}>
    {(app) => (
      <Tell label={`What would you like us to know about ${app.name}?`} button="Tell the people who run Handroll" device={thisDevice()} about={app.id} />
    )}
  </AppScreen>
);
