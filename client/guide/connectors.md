# Connectors: reaching another service

A **connector** is a script's way to one outside service: a weather API, the user's fitness data, a webhook. Without a `hosts` grant a script has no network at all. Once the user grants it **hosts**, `fetch` in the script reaches those hosts and nothing else. A page of the app still cannot: a page that wants outside data reads a record the script wrote.

**Keys.** A service that needs an API key or token gets it from a **connector key**, which only the user can save, in Handroll under Settings, "Keys & connected services", confirmed with their passkey. You never see it, and neither does the script: Handroll adds it to each request on the way out.

- `list_connector_keys` shows what there is: `{"keys": [{name, host, header, scheme, created, last_used, connection?}], "redirect_url"}`. Never the key itself. An entry with `connection` is a connection (below).
- When the key you need is not there, ask the user to add it, and tell them exactly what to type: **what to call it** (a short name, like `Garmin`), **the service's address** (the host only, like `api.garmin.com`) and where on the service's site they get the key. Most services take it as `Authorization: Bearer <key>`, which is what Handroll sends by default. For any other form give them the two "Advanced" fields as well: the header name (`x-api-key`) and the word before the key (`Token`, or empty for the key alone). The header must be one a service takes a key in: Handroll refuses `host`, `cookie`, `content-type`, `user-agent` and other headers that shape the request itself, and any name that starts `cf-`, `x-forwarded-`, `sec-` or `proxy-`.
- A key is bound to the one address it was saved for and is never sent anywhere else. Saving the same name again replaces it. If the user removes it, the grants stay and every request that needs it is refused until they save a key with that name for that address again.
- **Never ask the user to paste a key to you, and never put one in `script.js`, another file, a record or a log.** Files and records are readable by the app's pages and by every agent.

**Connections.** Some services give no key to paste: the user signs in to the service and allows access (OAuth), and the service hands out a short-lived access token that has to be renewed. For those the user sets up a **connection**, in the same place, under "Connect a service". Handroll runs the sign-in, keeps the tokens, renews the access token before it runs out, and sends it as `Authorization: Bearer <token>`. **A script uses a connection exactly like a key:** `secret` names it, and the script sends its request without credentials.

