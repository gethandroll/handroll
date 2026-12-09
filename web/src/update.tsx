import { useEffect, useState } from 'preact/hooks';
import { noteNewer, overdue } from './build';

// A deploy changes the hashed file names the page links. When the page on the server names different files from the
// ones this tab is running, a newer build is out. The page loads it the next time a screen is opened (go() in ui.tsx),
// so most people never see a prompt. A tab left on one screen for a day after that gets a button to reload, so it
// does not stay on old code for as long as it stays open.

const HOUR = 60 * 60 * 1000;

/** The hashed scripts and stylesheets a page links, as one string. */
export const build = (doc: Document) =>
  [...doc.querySelectorAll('script[src], link[rel=stylesheet]')].map((el) => el.getAttribute('src') ?? el.getAttribute('href')).join(' ');

// `/signin` is always the super app's page; `/` is the landing page for a browser without a session.
async function deployedBuild() {
  const res = await fetch('/signin', { cache: 'no-store' });
  if (!res.ok || !res.headers.get('content-type')?.startsWith('text/html')) return null;
  return build(new DOMParser().parseFromString(await res.text(), 'text/html'));
}

export function UpdateNotice() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD) return; // in dev, Vite reloads the page itself
    const running = build(document);
    // Each time the tab comes back into view, and hourly while it stays there. Once a newer build is known the server
    // is not asked again: only the day is counted.
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      if (overdue(Date.now())) return setLate(true);
      deployedBuild().then(
        (b) => b && b !== running && noteNewer(Date.now()),
        () => {},
      );
    };
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, HOUR);
    return () => {
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, []);
  if (!late) return null;
  return (
    <p class="update">
      <button type="button" onClick={() => location.reload()}>
        Update ready, tap to reload
      </button>
    </p>
  );
}
