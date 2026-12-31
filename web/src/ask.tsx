import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LINKED_AGENTS, askPointer, askPrompt, askUrl } from '../../src/agents';
import { api, send as request, type Agent } from './api';
import { Link, Problem, copyText, listen } from './ui';

// The ask box: what you would like, handed to your own agent as a prompt. The words are saved in Handroll first, then
// the agent opens with the prompt already typed and you send it there. Handroll never calls a model itself.

/** Six openers, rolled one after another above the box. */
export type Phrases = [string, string, string, string, string, string];

export const NEW_APP: Phrases = [
  'There should be an app for…',
  'I keep a spreadsheet just for…',
  'I wish I could keep track of…',
  'Every week I end up…',
  'My family keeps forgetting…',
  'I’d happily pay for an app that…',
];
export const CHANGE: Phrases = [
  'I wish this app would…',
  'It would be great if it could…',
  'It’s a little annoying that…',
  'Every time I open it, I…',
  'It should remind me to…',
  'Could it also…',
];

type Target = { id: string; label: string; button: string; open?: (text: string) => string };
type App = { id: string; name: string; slug: string };

// Web apps that take a first message in their address. An agent gets one when it was connected from that web app
// (`opens`, recorded at consent from where the browser went back), whatever it is called. Any other agent gets the
// prompt by copy or share.
const LINKED: Target[] = LINKED_AGENTS.map(({ id, name, open }) => ({ id, label: name, button: `Ask ${name}`, open }));
// The same words whoever is connected: a name an agent gave itself never goes on the button.
const COPY: Target = { id: 'copy', label: 'Copy to paste anywhere', button: 'Copy prompt' };
const SHARE: Target = { id: 'share', label: 'Share to another app…', button: 'Share prompt' };

/** Where one agent's prompt goes: the web app it opens in, or else a copy to paste into it. */
export const targetOf = (a: { id: string; name: string; opens?: string | null }): Target =>
  LINKED.find((t) => t.id === a.opens) ?? { id: `agent:${a.id}`, label: a.name, button: COPY.button };

/**
 * Every connected agent, as Settings lists them: first those that can open with the prompt typed, then the others by
 * name, whose prompt is copied to paste into them. Agents of one name are listed once, as they would all do the same.
 */
function connected(agents: Agent[]): Target[] {
  const list = LINKED.filter((t) => agents.some((a) => a.opens === t.id));
  for (const a of agents) {
    if (!a.opens && !list.some((t) => t.label.toLowerCase() === a.name.toLowerCase())) list.push(targetOf(a));
  }
  return list;
}

/** Who can be handed something outside the ask box: the connected agents, or a copy when they could not be listed. */
export const choices = (agents: Agent[] | undefined) => (agents ? connected(agents) : [COPY]);

/**
 * What the ask box offers: the connected agents, then copy for anywhere else. The share sheet is offered only when no
 * agent has a link: a link gets the prompt to the agent in one tap, and a sheet in several.
 */
function targets(agents: Agent[]): Target[] {
  const list = connected(agents);
  return [...list, COPY, ...(!list.some((t) => t.open) && typeof navigator.share === 'function' ? [SHARE] : [])];
}

/**
 * Saves `words` as a request the agent can read back, then hands `prompt` to `to`. Call it in the tap itself: browsers
 * only open a tab, copy or share in answer to one.
 */
function send(to: Target, words: string, prompt: string, app: App | undefined, say: (note: string) => void, fail: (problem: string) => void) {
  // The id is made here, so a link too long for the words can name the saved request in the same tap.
  const id = crypto.randomUUID();
  request(api.requests.$post({ json: { id, text: words, app_id: app?.id ?? null } })).catch((e: Error) => fail(e.message));
  if (to.open) {
    // A page is not told whether the agent's own app took the link, so the note says what was tried, not what happened.
    window.open(askUrl(to.open, prompt, askPointer(id, app)), '_blank', 'noopener');
    say(`Opening ${to.label} with your prompt. Send it there; anything to approve shows up here.`);
  } else if (to.id === 'share') {
    navigator.share({ text: prompt }).catch(() => {});
  } else {
    copyText(prompt).then(
      () => say(`Copied. Paste it into ${to === COPY ? 'your agent' : to.label}.`),
      () => say('Could not copy. Select the text and copy it.'),
    );
  }
}

