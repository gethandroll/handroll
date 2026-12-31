import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { AppBrief, AppDetail } from '../../src/contract';
import { ApiError, get, type Agent } from './api';
import { loadNewer } from './build';
import type { CardProps } from './connect';
import { inApp } from './native';

// ---- routing: the path is the state --------------------------------------

/** Set when go() opens a screen, until that screen's heading is shown and takes focus (see Heading). */
let focusHeading = false;

/** Takes away the server's words for the first screen (src/super/about.ts): that screen is here, or the address is another. */
const unstand = () => document.querySelector('#page')?.remove();

/** Listens for each of these events on the window; answers what stops it, and `timer` with it, for an effect to return. */
export function listen(on: Record<string, (e: any) => unknown>, timer?: ReturnType<typeof setInterval>) {
  const stop = new AbortController();
  for (const name in on) addEventListener(name, on[name], stop);
  return () => {
    stop.abort();
    clearInterval(timer);
  };
}

/**
 * The address, and a render each time it changes, also to the same screen, so the screen's heading can take focus and
 * name the tab again (see Heading). Until it does, such as while the screen loads, the tab says only Handroll.
 */
export function usePath() {
  const [, render] = useState(0);
  useEffect(() => {
    const popstate = (e: Event) => {
      // Back and forward, the browser's own (go() sends its own event), leave focus and scrolling to the browser.
      if (e.isTrusted) focusHeading = false;
      document.title = 'Handroll';
      unstand();
      render((n) => n + 1);
    };
    return listen({ popstate });
  }, []);
  return location.pathname + location.search;
}

/**
 * Open another screen: it starts at the top, with focus on its heading, so a keyboard or screen reader starts there
 * too. Until the heading is shown, the main region holds focus. A control that only changes what the same screen
 * shows, such as a filter, passes `moveFocus` false, so the page stays where it was and focus stays on the control.
 * The new history entry notes the screen it was opened from (see openedFrom); a replace keeps what the entry already
 * noted, so changing a filter does not change it.
 *
 * When the server has a newer build of the page (see build.ts), opening another screen loads the page from the server
 * at the new address, which brings the new build with no prompt: the screen being left is given up either way. The
 * history entry is written first and the page reloaded on it, so the entry keeps what it notes, and an address that
 * differs only by its fragment still loads. A control that stays on its screen (`moveFocus` false) never loads, and
 * neither does a caller that hands the next screen something held in memory, which passes `inPage`.
 */
export function go(to: string, replace = false, moveFocus = true, inPage = !moveFocus) {
  if (replace) history.replaceState(history.state, '', to);
  else history.pushState({ from: location.pathname }, '', to);
  if (!inPage && loadNewer(navigator.onLine)) {
    scrollTo(0, 0);
    return location.reload();
  }
  if (moveFocus) {
    scrollTo(0, 0);
    focusHeading = true;
    document.getElementById('main')?.focus({ preventScroll: true });
  }
  dispatchEvent(new PopStateEvent('popstate'));
}

/**
 * A screen's one h1. It names the browser's tab too, "<title> · Handroll", so `title` is what the heading says; a
 * heading with markup in it, or one the tab says more or less than (Deleted items, which the tab names the app for),
 * passes its own content as children. When go() opened the screen, the heading takes focus as it is shown, unless
 * focus has moved since, such as by a Tab while the screen loaded. An address with a fragment, such as
 * `/settings#connect`, names a place further down: the screen puts focus there itself, so the heading leaves it to the
 * main region until then, and focus moves once.
 */
export function Heading({ title, children, class: cls }: { title: string; children?: ComponentChildren; class?: string }) {
  const h = useRef<HTMLHeadingElement>(null);
  // After every render: each change of address renders the screen again (usePath), and words can change in place,
  // such as an app's name once it loads or a filter's.
  useLayoutEffect(() => {
    document.title = `${title} · Handroll`;
    unstand();
    if (!focusHeading) return;
    focusHeading = false;
    const at = document.activeElement;
    if (!location.hash && (!at || at === document.body || at.id === 'main')) h.current?.focus({ preventScroll: true });
  });
  return (
    <h1 ref={h} tabIndex={-1} class={cls}>
      {children ?? title}
    </h1>
  );
}

/**
 * The path of the screen this one was opened from, as go() noted it. It stays with the history entry through back,
 * forward and a reload. '' when the screen was opened by its address.
 */
export const openedFrom = (): string => (history.state as { from?: string } | null)?.from ?? '';

