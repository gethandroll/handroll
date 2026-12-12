import { api, send } from './api';
import { androidApp } from './install';
import { Failed, Loading, Problem, useAction, useLoad } from './ui';

/**
 * Where the browser goes to install an app. Inside the Android app, other sites open in an in-app browser, which
 * never offers an install, so the app's own activity opens the page in the person's default browser instead.
 */
const installPage = (url: string) => {
  const app = androidApp();
  return app ? `intent://open?url=${encodeURIComponent(url)}#Intent;scheme=handroll;package=${app};S.browser_fallback_url=${encodeURIComponent(url)};end` : url;
};

/** The example apps a person can add in one tap: each is made, published, and opened on its install page. */
export function Gallery({ title = 'Or start from an example' }: { title?: string }) {
  const { data, error } = useLoad(() => send(api.examples.$get()).then((r) => r.examples));
  const add = useAction();
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const install = (name: string) =>
    add.run(async () => {
      const { install_url } = await send(api.examples[':name'].install.$post({ param: { name } }));
      location.assign(installPage(install_url));
    });
  return (
    <section aria-labelledby="gallery">
      <h2 id="gallery">{title}</h2>
      <ul class="cards">
        {data.map((e) => (
          <li key={e.name}>
            <div>
              <strong>{e.title}</strong>
              <p class="muted">{e.about}</p>
            </div>
            <button type="button" class="plain" disabled={add.busy} aria-label={`Add ${e.title}`} onClick={() => install(e.name)}>
              Add
            </button>
          </li>
        ))}
      </ul>
      <Problem>{add.error}</Problem>
    </section>
  );
}
