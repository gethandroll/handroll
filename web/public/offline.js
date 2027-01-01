// Lists the apps on the offline page, from the Apps screen as the service worker last saved it (sw.js). It is read each
// time the page is shown and never written here: when nobody is signed in there is none, and the page only says it is
// offline. An app that is not live has no page to open, so it is left out, as is its Manage link, which needs the server.
void (async () => {
  const saved = await caches.match('/s/apps', { cacheName: 'apps', ignoreVary: true });
  const live = saved ? (await saved.json()).apps.filter((app) => app.live_version !== null) : [];
  if (!live.length) return;
  const section = document.querySelector('section');
  section.querySelector('ul').append(
    ...live.map((app) => {
      const link = Object.assign(document.createElement('a'), { href: app.url });
      const icon = document.createElement('span');
      icon.style.background = app.accent;
      // The browser's own copy, if it still has one; else the app's colour stands alone.
      const img = Object.assign(document.createElement('img'), { alt: '', width: 34, height: 34, onerror: () => img.remove(), src: app.icon_url });
      icon.append(img);
      link.append(icon, app.name);
      const item = document.createElement('li');
      item.append(link);
      return item;
    }),
  );
  section.hidden = false;
})();
