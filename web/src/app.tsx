import { useEffect, useState } from 'preact/hooks';
import type { ApprovalView, SignupDoor, Tip } from '../../src/contract';
import { SIGNED_OUT, api, get, send, type Me } from './api';
import { Join, PickUsername, Recover } from './account';
import { Activity } from './activity';
import { Copies } from './app-copy';
import { Devices } from './app-devices';
import { History } from './app-history';
import { Inside } from './app-inside';
import { People } from './app-people';
import { Report } from './app-report';
import { AppPage, Apps, Trash } from './apps';
import { Approval } from './approval';
import { AcceptCopy } from './copy';
import { Explore, IdeaPage } from './explore';
import { Mark } from './mark';
import { Builders, Passkeys, Services, Settings } from './settings';
import { Data, Feedback } from './settings-data';
import { Preferences } from './settings-preferences';
import { SignIn } from './signin';
import { pushAvailable } from './native';
import { tellPush } from './push';
import { Back, go, Heading, Link, Loading, NotFound, openedFrom, Problem, turns, useBeside, useLoad, usePath } from './ui';

/**
 * Signed out, the session still says what this Handroll offers: its two texts (`policies`), the reviewer's sign-in
 * (`review`), and joining without an invite (`signup`, with the browser check's `siteKey` while it is open).
 */
type Session =
  | { state: 'loading' }
  | { state: 'failed'; message: string; arrive: string | null }
  | { state: 'out'; firstRun: boolean; policies: boolean; review: boolean; signup: SignupDoor; siteKey: string }
  | { state: 'in'; me: Me };

