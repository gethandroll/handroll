# Connectors: reaching another service

A **connector** is a script's way to one outside service. Without a `hosts` grant a script has no network; with one, `fetch` reaches those hosts only. A page cannot: it reads a record the script wrote.

**Keys.** A service that needs an API key gets it from a **connector key**, which only the user can save, under Settings, "Keys & connected services". Neither you nor the script sees it: Handroll adds it to each request on the way out.

- `list_connector_keys` shows what there is, never a key, and the `redirect_url` for connections. An entry with `connection` is a connection (below).
- When the key you need is not there, tell the user what to type: **a name** (like `Garmin`), **the service's address** (the host only, like `api.garmin.com`) and where on the service's site they get the key. It goes out as `Authorization: Bearer <key>` by default. For another form give them the two "Advanced" fields: the header name (`x-api-key`) and the word before the key (`Token`, or empty). The header must be one a service takes a key in, not `host`, `cookie`, `content-type` and the like.
- A key goes only to its address. Saving a name again replaces it. If the user removes it, the grants stay and requests needing it are refused until one is saved again.
- **Never ask the user to paste a key to you, and never put one in `script.js`, another file, a record or a log.** Pages and every agent can read them.

**Connections.** Some services give no key to paste: the user signs in and allows access (OAuth) and the service hands out a short-lived token. For those the user sets up a **connection**, under "Connect a service". Handroll renews the token and sends `Authorization: Bearer <token>`. **A script uses a connection exactly like a key:** `secret` names it, and the script sends its request without credentials.

- Only the user can connect a service; you never see a token or its secret.
- **What to tell the user.** They first register an app on the service's developer page and give it the **redirect URL**: the `redirect_url` that `list_connector_keys` returns, exactly. Then, in Handroll, they type:
  - **a name** (like `Strava`) and **where your apps will reach it** (the API host your script fetches, like `www.strava.com`);
  - the **authorization URL**, the **token URL** (both `https://` addresses of the service), the **client ID**, the **client secret** (empty if the service gave none) and the **scopes**, separated by spaces. Give them the URLs and scopes yourself, from the API documentation; only they have the ID and secret.
  - Under "Advanced": the client secret goes in the form by default (`client_secret_post`); "In a header" (`client_secret_basic`) only if the documentation says Basic authentication.
  - Something extra on the sign-in address (Google's `access_type=offline&prompt=consent`, for a renewable token) goes as a query on the authorization URL.
- `"connected": false`: the service stopped accepting it, and requests needing it are refused until the user taps "Reconnect" in Settings.
- The token URL must answer with JSON holding `access_token` and `"token_type": "Bearer"`. A service that answers otherwise cannot be connected; say so.

**A key traded for a token.** Some services take a pasted key only once: it buys a token, which every other request carries. The documentation says the key "is exchanged for" a token. The user saves the key as usual; the grant adds **`token_path`**: the path on the same host where the key is traded. Handroll sends the key there and nowhere else (a `POST`, no body, the key in its header as saved) and sends each request with `Authorization: Bearer <token>` in place of any the script set. Neither you nor the script sees either. Not for a connection.

**Garmin's Personal API** works this way. The user saves the key as `Garmin` for `personal.connectapi.garmin.com`, with the word `ApiKey` before it ("Advanced"). The grant:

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

- Handroll buys a new token before the old one runs out, or after a **401** to it, and retries once.
- **When the trade fails** the request is not sent: the script gets a **403** if the service turns the key down (the user saves it again), else a **502**. That answer repeats for a minute; a key saved again is tried at once.
- A `fetch` to or under the `token_path` is refused with a 403: only Handroll sends the key there.

**The grant.** `hosts` in `script_grants`, under the same rules as the other grants (the full set every time):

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

- A subdomain is another host: `example.com` does not cover `api.example.com`. A name outside ASCII goes in its `xn--` form, as the user sees it. An IP address is refused however it is spelled.
- A `secret` must name a key or connection saved **for this host**, or the grant is refused (`invalid`, field `script_grants.hosts`): the key comes first.

The approval page reads the set above, after the other grants' sentences:

- "It can contact api.example.com (read and send), using the Example key you saved"
- "It can contact api.open-meteo.com (read only)"

A connection reads "…, using the Strava connection you set up". `GET` is "read"; `POST`, `PUT` and `PATCH` are "send"; `DELETE` is "delete": "(send only)", "(read, send and delete)".

**`fetch` in a script** is the standard one. A request Handroll refuses is a **403**, not a throw, with a plain-text body starting `Handroll: ` that says what. Check `response.ok`; log `await response.text()` if not. With no `hosts` grant at all, `fetch` throws.

- A request must be `https:`, no port, to exactly a granted host, with a method granted for it. `HEAD`, `OPTIONS` and websocket upgrades cannot be granted. A user and password in the URL are dropped: use a key.
- With a `secret`, Handroll replaces any `Authorization` header (or one of the key's name) the script set.
- **Redirects are not followed:** following a 3xx's `Location` is a new `fetch`, checked again.
- An unreachable host answers **502**; others answer as sent.
- A key-for-token trade is not one of the run's 50 calls; its time counts in the 25 seconds.
- A dry run sends `GET` only, and no key from a draft. It holds a write the grants allow, even before approval: checked, not sent, no key used, shown in `requests`. The script gets 200 and `{}`, or the next of `answers` (`{status, body}`), your guess: only a real run of the published script shows the service's reply, and an outside write has no undo.

**What the user sees.** Each new `script.js` waits for their yes, always. Requests made or tried (never query, headers or body) are listed under Inside the app, "What it contacted lately".

```js connector-example.js
// Once an hour, keep one `reading` record with the temperature outside.
export async function scheduled(ctx) {
  const response = await fetch('https://api.open-meteo.com/v1/forecast?latitude=51.5&longitude=-0.1&current=temperature_2m');
  if (!response.ok) throw new Error(`weather: ${response.status} ${(await response.text()).slice(0, 200)}`);
  const { current } = await response.json();
  const [found] = (await ctx.records.list({ kind: 'reading' })).records;
  await ctx.records.put({ records: [{ kind: 'reading', data: { celsius: current.temperature_2m }, ...(found && { id: found.id, version: found.version }) }] });
  return `${current.temperature_2m} °C`;
}
```