export function Link({
  to,
  children,
  ...rest
}: {
  to: string;
  children: ComponentChildren;
  id?: string;
  class?: string;
  'aria-current'?: 'page' | undefined;
  'aria-label'?: string;
}) {
  return (
    <a
      href={to}
      {...rest}
      onClick={(e) => {
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

/** `onClick` of a link that opens an app: with a mouse on a wide window it gets a tab of its own, and Handroll stays. */
export const appTab = (e: { currentTarget: HTMLAnchorElement }) => {
  e.currentTarget.target = matchMedia('(hover: hover) and (min-width: 720px) and (min-width: 45em)').matches ? '_blank' : '';
};

// ---- loading --------------------------------------------------------------

/** For answers asked for again and again: wraps what takes one, so that a slow answer never replaces a newer one. */
export function turns() {
  let asked = 0;
  let answered = 0;
  return <T,>(take: (data: T) => void) => {
    const turn = ++asked;
    return (data: T) => {
      if (turn < answered) return;
      answered = turn;
      take(data);
    };
  };
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [state, set] = useState<{ data?: T; error?: ApiError }>({});
  const [n, setN] = useState(0);
  const load = useRef(0); // the newest load: an answer to an older one is dropped
  const [inTurn] = useState(turns);
  useEffect(() => {
    const mine = ++load.current;
    // In turn with the refreshes: one that has answered already knows better than this answer, or this failure.
    const take = inTurn((next: { data?: T; error?: ApiError }) => mine === load.current && set(next));
    fn().then(
      (data) => take({ data }),
      (error) => take({ error }),
    );
    return () => void load.current++;
  }, [...deps, n]);
  /** Reads again behind what is shown: a failure changes nothing, and a load started meanwhile wins. */
  const refresh = () => {
    const mine = load.current;
    return fn().then(
      inTurn((data) => mine === load.current && set({ data })),
      () => {},
    );
  };
  return { ...state, reload: () => setN((x) => x + 1), refresh };
}

/**
 * Calls `fn` when the person comes back to this page, and every 15 seconds while it is in view beside the window they are
 * using, such as the chat with their agent, until 10 minutes after it was last used: it had the focus, or a choice was
 * made on it. Such a page is never hidden, so nothing else would tell it that a request came in. While `inUse` says so,
 * it calls in the window that has the focus too.
 *
 * `fn` answers when what it asked for has, or has failed. The timer waits for that, so on a connection that hangs the
 * requests do not pile up. A return to the page asks all the same, and the timer then goes by that request.
 */
export function useBeside(fn: () => false | Promise<unknown>, inUse?: () => unknown) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    let used = Date.now();
    let returned = 0;
    let unanswered: false | Promise<unknown> = false;
    const ask = () => {
      const asked = latest.current();
      unanswered = asked;
      if (asked) void asked.finally(() => asked === unanswered && (unanswered = false));
    };
    const blur = () => (used = Date.now());
    // A return is often both events, and counts once.
    const visibilitychange = () => {
      if (document.hidden || Date.now() - returned < 1000) return;
      returned = Date.now();
      ask();
    };
    const focus = () => {
      blur();
      visibilitychange();
    };
    const timer = setInterval(
      () => unanswered || document.hidden || (document.hasFocus() && !inUse?.()) || !navigator.onLine || Date.now() - used > 600_000 || ask(),
      15_000,
    );
    // visibilitychange bubbles from the document up to the window, so the window hears both.
    return listen({ visibilitychange, focus, blur, change: blur }, timer);
  }, []);
}

/** Whether the steps for connecting an agent are open (connect.tsx). Someone can follow them on another device. */
export const stepsShow = () => document.querySelector('.guide:not(details:not([open]) *)');

/**
 * The connected agents, for a page that shows the Connect card in place until one is: undefined until the first
 * answer, null when that failed. A later check that fails keeps the list it had, so a moment offline while coming back
 * to the tab never swaps the screen for an error. Connecting happens in the agent's own app, and an agent can be paused
 * at any time, so the page checks as useBeside() says, and changes without a reload. Signed out there is nothing to check: the list is empty.
 *
 * `joined` is an agent that arrived while the page showed none, for Joined below. The Connect card goes with that check,
 * so focus that was in it moves to the ask box that takes its place.
 */
export function useAgents(signedIn: boolean) {
  const [agents, setAgents] = useState<Agent[] | null>();
  const [joined, setJoined] = useState<Agent>();
  // Whether the last list that came in was empty.
  const empty = useRef(false);
  const [inTurn] = useState(turns);
  // Answers whether the list came in.
  const check = () =>
    get
      .agents()
      .then(
        inTurn((list) => {
          if (empty.current && list.length) {
            setJoined(list[0]);
            if (document.getElementById('connect')?.contains(document.activeElement))
              requestAnimationFrame(() => document.querySelector<HTMLElement>('.ask textarea')?.focus());
          }
          empty.current = !list.length;
          setAgents(list);
        }),
      )
      .then(
        () => true,
        () => (setAgents((had) => had ?? null), false),
      );
  useEffect(() => void (signedIn && check()), [signedIn]);
  useBeside(() => signedIn && check(), stepsShow);
  return { agents: signedIn ? agents : [], check, joined };
}

/** The code of the Connect card and the tips, loaded by the first screen that shows either. */
export const newcomerCode = () => import('./newcomer');

/** Says which agent has just connected, and what is left to do in it. It is always on the page, so that it is read out. */
export function Joined({ agent }: { agent?: Agent }) {
  const { data } = useLoad(async () => agent && (await newcomerCode()).nextIn(agent), [agent]);
  return (
    <div class={agent && 'joined'} role="status">
      {agent && (
        <>
          <strong>{agent.name} is connected.</strong> <span>{data}</span>
        </>
      )}
    </div>
  );
}

/**
 * The list of agents did not load, so whether one is connected is unknown: say so quietly and offer to look again.
 * The note is a status line, so "Checking…" and a second failure are both announced. Once a check works, the note
 * gives way, and focus goes to the ask box that takes its place, or to the page when the Connect card does.
 */
export function AgentsUnknown({ check }: { check: () => Promise<boolean> }) {
  const [checking, setChecking] = useState(false);
  const again = () => {
    setChecking(true);
    void check().then((ok) =>
      ok ? requestAnimationFrame(() => (document.querySelector<HTMLElement>('.ask textarea') ?? document.getElementById('main'))?.focus()) : setChecking(false),
    );
  };
  return (
    <p class="muted" role="status">
      Could not check which agents are connected.{' '}
      <button class="link" onClick={again}>
        {checking ? 'Checking…' : 'Try again'}
      </button>
    </p>
  );
}

// The button that opened the dialog, which stands for the dialog's own once it has gone.
let opener: Element | null = null;

/** An action button's state: running, and the message if it failed. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    // A button is disabled while busy, which drops its focus to the page. When the action fails, focus goes back to it
    // once it is enabled again, so it can be pressed again. A press in a dialog that has gone by then stands for the
    // button that opened it; a button that has gone with its card is left alone.
    const at = document.activeElement;
    const back = at?.closest('dialog') ? opener : null;
    setBusy(true);
    setError('');
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
      requestAnimationFrame(() => {
        const to = at?.isConnected ? at : back;
        if (to instanceof HTMLElement && to.isConnected && document.activeElement === document.body) to.focus();
      });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

/**
 * A list read a page at a time, whose items can be taken away one by one. `read` gives the page at a cursor, the first
 * without one. `more` goes under the list: "Show more" while there is another page. One thing runs at a time (`busy`), as
 * each sets the list from the one it saw. The list is read afresh when one of `deps` changes, such as what is searched for;
 * a page still on its way then belongs to the list before, and is dropped.
 */
export function usePages<T>(read: (cursor?: string) => Promise<{ items: T[]; cursor: string | null }>, deps?: unknown[]) {
  const { data, error } = useLoad(() => read(), deps);
  // The pages read so far, less what was taken away here.
  const [shown, setShown] = useState(data);
  useEffect(() => setShown(data), [data]);
  const act = useAction();
  const paging = useAction(); // its own, so what goes wrong is said by its button, below the whole list
  const busy = act.busy || paging.busy;
  const next = () =>
    paging.run(async () => {
      const page = await read(shown!.cursor!);
      setShown((now) => (now === shown ? { items: [...now!.items, ...page.items], cursor: page.cursor } : now));
    });
  return {
    error,
    items: shown?.items,
    /** Nothing is listed, and no page is left to read. */
    none: !shown?.items.length && !shown?.cursor,
    busy,
    problem: <Problem>{act.error}</Problem>,
    /** Does `fn`, then takes `item` off the list. */
    take: (item: T, fn: () => Promise<unknown>) =>
      act.run(async () => {
        await fn();
        // From the list as it is by now: another item may have gone meanwhile.
        setShown((now) => ({ ...now!, items: now!.items.filter((i) => i !== item) }));
      }),
    more: (
      <>
        <Problem>{paging.error}</Problem>
        {shown?.cursor && (
          <button class="plain" disabled={busy} onClick={next}>
            Show more
          </button>
        )}
      </>
    ),
  };
}

export const Problem = ({ children }: { children?: ComponentChildren }) =>
  children ? (
    <p class="problem" role="alert">
      {children}
    </p>
  ) : null;
/** `at`: the screen it waits for, where that one starts at the header's edge on a wide window, so nothing jumps as it opens. */
export const Loading = ({ at }: { at?: 'home' | 'app' }) => (
  <p class={at ? `muted at-${at}` : 'muted'} role="status">
    Loading…
  </p>
);

export function Failed({ error }: { error: ApiError }) {
  return <Problem>{error.status === 404 ? 'We could not find that.' : error.message}</Problem>;
}

/**
 * The screen for an address that leads nowhere, or to something that is not there or, with `error`, could not be loaded:
 * a heading, what went wrong, and the way back.
 */
export const NotFound = ({ to = '/', name = 'Apps', error }: { to?: string; name?: string; error?: ApiError }) => (
  <>
    <Back to={to} name={name} />
    <Heading title={error && error.status !== 404 ? 'Handroll did not load' : 'Not found'} />
    {error ? <Failed error={error} /> : <p>We could not find that.</p>}
  </>
);

// ---- pieces -----------------------------------------------------------------

/** The way back up, named for where it goes: "Back to Apps", "Back to Recipes". */
export function Back({ to, name }: { to: string; name: string }) {
  return (
    <p class="back-row">
      <Link to={to} class="back">
        <span aria-hidden="true">←</span> Back to {name}
      </Link>
    </p>
  );
}

/** A row of a `.rows` list, which opens another screen: its label, a hint under it, and a tag when it needs the owner. */
export const Row = ({ to, label, hint, badge }: { to: string; label: string; hint?: string | false; badge?: string }) => (
  <li>
    <Link to={to}>
      <span>
        {label}
        {hint && <span class="muted">{hint}</span>}
        {badge && <span class="row-badge">{badge}</span>}
      </span>
    </Link>
  </li>
);

/**
 * A screen about one app, opened from a row on the app's page: the way back to the app, the heading, then what
 * `children` makes of the app. `tab` names the browser's tab, which says which app too ("Versions of Recipes"). It reads
 * the app itself, so what the screen shows is asked for when the screen is opened, not with the app's page. `reload`
 * reads the app again.
 */
export function AppScreen({
  slug,
  title,
  tab,
  children,
}: {
  slug: string;
  title: string;
  tab: (name: string) => string;
  children: (app: AppDetail, reload: () => void) => ComponentChildren;
}) {
  const { data: app, error, reload } = useLoad(() => get.app(slug), [slug]);
  if (error) return <NotFound error={error} />;
  if (!app) return <Loading />;
  return (
    <>
      <Back to={`/apps/${slug}`} name={app.name} />
      <Heading title={tab(app.name)}>{title}</Heading>
      {children(app, reload)}
    </>
  );
}

/** Copies text, or fails as a promise where the browser offers no clipboard (a page not served over https). */
export const copyText = async (text: string) => navigator.clipboard.writeText(text);

/** For a button that copies: the press, and the note to show as a status once it has gone well or not. */
export function useCopy(value: string, done = 'Copied.') {
  const [note, setNote] = useState('');
  const copy = () =>
    copyText(value).then(
      () => setNote(done),
      () => setNote('Could not copy. Select the text and copy it.'),
    );
  return { note, copy };
}

/**
 * A web address with places to wrap after each slash (never inside "//") and before each dot, so a long one breaks
 * between its parts, not inside a word. A part too long for the line on its own still wraps where it must (style.css).
 */
const wrappable = (address: string) =>
  address
    .replace(/\/+|\./g, (m) => (m === '.' ? '\n.' : `${m}\n`))
    .split('\n')
    .flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));