/** Hands a whole prompt, written by the page, to a chosen agent, as the ask box does with the words typed into it. */
export function useHandOff(app: App) {
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const clear = () => {
    setNote('');
    setProblem('');
  };
  const hand = (to: Target, prompt: string) => {
    clear();
    send(to, prompt, prompt, app, setNote, setProblem);
  };
  return { note, problem, hand, clear };
}

const PICK = 'handroll:ask-with';
/** The id of who the ask box asked last: what it starts on. */
export const remembered = () => {
  try {
    return localStorage.getItem(PICK);
  } catch {
    return null;
  }
};
const remember = (id: string) => {
  try {
    localStorage.setItem(PICK, id);
  } catch {}
};

/**
 * One button that asks `target`, with an arrow that lists who else could be asked. Choosing only sets what the button
 * does, and sends nothing: focus goes to the button, or to what `onChoose` returns, before the menu closes.
 */
export function AskWho({
  list,
  target,
  heading,
  about,
  action = false,
  wide = false,
  disabled,
  onAsk,
  onChoose,
}: {
  list: Target[];
  target: Target;
  heading: ComponentChildren;
  /** What it is asked, for screen readers, where the page has more than one of these: "to take over Morning links". */
  about?: string;
  action?: boolean;
  wide?: boolean;
  disabled?: boolean;
  onAsk: () => void;
  onChoose: (t: Target) => HTMLElement | null | void;
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const split = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const who = useRef<HTMLDivElement>(null);
  const id = useId();

  // From the render that opens the menu, before it is painted: it opens below the button, or above it when below would
  // run under the tab bar (at the foot of a phone; on a wide window it is in the header) or off the screen and above it
  // fits under the header. It closes on Escape, handing focus back to the arrow if it was in the menu, and on a tap
  // anywhere else; listening from that render, a quick Escape is not missed.
  useLayoutEffect(() => {
    if (!open) return setUp(false);
    const menu = who.current!.getBoundingClientRect();
    const ceiling = (document.querySelector('header.bar')?.getBoundingClientRect().bottom ?? 0) + 8;
    const tabs = document.querySelector('nav')?.getBoundingClientRect().top ?? 0;
    const floor = (tabs > ceiling ? tabs : innerHeight) - 8;
    setUp(menu.bottom > floor && split.current!.getBoundingClientRect().top - 6 - menu.height >= ceiling);
    const pointerdown = (e: Event) => split.current?.contains(e.target as Node) || setOpen(false);
    const keydown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (who.current?.contains(document.activeElement)) more.current?.focus();
      setOpen(false);
    };
    return listen({ pointerdown, keydown });
  }, [open]);

  return (
    <div class={wide ? 'split wide' : 'split'} ref={split}>
      <button
        type="button"
        ref={main}
        class={action ? 'action' : undefined}
        aria-label={about && `${target.button} ${about}`}
        disabled={disabled}
        onClick={() => {
          setOpen(false);
          onAsk();
        }}
      >
        {target.button}
      </button>
      <button
        type="button"
        ref={more}
        class={action ? 'action more' : 'more'}
        aria-label={about ? `Choose who to ask ${about}` : 'Choose who to ask'}
        aria-expanded={open}
        aria-controls={id}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <div id={id} ref={who} class={up ? 'who up' : 'who'}>
          <p class="muted">{heading}</p>
          <ul>
            {list.map((t) => (
              <li key={t.id} class={t.id === 'copy' && list[0].id !== 'copy' ? 'apart' : undefined}>
                <button
                  type="button"
                  class="plain"
                  aria-current={t.id === target.id ? 'true' : undefined}
                  onClick={() => {
                    (onChoose(t) ?? main.current)?.focus();
                    setOpen(false);
                  }}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
          <Link to="/settings#connect">Connect another agent</Link>
        </div>
      )}
    </div>
  );
}

export function Ask({
  id,
  label,
  phrases,
  title,
  app,
  agents,
  initial = '',
  tone = 'action',
  wide = false,
}: {
  id: string;
  /** What the box is for, for screen readers, where there is no `title` (the rolling openers are decoration). */
  label?: string;
  phrases?: Phrases;
  /** A fixed heading instead of the rolling openers. */
  title?: string;
  app?: App;
  /**
   * The connected agents, as the page around the box loaded them: undefined while they load, or when they could not
   * be, and the box then offers copy and share. The box never asks for them again.
   */
  agents: Agent[] | undefined;
  /**
   * What the box starts with, and later words the page puts in it for you. A new value takes the place of the
   * earlier one where that is still in the box as it was put there, whole or below a blank line, so the box follows
   * it; words the person typed are never replaced, and a new value goes below them after a blank line, unless they
   * finished an opening, a value that ends in a space: then the new value takes the opening's place before their words. '' takes the
   * earlier value back out. A page that puts the same words in again, as a fix button tapped twice does, passes them
   * as a new `{ text }`: they come back if they are no longer in the box, and nothing changes if they still are. The
   * box never takes focus by itself: a page that wants it there moves it.
   */
  initial?: string | { text: string };
  tone?: 'action' | 'ink';
  wide?: boolean;
}) {
  const words = typeof initial === 'string' ? initial : initial.text;
  const [text, setText] = useState(words);
  const [pick, setPick] = useState(remembered);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const roll = useRef<HTMLSpanElement>(null);
  const seeded = useRef(words);

  // Words the page puts in the box swap in place of its earlier ones, around whatever the person typed (see `initial`).
  // The first run finds the box as it started, and leaves it so. A layout effect, so that the words are in the box
  // before the person can type: words typed first would be kept as their own, with the page's below them.
  useLayoutEffect(() => {
    const before = seeded.current;
    seeded.current = words;
    setNote('');
    setProblem('');
    setText((t) => {
      if (words === before && t.includes(words)) return t;
      // An opening ends in a space, for the person to finish: another opening takes its place and keeps their ending.
      if (words && before.endsWith(' ') && t.includes(before)) return t.replace(before, () => words);
      const own = before && (t === before || t.endsWith(`\n\n${before}`)) ? t.slice(0, -before.length).trimEnd() : t;
      return !words ? own : own.trim() ? `${own.trimEnd()}\n\n${words}` : words;
    });
  }, [initial]);

  // The openers stop while focus is in the ask box or it holds words (style.css). One caught between two phrases first
  // moves on to the next, so it never stops showing half of each: the loop there shows each phrase for 3 s, still for
  // the first 2.34 s and sliding away after.
  const settle = () => {
    const a = roll.current?.getAnimations()[0];
    const at = Number(a?.currentTime);
    if (at % 3000 > 2340) a!.currentTime = at - (at % 3000) + 3000;
  };

  const list = targets(agents ?? []);
  const target = list.find((t) => t.id === pick) ?? list[0];

  const submit = (to: Target) => {
    setNote('');
    setProblem('');
    const words = text.trim();
    if (!words) {
      setProblem('Say what you would like first.');
      box.current?.focus();
      return;
    }
    send(to, words, askPrompt(words, app), app, setNote, setProblem);
  };
  const choose = (t: Target) => {
    setPick(t.id);
    remember(t.id);
    setNote('');
    setProblem('');
    // An empty box is what to fill next.
    return text.trim() ? null : box.current;
  };

  return (
    <div class={text.trim().length > 0 ? 'ask typing' : 'ask'} onFocusCapture={settle}>
      {title ? (
        <label id={`${id}-label`} for={id} class="ask-title">
          {title}
        </label>
      ) : (
        <>
          <label id={`${id}-label`} for={id} class="hidden">
            {label}
          </label>
          <p class="roll" aria-hidden="true">
            <span ref={roll}>
              {[...phrases!, phrases![0]].map((p, i) => (
                <span key={i}>{p}</span>
              ))}
            </span>
          </p>
        </>
      )}
      <textarea
        id={id}
        ref={box}
        rows={title ? 4 : 2}
        maxLength={2000}
        value={text}
        placeholder={title ? undefined : 'Finish the thought, however it comes to you'}
        onInput={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.repeat && submit(target)}
      />
      <div class="ask-row">
        <AskWho
          list={list}
          target={target}
          heading="Who should build it?"
          action={tone === 'action'}
          wide={wide}
          onAsk={() => submit(target)}
          onChoose={choose}
        />
        {/* For a chat already open in another window. It does not change who the button beside it asks. */}
        {target.open && (
          <button type="button" class="plain wide-only" onClick={() => submit(COPY)}>
            {COPY.button}
          </button>
        )}
      </div>
      <Problem>{problem}</Problem>
      <p class="muted" role="status">
        {note}
      </p>
    </div>
  );
}
