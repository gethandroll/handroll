import { useEffect, useRef, useState } from 'preact/hooks';
import { LIMITS } from '../../src/contract';
import { api, send } from './api';
import { Back, Failed, Heading, Loading, Problem, useAction, useLoad } from './ui';

const MAX = LIMITS.preferences_chars;
const count = (n: number) => n.toLocaleString('en-US');

/** Settings: the owner's one note on how they like their apps, which their agents read with the list of their apps. */
export function Preferences() {
  const { data, error } = useLoad(() => send(api.settings.preferences.$get()));
  const act = useAction();
  const [text, setText] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (data) setText(data.preferences);
  }, [data]);
  // Counted as it will be stored: without the space around it.
  const length = (text ?? '').trim().length;
  const over = length - MAX;
  const save = (e: Event) => {
    e.preventDefault();
    setSaved('');
    const sent = box.current!.value;
    void act.run(async () => {
      const stored = (await send(api.settings.preferences.$put({ json: { preferences: sent } }))).preferences;
      // Words typed while the save was on its way are not saved yet: they stay, and nothing says they were.
      if (box.current?.value !== sent) return;
      setText(stored);
      setSaved(stored ? 'Saved. Your agents read it the next time they look at your apps.' : 'Saved. You have no note now.');
    });
  };
  return (
    <>
      <Back to="/settings" name="Settings" />
      <Heading title="How I like my apps" />
      <p>
        Say how you like your apps to look and work, in your own words. Every agent you connect reads this note when it builds or changes an app for you. It is
        not shown to your apps.
      </p>
      <p class="muted">
        What you ask an agent for in a conversation comes first. The note does not change what needs your approval. Leave it empty to have none.
      </p>
      {error ? (
        <Failed error={error} />
      ) : text === null ? (
        <Loading />
      ) : (
        <form onSubmit={save}>
          <label for="preferences-text">Your note</label>
          <textarea
            id="preferences-text"
            ref={box}
            rows={8}
            value={text}
            aria-describedby="preferences-hint preferences-count"
            aria-invalid={over > 0}
            onInput={(e) => {
              setText(e.currentTarget.value);
              setSaved('');
            }}
          />
          <p class="muted" id="preferences-hint">
            For example: “Dark background and large text. No emoji. Metric units. Ask me before you add a second screen.”
          </p>
          <p class="muted" id="preferences-count">
            {over > 0
              ? `${count(length)} of ${count(MAX)} characters: ${count(over)} too many. Shorten it to save.`
              : `${count(length)} of ${count(MAX)} characters`}
          </p>
          <div class="row">
            <button type="submit" class="action" disabled={act.busy || over > 0}>
              Save
            </button>
          </div>
        </form>
      )}
      <Problem>{act.error}</Problem>
      <p class="muted" role="status">
        {saved}
      </p>
    </>
  );
}