/** An address to give elsewhere, with Copy. */
export function CopyBox({ value, label, buttonLabel = 'Copy' }: { value: string; label: string; buttonLabel?: string }) {
  const { note, copy } = useCopy(value);
  return (
    <>
      <div class="copyline" role="group" aria-label={label}>
        <code>{wrappable(value)}</code>
        <button type="button" class="plain" onClick={copy}>
          {buttonLabel}
        </button>
      </div>
      <p class="muted" role={note ? 'status' : undefined} aria-live="polite">
        {note}
      </p>
    </>
  );
}

/**
 * A dialog over the page, closed by Escape as by its own buttons (`onClose`). Focus starts on its heading, so a key
 * meant for the page under it presses nothing. A click outside it closes it too, except where `closedby` says not: one
 * that opened by itself must not take a click meant for the page as its answer.
 */
export function Dialog({
  title,
  closedby = 'any',
  onClose,
  children,
}: {
  title: string;
  closedby?: 'any' | 'closerequest';
  onClose: () => void;
  children: ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Closed as it goes, so focus goes back to what had it. A layout effect's cleanup runs while the dialog is still on
  // the page; an effect's would run after it had gone, too late to hand focus back.
  useLayoutEffect(() => {
    const d = ref.current;
    opener = document.activeElement;
    d?.showModal();
    d?.querySelector('h2')?.focus();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} closedby={closedby} onClose={onClose} aria-labelledby="dialog-title">
      <h2 id="dialog-title" tabIndex={-1}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** Asks before something is done. Either answer closes it (`onNo`), Yes before it acts: what goes wrong is said on the page under it. */
export function Confirm({
  title,
  yes,
  onYes,
  onNo,
  choices,
  children,
}: {
  title: string;
  yes: string;
  onYes: () => void;
  onNo: () => void;
  choices?: ComponentChildren;
  children: ComponentChildren;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => cancel.current?.focus(), []); // after Dialog's own, which is the inner one
  return (
    <Dialog title={title} onClose={onNo}>
      <p>{children}</p>
      {choices}
      <div class="row">
        <button
          type="button"
          class="danger"
          onClick={() => {
            onNo();
            onYes();
          }}
        >
          {yes}
        </button>
        <button type="button" class="plain" ref={cancel} onClick={onNo}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

/**
 * How to connect an agent. What is in the card is loaded when it is first shown (connect.tsx, in the file newcomer.ts
 * makes); its heading is here, for the screens that send someone to it. Inside the iOS app the steps are the same, and each
 * agent opens in the browser.
 */
export function ConnectCard(props: CardProps) {
  const { joined, title = 'Connect an agent' } = props;
  const { data: Inside, error, reload } = useLoad(async () => (await newcomerCode()).card());
  // The news is unfolded, and comes into view with focus on it unless the person is busy elsewhere on the page.
  useEffect(() => {
    const title = document.getElementById('connect-title')!;
    if (!joined) return;
    title.closest('details')?.setAttribute('open', '');
    if (document.activeElement !== document.body) return;
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'center' });
  }, [joined]);
  return (
    <section class="card" id="connect" aria-labelledby="connect-title">
      <h2 id="connect-title" tabIndex={-1} class={joined ? 'done' : undefined}>
        {joined ? `${joined.name} is connected` : inApp() ? 'Connect the AI you already use' : title}
      </h2>
      {Inside ? (
        <Inside {...props} />
      ) : error ? (
        <Problem>
          Could not load the steps.{' '}
          <button type="button" class="plain" onClick={reload}>
            Try again
          </button>
        </Problem>
      ) : (
        <Loading />
      )}
    </section>
  );
}

/** The words of a link to an app's install page. In the iOS app it opens the browser, which has the steps for the Home Screen. */
export const installWords = (name = '') => (inApp() ? `Add to Home Screen${name && `: ${name}`}` : `Install${name && ` ${name}`}`);

/** An icon from its address `src` (an app's `icon_url`, or the one an approval proposes) on the app's accent. */
export function AppIcon({ accent, size = 48, src }: { accent: string; size?: number; src: string }) {
  return (
    <span class="icon" style={{ background: accent, width: `${size}px`, height: `${size}px` }}>
      <img src={src} alt="" width={size * 0.6} height={size * 0.6} />
    </span>
  );
}

const BRIEF_LISTS = [
  ['requirements', 'What it does'],
  ['left_out', 'Left out, and why'],
  ['signals', 'How you’ll know it works'],
] as const;

/** What an app is for, in the owner’s words. Draws the parts it is given, and nothing for an empty one. `H` is the level of its headings. */
export const BriefView = ({ brief, H = 'h3' }: { brief: Partial<AppBrief>; H?: 'h2' | 'h3' }) => (
  <>
    {brief.outcome && (
      <>
        <H>What you asked for</H>
        <p>{brief.outcome}</p>
      </>
    )}
    {BRIEF_LISTS.map(
      ([part, title]) =>
        !!brief[part]?.length && (
          <section key={part}>
            <H>{title}</H>
            <ul class="plainlist">
              {brief[part].map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </section>
        ),
    )}
  </>
);

/** Instructions an agent follows, as the text they are, under a label; none says so. */
export const Text = ({ label, text }: { label: string; text: string }) => (
  <>
    <p class="muted">{label}</p>
    {text ? <pre tabIndex={0}>{text}</pre> : <p>None.</p>}
  </>
);
