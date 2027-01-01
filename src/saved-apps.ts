// The list of apps kept on a device for its offline page (web/public/sw.js) is one person's. So it is dropped with every
// request that can begin or end a session, by whatever sends the request: the service worker, the super app's one sender
// (web/src/api.ts) and `SENDS` in the Worker's own pages. The pages do it too because one loaded with Shift+Reload goes past
// the worker.
//
// It goes twice: before the request, as the page may be closed before the answer, and after, as until then the browser is
// still the person before, whose list another tab can save.

/** The paths of those requests, whose method is never GET. The service worker, which imports nothing, has the same. */
export const CHANGES_SESSION = /^\/(auth\/|shared\/|s\/(account\/remove$|passkeys\/))/;

/** Script for a page of the Worker's own: `sends` is its `fetch`. */
export const SENDS = `
  const sends = async (path, init) => {
    const forgetApps = async () => { try { if (${CHANGES_SESSION}.test(path)) await caches.delete('apps'); } catch {} };
    await forgetApps();
    try { return await fetch(path, init); } finally { await forgetApps(); }
  };
`;