// Three tabs. Activity lives in each app's page and in Settings, the technical parts behind "For builders".
const TABS = [
  { to: '/', label: 'Apps', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { to: '/explore', label: 'Explore', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z' },
  { to: '/settings', label: 'Settings', icon: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4' },
];

// The Android app opens `/signin?source=twa`. That is remembered for this visit, for the parts of the page that differ
// inside it, and taken out of the address.
const start = new URL(location.href);
if (start.searchParams.get('source') === 'twa') {
  try {
    sessionStorage.setItem('handroll:twa', '1');
  } catch {}
  start.searchParams.delete('source');
  history.replaceState(null, '', start.pathname + start.search + start.hash);
}

// A copy link's code: 128 random bits, as hex.
const COPY_CODE = /^[0-9a-f]{32}$/;
const codeOf = (text: string | null) => (text && COPY_CODE.test(text) ? text : null);

// The owner last seen signed in on this browser: see `load`.
const OWNER = 'handroll:owner';

// The saved Apps screen (web/public/sw.js) goes.
const forgetApps = () => self.caches?.delete('apps').catch(() => {});

// The admin's screen is for one person, so everyone else never downloads it.
function AdminScreen({ me }: { me: Me }) {
  const { data, error } = useLoad(() => import('./admin'));
  if (data) return <data.Admin me={me} />;
  return (
    <>
      <Back to="/settings" name="Settings" />
      <Heading title="Admin" />
      {error ? <Problem>Could not load this screen. Check your connection and try again.</Problem> : <Loading />}
    </>
  );
}

export function App() {
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const path = usePath();
  const [pending, setPending] = useState<ApprovalView[] | null>(); // undefined until the first answer, null when it failed
  // How many apps need their owner. An app counts once, however many reasons it has.
  const [needing, setNeeding] = useState(0);
  // What another app shared to Handroll (manifest share_target), for the ask box on Apps.
  const [shared, setShared] = useState('');

  // `arrive`: where someone who has just made or recovered an account, or picked a username, goes on to: Apps, the
  // copy link they joined from, or the app they asked for in its demo. It stays with a load that failed, for the next try.
  const load = (arrive: string | null = null) =>
    get.me().then(
      async (me) => {
        // The service worker keeps the Apps screen as last seen (web/public/sw.js). A second account can sign in with
        // no signed-out load between, so the saved screen goes whenever the owner is not the one last seen here, before
        // any list is read.
        if (me.signed_in) {
          let last: string | null = null;
          try {
            last = localStorage.getItem(OWNER);
          } catch {}
          if (last !== me.id) {
            await forgetApps();
            try {
              localStorage.setItem(OWNER, me.id);
            } catch {}
          }
        }
        // An app sent the browser to /grant to sign in, and what that address says goes along to /recover and /signin. The
        // server checks it and goes on to the app: this page never works out where that is.
        if (me.signed_in && /^.slug=/.test(location.search)) return location.replace(`/grant${location.search}`);
        // Signing in opens the screen as go() opens any, with focus on its heading. The first load leaves focus where
        // the browser puts it (this is the first render's `load`, so its session is still loading).
        const signingIn = me.signed_in && (arrive !== null || session.state === 'out' || session.state === 'failed');
        // `/signin` is where the landing page sends you; once in, the super app's home is `/`. A share waits at
        // `/share` through sign-in, then its words go to the ask box.
        if (arrive) {
          // Another account may have been signed in here before: its saved Apps screen goes.
          void forgetApps();
          go(arrive, true, signingIn);
        } else if (me.signed_in && location.pathname === '/share') {
          const p = new URLSearchParams(location.search);
          setShared([...new Set([p.get('title'), p.get('text'), p.get('url')])].filter(Boolean).join('\n'));
          go('/', true, signingIn, true); // in the page: a load would drop the shared words
        } else if (me.signed_in && location.pathname === '/signin') go('/', true, signingIn);
        else if (signingIn) go(location.pathname + location.search + location.hash, true);
        // The service worker keeps the Apps screen as last seen (web/public/sw.js). However the session ended, the
        // next person to sign in on this device must not be shown it.
        if (!me.signed_in) void forgetApps();
        setSession(
          me.signed_in
            ? { state: 'in', me }
            : { state: 'out', firstRun: me.first_run, policies: me.policies, review: me.review, signup: me.signup, siteKey: me.turnstile_site_key },
        );
      },
      // Whether anyone is signed in is not known, so nobody is asked to sign in.
      (e) => setSession({ state: 'failed', message: e.message, arrive }),
    );
  useEffect(() => {
    void load();
    const signedOut = () => void load();
    addEventListener(SIGNED_OUT, signedOut);
    return () => removeEventListener(SIGNED_OUT, signedOut);
  }, []);
  const [pendingInTurn] = useState(turns);
  const [appsInTurn] = useState(turns);
  const countApps = () =>
    get.apps().then(
      appsInTurn((apps) => setNeeding(apps.filter((a) => a.attention.length).length)),
      () => {},
    );
  // Counts again what waits for the owner. The screens call it after a change that can settle something.
  const recount = () => Promise.all([get.pending().then(pendingInTurn(setPending), () => setPending((known) => known ?? null)), countApps()]);
  useBeside(() => session.state === 'in' && recount());
  // A decision can settle what an app needs as well as the approval, so the apps are counted again with it.
  const decided = (list: ApprovalView[]) => {
    pendingInTurn(setPending)(list);
    void countApps();
  };
  // Inside the iOS app, a registration for notifications left from an earlier session is removed once per load. A browser
  // with notifications on tells the server again, under this session.
  useEffect(() => {
    if (session.state !== 'in') return;
    if (pushAvailable()) void (async () => (await import('./native-push')).tidyPush())().catch(() => {});
    else void tellPush();
  }, [session.state]);
  useEffect(() => {
    if (session.state === 'in') void recount();
    if (path !== '/') setShared('');
  }, [session.state, path]);

  // An address with `?tip=<tip>` is a tap on a card or a notification, and is counted here, once, whichever it came
  // by. The address is then made plain, so a reload counts nothing. Signed out, it keeps the tip through sign-in. A
  // refusal means it was answered already, or is no tip: the server checks the name.
  useEffect(() => {
    const url = new URL(location.href);
    const tip = url.searchParams.get('tip');
    if (session.state !== 'in' || !tip) return;
    url.searchParams.delete('tip');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    void send(api.tip.answer.$post({ json: { tip: tip as Tip, answer: 'tapped' } })).catch(() => {});
  }, [session.state, path]);

  // What waits for the owner: approvals, and apps that need attention. The home screen icon shows the count too, where
  // the browser supports it.
  const waiting = session.state === 'in' ? (pending?.length ?? 0) + needing : 0;
  useEffect(() => void (waiting ? navigator.setAppBadge?.(waiting) : navigator.clearAppBadge?.())?.catch(() => {}), [waiting]);

  const [pathname, search] = path.split('?');
  const parts = pathname.split('/').filter(Boolean);
  const n = parts.length;
  const params = new URLSearchParams(search);
  const onApproval = parts[0] === 'approvals' && n === 2;
  const onServices = parts[0] === 'settings' && (n === 2 ? parts[1] === 'services' : n === 1 && (params.has('connected') || params.has('connection')));

  const explore = parts[0] === 'explore';

  // Each screen names the browser's tab through its heading (Heading in ui.tsx); while loading, the tab says Handroll.
  if (session.state === 'loading')
    return (
      <main id="main" tabIndex={-1}>
        <Loading at={!n || (explore && n === 1) ? 'home' : parts[0] === 'apps' && n === 2 ? 'app' : undefined} />
      </main>
    );
  if (session.state === 'failed')
    return (
      <main id="main" tabIndex={-1}>
        <Heading title="Handroll did not load" />
        <Problem>{session.message}</Problem>
        <button class="action" onClick={() => void load(session.arrive)}>
          Try again
        </button>
      </main>
    );
  const copied = parts[0] === 'join' ? codeOf(params.get('copy')) : null;
  // A demo's "Make an account without one" leads here with the name of the app, whose page in Explore adds it.
  const asked = parts[0] === 'join' && /^[a-z0-9]+$/.exec(params.get('demo') ?? '')?.[0];
  const arrive = () => void load(copied ? `/copy/${copied}` : asked ? `/explore/${asked}` : '/');
  if (session.state === 'in' && !session.me.username) return <PickUsername onDone={arrive} />;
  // Joining and recovering stand alone, signed in or out: they stay up until the recovery code has been read.
  if (parts[0] === 'join' && n === 2)
    return <Join invite={parts[1]} policies={session.state === 'in' ? session.me.policies : session.policies} onDone={arrive} />;
  if (parts[0] === 'join' && n === 1 && session.state === 'out')
    return <Join door={session.signup} siteKey={session.siteKey} policies={session.policies} onDone={arrive} />;
  if (parts[0] === 'recover' && n === 1) return <Recover invite={params.get('invite')} onDone={arrive} />;
  // Explore also works signed out, so the Android app has something to try before signing in.
  if (session.state === 'out' && !explore)
    return (
      <SignIn
        firstRun={session.firstRun}
        review={session.review}
        signup={session.signup}
        copy={parts[0] === 'copy' && n === 2 ? codeOf(parts[1]) : null}
        opens={pathname === '/grant' && params.get('slug')}
        onDone={() => void load()}
      />
    );
  const me = session.state === 'in' && session.me;

  // History opened from an app's page stays under Apps; opened from Settings or by its address, it is under Settings.
  // Choosing another app in its Show list keeps the tab it had (go() keeps where the screen was opened from).
  const current = explore
    ? '/explore'
    : parts[0] === 'admin' || (parts[0] === 'settings' && !(parts[1] === 'history' && openedFrom().startsWith('/apps/')))
      ? '/settings'
      : '/';
  // A screen opens at its whole address only; any other address is not found. An app's page and the screens under it
  // start afresh for each app, so going from one app to another (Make a copy) never shows, names or focuses the app
  // left behind while the next one loads.
  const screen = explore ? (
    n === 1 ? (
      <Explore me={me || null} />
    ) : n === 2 ? (
      <IdeaPage slug={parts[1]} me={me || null} />
    ) : (
      <NotFound to="/explore" name="Explore" />
    )
  ) : !me ? null : parts[0] === 'admin' && n === 1 && me.admin ? (
    <AdminScreen me={me} />
  ) : onApproval ? (
    <Approval id={parts[1]} me={me} pending={pending ?? []} onPending={decided} />
  ) : parts[0] === 'apps' && n === 3 && parts[2] === 'trash' ? (
    <Trash key={parts[1]} slug={parts[1]} />
  ) : parts[0] === 'apps' && n === 3 && parts[2] === 'history' ? (
    <History key={parts[1]} slug={parts[1]} onChange={recount} />
  ) : parts[0] === 'apps' && n === 3 && parts[2] === 'copies' ? (
    <Copies key={parts[1]} slug={parts[1]} />
  ) : parts[0] === 'apps' && n === 3 && parts[2] === 'devices' ? (
    <Devices key={parts[1]} slug={parts[1]} />
  ) : parts[0] === 'apps' && n === 3 && parts[2] === 'inside' ? (
    <Inside key={parts[1]} slug={parts[1]} onChange={recount} />
  ) : parts[0] === 'apps' && n === 3 && parts[2] === 'people' ? (
    <People key={parts[1]} slug={parts[1]} me={me} />
  ) : parts[0] === 'apps' && n === 3 && parts[2] === 'report' ? (
    <Report key={parts[1]} slug={parts[1]} />
  ) : parts[0] === 'apps' && n === 2 ? (
    <AppPage key={parts[1]} slug={parts[1]} onChange={recount} />
  ) : parts[0] === 'copy' && n === 2 ? (
    <AcceptCopy key={parts[1]} code={parts[1]} />
  ) : parts[0] === 'settings' && n === 2 && parts[1] === 'passkeys' ? (
    <Passkeys />
  ) : parts[0] === 'settings' && n === 2 && parts[1] === 'data' ? (
    <Data />
  ) : parts[0] === 'settings' && n === 2 && parts[1] === 'feedback' ? (
    <Feedback />
  ) : parts[0] === 'settings' && n === 2 && parts[1] === 'history' ? (
    <Activity app={params.get('app')} />
  ) : parts[0] === 'settings' && n === 2 && parts[1] === 'builders' ? (
    <Builders me={me} />
  ) : parts[0] === 'settings' && n === 2 && parts[1] === 'preferences' ? (
    <Preferences />
  ) : onServices ? (
    <Services onChange={recount} />
  ) : parts[0] === 'settings' && n === 1 ? (
    <Settings me={me} onSignOut={() => void load()} onPlan={() => load()} />
  ) : n === 0 ? (
    <Apps me={me} pending={pending} ask={shared} />
  ) : (
    <NotFound />
  );

  return (
    <>
      <a href="#main" class="skip">
        Skip to main content
      </a>
      <header class="bar">
        <Link to="/" class="brand" aria-label="Handroll, your apps">
          <Mark />
          Handroll
        </Link>
      </header>
      {me && !onApproval && (
        <nav aria-label="Main" class="tabs">
          {TABS.map((t) => (
            <Link key={t.to} to={t.to} aria-current={current === t.to ? 'page' : undefined}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={t.icon} />
              </svg>
              <span class="label">{t.label}</span>
              {t.to === '/' && waiting > 0 && (
                <span class="badge" role="img" aria-label={`${waiting} waiting for you`}>
                  {waiting}
                </span>
              )}
            </Link>
          ))}
        </nav>
      )}
      <main id="main" tabIndex={-1} class={onApproval ? 'solo' : undefined}>
        {screen}
      </main>
    </>
  );
}
