import type { Tip, TipAnswer, TipView } from '../../src/contract';
import { api, send } from './api';
import { installLink, phoneHere, useInstall } from './install';
import { Link, Problem, useAction } from './ui';

// The card for a tip in a new person's first four weeks, and its words. Loaded only for someone in those weeks or with
// no agent (newcomer.ts), so it is not in anyone else's first load. Each tip's button is an address with `?tip=<tip>`, which app.tsx counts as a tap, so
// a card and a notification are counted by the same code.
type Words = [heading: string, says: string, button: string, to: string];
const CARDS: Record<Tip, (app: TipView['app'], agent: boolean) => Words> = {
  install: (a) => [
    `Put ${a!.name} on your phone`,
    'It opens like any other app, and it is yours to use every day.',
    'Show me how',
    installLink(`${a!.url}/install`),
  ],
  agent: (a) => [
    'Connect the AI you already use',
    a
      ? `Then ${a.name} can change to suit you. Ask for it in your own words.`
      : 'Claude, ChatGPT and others can build you an app from a sentence. You connect once.',
    'Connect an agent',
    '/settings?tip=agent#connect',
  ],
  unused: (a, agent) => [
    `Is ${a!.name} not quite right?`,
    `${agent ? 'Say what is missing and your agent changes it.' : 'Connect an agent and ask for what is missing.'} If you no longer need it, you can remove it.`,
    'Change or remove it',
    `/apps/${a!.slug}?tip=unused`,
  ],
  change: (a) => [
    `Anything you’d change about ${a!.name}?`,
    'Say it in your own words and your agent changes it.',
    'Ask for a change',
    `/apps/${a!.slug}?tip=change`,
  ],
  note: () => [
    'Tell your agent how you like your apps',
    'Big buttons, dark colors, no emoji: say it once, and every agent you connect reads it when it builds or changes an app.',
    'Write your note',
    '/settings/preferences?tip=note',
  ],
  routine: (a) => [
    `Let your agent look after ${a!.name}`,
    `It can come back to ${a!.name} on its own, or whenever you say so: to add to it, tidy it or tell you what stands out.`,
    'Ask for this',
    `/apps/${a!.slug}?tip=routine`,
  ],
  friend: (a) => [
    `Know someone who’d like ${a!.name}?`,
    'Give them a copy of their own. They get the app, and nothing you saved in it.',
    'Give a copy',
    `/apps/${a!.slug}/copies?tip=friend`,
  ],
  review: (a) => [
    'Show your agent what you mean',
    `Turn on Review mode and a small tab appears in ${a!.name}. Tap it to leave feedback, with a picture of the screen.`,
    'Turn on Review mode',
    `/apps/${a!.slug}?tip=review`,
  ],
};

// Whether this phone has had the card below. A phone has the app or not, whoever is signed in, so the phone remembers.
const PLAY = 'handroll.play-offer';
const offered = () => {
  try {
    return localStorage.getItem(PLAY) === '1';
  } catch {
    return true; // nothing could remember "Not now"
  }
};
const keepOffered = () => {
  try {
    localStorage.setItem(PLAY, '1');
  } catch {}
};

/** Handroll's own Android app, offered once on a phone that does not have it, when Home has no tip to show. */
export function PlayCard({ href, done }: { href: string; done: () => void }) {
  useInstall(); // redraws once Chrome says that Handroll is installed
  if (!href || offered() || phoneHere() !== 'Android') return null;
  return (
    <section class="card" aria-labelledby="play">
      <h2 id="play">Put Handroll on your phone</h2>
      <p>Your apps, and anything waiting for your yes, one tap from your home screen.</p>
      <div class="row">
        <a class="button" href={href} onClick={keepOffered}>
          Open Google Play
        </a>
        <button type="button" class="link" onClick={() => (keepOffered(), done())}>
          Not now
        </button>
      </div>
    </section>
  );
}

const answerTip = (tip: Tip, answer: TipAnswer, init?: RequestInit) => send(api.tip.answer.$post({ json: { tip, answer } }, { init }));

/**
 * The tip Home was told of, in place of the week-one question. "Not now" takes the card away (`done`); if that fails,
 * the card says so. Settings has the switch that ends tips.
 */
export function TipCard({ tip, done }: { tip: TipView; done: () => void }) {
  const act = useAction();
  const [heading, says, button, to] = CARDS[tip.tip](tip.app, tip.agent);
  const notNow = () =>
    act.run(async () => {
      await answerTip(tip.tip, 'not_now');
      done();
    });
  return (
    <section class="card" aria-labelledby="tip">
      <h2 id="tip">{heading}</h2>
      <p>{says}</p>
      <div class="row">
        {tip.tip === 'install' ? (
          // The install page is another host, where nothing counts the tap: it is sent as the page goes, and a failure holds nothing up.
          <a class="button" href={to} onClick={() => void answerTip('install', 'tapped', { keepalive: true }).catch(() => {})}>
            {button}
          </a>
        ) : (
          <Link to={to} class="button">
            {button}
          </Link>
        )}
        <button type="button" class="link" disabled={act.busy} onClick={notNow}>
          Not now
        </button>
      </div>
      <Problem>{act.error}</Problem>
    </section>
  );
}
