// The platform's main module inside the sandbox, as source text. It imports the agent's `script.js`, turns the one
// binding into `ctx`, and reports what the run did. It holds no privilege the script lacks: a script that tampers with
// it can only reach `Capabilities`, which checks everything in the parent. What it returns is therefore read as
// untrusted data (`clean` in runtime.ts).
import { LIMITS } from '../contract';
import { clockShim } from '../preview-run';

export const BINDING = 'HANDROLL';
export const MAIN_MODULE = 'handroll-main.js';
export const SCRIPT_MODULE = 'script.js';
export const CLOCK_MODULE = 'handroll-clock.js';
export const MAX_LOG_LINES = 100;
export const MAX_LOG_CHARS = 500;
export const MAX_RESULT_CHARS = 100_000;
/** The header on `Egress`'s answer to a write a dry run held. It is only for show: `Egress` sends nothing either way. */
export const HELD_HEADER = 'handroll-dry-run';

/** What a script written for the old `ctx.ai.run` is told. Nothing is asked and nothing is counted. */
const AI_RUN_GONE = {
  code: 'bad_request',
  message: 'ctx.ai.run no longer exists: call ctx.ai.decide({ state, questions }), which sorts and decides but writes no text',
};

/**
 * Imported before script.js, so the script's `Date` is the shifted one, and its `fetch` is this one, however early it
 * takes a copy. What is the run's is read at each ask from the async context, `{ clock, held }`: one isolate can serve
 * two runs at once, and outside a run the offset is 0 and nothing is held. `held` is null in a real run.
 *
 * A write that `Egress` answers with the held header was checked as a real one is and not sent: it is kept for the
 * answer, and the script gets a stand-in reply. The body is read before the request is passed on, because a cloned
 * request left the run hanging. Anything else `Egress` answers, a refusal included, goes to the script as it came.
 */
export const CLOCK = `
import { AsyncLocalStorage } from 'node:async_hooks';
export const scope = new AsyncLocalStorage();
${clockShim('(scope.getStore()?.clock ?? 0)')}

const send = globalThis.fetch;
const standIn = (answer) => {
  const status = Number.isInteger(answer?.status) && answer.status >= 200 && answer.status <= 599 ? answer.status : 200;
  const body = [204, 205, 304].includes(status) ? null : JSON.stringify(answer?.body === undefined ? {} : answer.body);
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
};
globalThis.fetch = async function fetch(input, init) {
  const held = scope.getStore()?.held;
  if (!held) return send(input, init);
  const request = new Request(input, init);
  if (request.method === 'GET') return send(request);
  const bytes = request.body ? new Uint8Array(await request.arrayBuffer()) : null;
  const answer = await send(request.url, { method: request.method, headers: request.headers, body: bytes, redirect: request.redirect, signal: request.signal });
  if (answer.headers.get('${HELD_HEADER}') !== 'held') return answer;
  await answer.body?.cancel().catch(() => {});
  if (held.requests.length < ${LIMITS.script_subrequests})
    held.requests.push({
      method: request.method,
      url: request.url,
      content_type: request.headers.get('content-type'),
      body: bytes ? new TextDecoder().decode(bytes.subarray(0, ${LIMITS.held_body_chars * 4})).slice(0, ${LIMITS.held_body_chars}) : '',
    });
  return standIn(held.answers.shift());
};
`;

export const WRAPPER = `
import { WorkerEntrypoint } from 'cloudflare:workers';
import { AsyncLocalStorage } from 'node:async_hooks';
import { scope } from './${CLOCK_MODULE}';
import * as script from './${SCRIPT_MODULE}';

// One isolate can serve two runs at once, so console output finds its run through the async context.
const runs = new AsyncLocalStorage();
const text = (x) => {
  if (typeof x === 'string') return x;
  if (x instanceof Error) return String(x.stack || x);
  try { return JSON.stringify(x) ?? String(x); } catch { return String(x); }
};
const line = (...parts) => {
  const run = runs.getStore();
  if (run && run.logs.length < ${MAX_LOG_LINES}) run.logs.push(parts.map(text).join(' ').slice(0, ${MAX_LOG_CHARS}));
};
for (const level of ['log', 'info', 'warn', 'error', 'debug']) console[level] = line;

// A refusal crosses RPC as a value and becomes a throw here, inside the sandbox, where the script can catch it.
class HandrollError extends Error {
  constructor(error) { super(error.message); Object.assign(this, error); this.name = 'HandrollError'; }
}

export default class extends WorkerEntrypoint {
  async run({ runId, handler, trigger, now, clock, answers }) {
    const caps = this.env.${BINDING};
    const run = { logs: [], writes: [], notifications: [], requests: [], usage: { calls: 0, writes: 0, notifications: 0 } };
    const held = answers ? { requests: run.requests, answers: [...answers] } : null;
    const call = (method) => async (input) => {
      run.usage.calls++;
      const reply = await caps[method](runId, input, clock);
      if (reply.error) throw new HandrollError(reply.error);
      run.usage.writes += reply.wrote ?? 0;
      run.usage.notifications += reply.notified ?? 0;
      if (reply.write) run.writes.push(reply.write);
      if (reply.notification) run.notifications.push(reply.notification);
      return reply.value;
    };
    const ctx = {
      records: { list: call('list'), get: call('get'), search: call('search'), put: call('put'), remove: call('remove') },
      notify: call('notify'),
      ai: { decide: call('ai'), run: async () => { throw new HandrollError(${JSON.stringify(AI_RUN_GONE)}); } },
      log: line,
      now,
      trigger,
    };
    return scope.run({ clock, held }, () => runs.run(run, async () => {
      const fn = script[handler];
      if (typeof fn !== 'function') return { ok: false, result: null, error: 'script.js does not export a function named ' + handler, ...run };
      let returned;
      try {
        returned = handler === 'onRecord' ? await fn(trigger.events, ctx) : await fn(ctx);
      } catch (e) {
        return { ok: false, result: null, error: text(e), ...run };
      }
      let result = null;
      try {
        const json = JSON.stringify(returned);
        if (json !== undefined && json.length <= ${MAX_RESULT_CHARS}) result = JSON.parse(json);
        else if (json !== undefined) line('The result was left out: it is over ${MAX_RESULT_CHARS} characters of JSON.');
      } catch {}
      return { ok: true, result, error: null, ...run };
    }));
  }
}
`;