- Only the user can connect a service, with their passkey and their own sign-in to the service. You cannot start it, and you never see a token, the client secret or the code.
- **What to tell the user.** They first register an app on the service's developer page (search for the service's "developer" or "API" settings), and give it this **redirect URL** (some call it a callback URL): the `redirect_url` that `list_connector_keys` returns, exactly as it is. Then, in Handroll, they type:
  - **what to call it** (a short name, like `Strava`) and **where your apps will reach it** (the API host your script will fetch, like `www.strava.com`);
  - from the developer page: the **authorization URL**, the **token URL**, the **client ID**, the **client secret** (left empty if the service gave none) and the **scopes** your script needs, separated by spaces. Give them the two URLs and the scopes yourself, from the service's API documentation; the client ID and secret only they can see. Both URLs must be `https://` addresses of the service.
  - Under "Advanced": how the client secret is sent to the token URL. Handroll sends it in the form by default (`client_secret_post`); pick "In a header" (`client_secret_basic`) only if the service's documentation says Basic authentication.
  - A service that needs something extra on the sign-in address (Google's `access_type=offline&prompt=consent`, to be given a token that can be renewed) takes it as a query on the authorization URL.
- An entry of `list_connector_keys` with `"connection": {scopes, connected, expires, refreshed}` is a connection. `"connected": false` means the service stopped accepting it (the user took access away, or it lapsed): requests that need it are refused, the user has been notified, and only they can fix it, with "Reconnect" in Settings. A grant that names a connection in that state is refused when you send it.
- The service must answer its token URL the standard way: JSON with `access_token` and `"token_type": "Bearer"`. A service that answers otherwise cannot be connected; say so to the user rather than work around it.

**A key traded for a token.** Some services take a pasted key only once: the key buys a token that lasts a while, and every other request carries that token. Their documentation says the key "is exchanged for" or "buys" an access token, or names an address to send the key to first. For those, the user saves the key as usual and the grant adds **`token_path`**: the path on the same host where the key is traded. Handroll then sends the key there and nowhere else (a `POST` with no body, the key in its header exactly as saved), keeps the token it gets back, and sends each of the script's requests with `Authorization: Bearer <token>` in place of any `Authorization` the script set. Neither you nor the script ever sees the key or the token.

- **Garmin's Personal API** works this way. The user saves the key with **what to call it** `Garmin`, **the service's address** `personal.connectapi.garmin.com`, and under "Advanced" the word `ApiKey` before the key (header `authorization`, as by default). The grant:

```json token_grant
{
  "schedule": {"cron": "0 6 * * *", "tz": "Europe/London"},
  "records": {"day": "write"},
  "hosts": [
    {"host": "personal.connectapi.garmin.com", "secret": "Garmin", "token_path": "/personalapitoken-service/personal-api/personal-api-key/token"}
  ]
}
```

  The approval page reads "It can contact personal.connectapi.garmin.com (read only), trading the Garmin key you saved for a short-lived token there".
- The token address may answer the token as JSON (`access_token`, `accessToken` or `token`, or a JSON string) or as plain text. Handroll keeps it until it runs out (the token's own `exp` when it is a JWT, else `expires_in` or `expiresIn`, else 15 minutes) and buys a new one a minute before. If the service answers **401** to a token Handroll kept, Handroll buys a new one and sends the request once more, once.
- **When the trade fails** the request is not sent, and the script gets Handroll's answer, not the service's: **403** "Handroll: the key "Garmin" was refused by "personal.connectapi.garmin.com" when Handroll traded it for a token, …" when the service turns the key down (the user should check the key and save it again), or **502** "Handroll: the address where the key "Garmin" is traded for a token on "personal.connectapi.garmin.com" could not be reached, or did not answer with a token, …" for anything else, a redirect included. No token is kept. For the next minute every request to that host gets the same answer without Handroll trying the key again; after that, the next request tries again. A key saved again is tried at once.
- **The token address is Handroll's.** A `fetch` to the `token_path` itself, in any spelling, or to a path under it, is refused with a 403: only Handroll sends the key there.
- `token_path` is only for a key the user pasted, never a connection (Handroll already renews those). Saving the key again, removing it, or changing `token_path` means the next request buys a new token.

**The grant.** `hosts` in `script_grants`, beside the other grants and under the same rules (the full set every time; adding needs approval; removing applies at once):

```json connector_grants
{
  "schedule": {"cron": "0 * * * *", "tz": "UTC"},
  "records": {"reading": "write"},
  "hosts": [
    {"host": "api.example.com", "methods": ["GET", "POST"], "secret": "Example"},
    {"host": "api.open-meteo.com"}
  ]
}
```

| Field | |
|---|---|
| `host` | the exact lowercase name, two labels or more: no `https://`, port, path, wildcard or IP address (however it is written: `127.1` and `0x7f.0.0.1` are addresses too); not `localhost` or a private name; not a Handroll address. A name with letters outside ASCII goes in its `xn--` form (`xn--mnchen-3ya.de`), and that is how the user is shown it. A subdomain is another host: `example.com` does not cover `api.example.com` |
| `methods` | a list from `GET`, `POST`, `PUT`, `PATCH`, `DELETE`. Left out, it is `GET` alone |
| `secret` | the `name` of a connector key or connection the user set up **for this same host**. A name with no key, a key saved for another host, or a connection the service has stopped accepting, is refused when you send the grants (`invalid`, field `script_grants.hosts`), so the key comes first. Leave it out for a service that needs no key |
| `token_path` | only with a `secret` that is a pasted key: the path on this same host where the key is traded for a token (above). It starts with `/` and has at most 200 characters, and no host, query, `#`, `%`, `\`, `//`, `.` or `..` part. Leave it out for a service that takes the key on every request |

At most 10 hosts, each named once. A host that is new, a method new to a host, a key on a host that had none (or a different key), and a `token_path` set, changed or taken away each need the user's approval. On the approval page the set above reads, after the sentences for the other grants:

- "It can contact api.example.com (read and send), using the Example key you saved"
- "It can contact api.open-meteo.com (read only)"

A host that uses a connection reads "…, using the Strava connection you set up".

`GET` is "read"; `POST`, `PUT` and `PATCH` are "send"; `DELETE` is "delete": "(send only)", "(read, send and delete)". Ask for the methods the script uses and no more.

**`fetch` in a script** is the standard one, and every request passes these checks in order. The first that fails answers **403** with a plain-text body that starts `Handroll: ` and says what was refused. It is an ordinary response, not a throw, so check `response.status` (or `response.ok`) every time and log `await response.text()` when it is not what you expect.

1. `https:` only, with no port. A user or password in the URL (`https://user:pw@…`) never leaves: it is dropped before the request is checked, so the request goes out without it and without any `Authorization` made from it (and is refused if one ever reaches the check). Do not put credentials in a URL; a service that needs them gets a connector key.
2. The hostname is exactly a granted `host`: "Handroll: this script is not allowed to contact "evil.example.net"".
3. The method is one that host was granted. `HEAD` and `OPTIONS` cannot be granted, so they are always refused. No websockets or other upgrades: a request with an `Upgrade` header is refused.
4. The body is at most 1,000,000 bytes.
5. When the host names a `secret`: the key is still saved for that host, and a connection is still accepted by its service and could be renewed when it needed to be.

- **The key is added for you.** With a `secret`, Handroll sets the key's header on each request and removes any `Authorization` header (and any header of the key's own name) that the script set. Send the request without credentials.
- **Some headers are never passed on:** `Host`, `Content-Length` (set again from the body), `Forwarded`, every `X-Forwarded-…`, `X-Real-IP`, `True-Client-IP`, `CF-Connecting-IP`, `CF-Worker`, and the method-override headers (`X-HTTP-Method-Override`, `X-HTTP-Method`, `X-Method-Override`). The rest go as you set them. A `#fragment` on the URL is dropped.
- **Redirects are not followed.** A redirect comes back as the 3xx it is, with its `Location`; following it is a new `fetch` through the same checks, so it works only when it stays on a granted host.
- A host that cannot be reached answers **502**, "Handroll: … could not be reached".
- The answer comes back as the service sent it: status, headers and body. There is no limit on its size, but the run still has its 25 seconds, so ask for little.
- With no `hosts` grant at all, `fetch` throws.
- `fetch` is the only way out: a script cannot open a raw socket, with or without hosts.

**Limits.** Each `fetch`, allowed or refused, is one of the run's 50 calls and requests (see Limits), and all of them share the run's 25 seconds: do not wait on a slow service in a loop. A trade of a key for a token is Handroll's own request, made for the script's `fetch`: it is not one of the 50, but its time is part of the 25 seconds.

**Testing.**

- **A dry run sends `GET` only.** `dry_run_script` refuses every other method with a 403 ("a dry run only sends GET"), because a `POST` would change something outside that no undo reaches. So test reads in a dry run, and writes to a service in a real run.
- **A trial reaches only hosts the user approved.** In a dry run with `script_grants` (a set the user has not approved), a request is sent only when the grants the user already approved hold its host, with `GET`. A request to any other host is refused with a 403 ("…was not sent, because the owner has not approved that host for this script"): to test it, ask for the host with `change_script_grants`, then dry-run again.
- **A trial never gets a key.** In a trial, a request to a host that names a `secret` is refused with a 403 ("a trial run with grants the owner has not approved never uses a key"), even when the host is approved. To test with the key: get the grants approved, then dry-run without `script_grants`: that run sends the key, on `GET`. A trial never trades a key for a token either. A dry run with the approved grants does: the trade is Handroll's own `POST`, which changes nothing the user can see, so it is allowed while the script's own requests stay `GET` only.

**What the user sees.** Every request the script makes or tries is recorded (when, the method, the host and the path, whether it was allowed and the service's status; never the query string, headers or body) and listed under Inside the app in Handroll, under "What it contacted lately". A refused request is on that list too, and so is each trade of a key for a token, as a `POST` to its `token_path`.

```js connector-example.js
// Recipes-style sketch: once an hour, keep one `reading` record with the temperature outside.
export async function scheduled(ctx) {
  const response = await fetch('https://api.open-meteo.com/v1/forecast?latitude=51.5&longitude=-0.1&current=temperature_2m');
  if (!response.ok) throw new Error(`weather: ${response.status} ${(await response.text()).slice(0, 200)}`); // a 403 from Handroll says why here
  const { current } = await response.json();
  const [found] = (await ctx.records.list({ kind: 'reading' })).records;
  await ctx.records.put({ records: [{ kind: 'reading', data: { celsius: current.temperature_2m }, ...(found && { id: found.id, version: found.version }) }] });
  return `${current.temperature_2m} °C`;
}
```
