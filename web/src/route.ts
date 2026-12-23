// What `api` (./api.ts) runs on. Its types are those of Hono's own typed client, `hc`; the code is this, about 1.5 kB less
// gzipped (`pnpm size`), because no route here takes the forms, cookies, headers and sockets that client also sends.

export const JSON_BODY = { 'content-type': 'application/json' };

type Input = { param?: Record<string, string>; query?: Record<string, string | undefined>; json?: unknown };

/**
 * The route a chain of names stands for, requested with `send`: `route(fetch, '/s').apps[':id'].undo.$post({ param, json })`
 * is POST /s/apps/<id>/undo. A `param` goes into the path as it is given.
 */
export const route = (send: (path: string, init: RequestInit) => Promise<Response>, path: string): any =>
  new Proxy(() => {}, {
    get: (_, key: string) => route(send, `${path}/${key}`),
    apply(_, _this, [{ param = {}, query = {}, json } = {}, { init } = {}]: [Input?, { init?: RequestInit }?]) {
      const [to, method] = path.split('/$');
      const search = new URLSearchParams(Object.entries(query).filter((q): q is [string, string] => q[1] !== undefined)).toString();
      return send(to.replace(/:(\w+)/g, (_, name) => param[name]) + (search && `?${search}`), {
        method: method.toUpperCase(),
        ...(json !== undefined && { headers: JSON_BODY, body: JSON.stringify(json) }),
        ...init,
      });
    },
  });
