import { useState } from 'preact/hooks';
import type { FileChange } from '../../src/contract';
import { pinnedText } from './api';
import { Problem, useAction } from './ui';
import { count, fileChange, unshown } from './words';

/** Files named at once; the rest of a long list is folded, so the buttons under it stay in reach. */
const NAMED = 5;

/** The text takes the focus of the button it replaces. */
const focus = (el: HTMLElement | null) => el?.focus();

/** One file the page shows no lines of. What it holds is only ever shown as text, never as markup. */
function File({ approval, f }: { approval: string; f: FileChange }) {
  const [text, setText] = useState<string | null>(null);
  const act = useAction();
  return (
    <li>
      <strong>{f.path}</strong>
      <div class="muted">
        {fileChange(f)}
        {f.runs && ', can run'}
      </div>
      {!f.text ? (
        'It is not text, so it cannot be shown.'
      ) : text === null ? (
        <button
          class="plain"
          disabled={act.busy}
          aria-label={`Open ${f.path}`}
          onClick={() => act.run(async () => setText(await pinnedText(approval, f.path)))}
        >
          Open
        </button>
      ) : (
        <pre class="patch whole" tabIndex={0} ref={focus}>
          {text}
        </pre>
      )}
      <Problem>{act.error}</Problem>
    </li>
  );
}

/**
 * The changed files whose lines the page leaves out, said before the owner decides: how many can run, by name, and the
 * rest folded. The folded ones are not said to be harmless: a page can run code it reads from any file.
 */
export function Unshown({ approval, files }: { approval: string; files: FileChange[] }) {
  const left = unshown(files);
  const runs = left.filter((f) => f.runs);
  const named = runs.slice(0, NAMED);
  const rest = left.slice(named.length);
  const list = (part: FileChange[]) => (
    <ul class="changes">
      {part.map((f) => (
        <File key={f.path} approval={approval} f={f} />
      ))}
    </ul>
  );
  return (
    <>
      {runs.length > 0 && (
        <>
          <p>
            <strong>This page does not show what changed in {count(runs.length, 'file')} that can run.</strong>
          </p>
          {list(named)}
        </>
      )}
      {rest.length > 0 && (
        <details>
          <summary>{count(rest.length, 'other file')} not shown</summary>
          {list(rest)}
        </details>
      )}
    </>
  );
}
