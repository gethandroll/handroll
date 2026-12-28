import type { ComponentChildren, FunctionComponent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, send } from './api';
import { touch } from './signin';
import { Back, Confirm, CopyBox, Failed, Heading, Loading, Problem, go, openedFrom, usePages, type useAction } from './ui';
import { cap } from './words';

/** The top of a screen the overview leads to. Its way back goes to where the overview was left, when it was opened from it. */
export const Top = ({ title }: { title: string }) => (
  <>
    <div
      onClickCapture={(e) => {
        if (openedFrom() !== '/admin' || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        history.back();
      }}
    >
      <Back to="/admin" name="Admin" />
    </div>
    <Heading title={title} />
  </>
);

/** A row of a list: what it is, where it stands, a line about it, and what went wrong with its button, which is a child. */
export const Line = ({
  title,
  tag,
  detail,
  text,
  error,
  children,
}: {
  title: string;
  tag?: string | false;
  detail: string;
  text?: string;
  error?: string;
  children?: ComponentChildren;
}) => (
  <li>
    <div>
      <strong>{title}</strong>
      {tag && <span class="tag">{tag}</span>}
      <div class="muted">{detail}</div>
      {text && <p class="words">{text}</p>}
      <Problem>{error}</Problem>
    </div>
    {children}
  </li>
);

/**
 * A row's button: does `run`, once the question `ask` has a yes, or the box `field` its words, where there is one. `of`
 * says whose it is to whoever hears the button alone.
 */
export function Act({
  label,
  of,
  ask,
  field,
  act,
  run,
}: {
  label: string;
  of?: string;
  ask?: string | false;
  field?: string;
  act: ReturnType<typeof useAction>;
  run: (words: string) => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const words = useRef<HTMLInputElement>(null);
  const name = of ? `${label} ${of}` : label;
  const go = () =>
    act.run(async () => {
      const said = words.current?.value.trim() ?? '';
      if (field && !said) throw new Error('Say what it is for first.');
      await run(said);
    });
  return (
    <>
      <button class={ask ? 'danger' : 'plain'} disabled={act.busy} aria-label={name} onClick={() => (ask || field ? setAsking(true) : void go())}>
        {label}
      </button>
      {asking && (
        <Confirm
          title={`${name}?`}
          yes={label}
          onYes={() => void go()}
          onNo={() => setAsking(false)}
          choices={field && <input ref={words} type="text" aria-label={field} maxLength={200} autocomplete="off" />}
        >
          {ask ?? field}
        </Confirm>
      )}
    </>
  );
}

/** Making a link that is shown once: `make` takes the passkey again and asks for it, and `shown` is the link to copy. */
export function useLink() {
  const [link, setLink] = useState<{ url: string; says: string } | null>(null);
  return {
    link,
    make: async (invite: { kind: 'join' | 'recover'; note: string; owner?: string }, refused: string) => {
      setLink(null);
      setLink(await send(api.admin.invites.$post({ json: { ...invite, ...(await touch(refused)) } })));
    },
    shown: link && (
      <div class="notice">
        <p>{link.says}</p>
        <CopyBox value={link.url} label="Link to send" buttonLabel="Copy link" />
      </div>
    ),
  };
}

/** What a row is given: its item, and `gone`, which takes it off the list. */
export type RowProps<T> = { item: T; gone: () => void };

/** The names of addresses as words: "no-invite" is "No invite". */
const named = (name: string) => cap(name.replace('-', ' '));

/**
 * One of the admin's lists on a screen of its own, `at` its name in the address: a search, filters, and a page at a time.
 * The filter is in the address too. What is searched for is not, as an address is kept in logs and it can be a person's:
 * the history entry holds it, so coming back finds it too. `again` reads the list afresh when it changes.
 */
export function List({
  at,
  shows,
  Item,
  again,
  children,
}: {
  at: string;
  shows: string[];
  Item: FunctionComponent<RowProps<any>>;
  again?: unknown;
  children?: ComponentChildren;
}) {
  const show = new URLSearchParams(location.search).get('show') ?? '';
  const [typed, setTyped] = useState<string>(history.state?.q ?? '');
  const [q, setQ] = useState(typed);
  useEffect(() => {
    const pause = setTimeout(() => {
      history.replaceState({ ...history.state, q: typed }, '');
      setQ(typed);
    }, 250);
    return () => clearTimeout(pause);
  }, [typed]);
  const list = usePages<any>((cursor) => send(api.admin.find[':list'].$post({ param: { list: at }, json: { q, show, cursor } })), [q, show, again]);
  const { items } = list;
  const search = `Search ${at}`;
  return (
    <>
      <Top title={cap(at)} />
      {children}
      <input type="search" aria-label={search} placeholder={search} autocomplete="off" value={typed} onInput={(e) => setTyped(e.currentTarget.value)} />
      {shows[0] && (
        <div class="chips" role="group" aria-label="Show">
          {['', ...shows].map((name) => (
            <button key={name} type="button" aria-pressed={show === name} onClick={() => go(location.pathname + (name && `?show=${name}`), true, false)}>
              {named(name || 'all')}
            </button>
          ))}
        </div>
      )}
      {list.error ? (
        <Failed error={list.error} />
      ) : !items ? (
        <Loading />
      ) : (
        <>
          <p class="muted" role="status">
            {items.length ? `Showing ${items.length}` : q || show ? 'Nothing matches.' : 'Nothing here yet.'}
          </p>
          <ul class="cards">
            {items.map((item) => (
              <Item key={item.id ?? item.email} item={item} gone={() => void list.take(item, async () => {})} />
            ))}
          </ul>
          {list.more}
        </>
      )}
    </>
  );
}
