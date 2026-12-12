# AI

With the `ai` grant (`script_grants: {"ai": true}`, which the user approves as "It can use AI (at most 50 requests a day)") a script can ask a language model a question: to sort, label, summarise or pull fields out of text that code cannot parse. There is no AI in the page; a page that wants an answer reads a record the script wrote.

```js
const { response } = await ctx.ai.run(model, input);
```

Unlike the other calls it takes **two arguments**.

- **`model`**: `"@cf/meta/llama-3.3-70b-instruct-fp8-fast"`. It is the only one; any other name is a `bad_request`.
- **`input`**: an object with exactly these fields, and nothing else (no tools, no streaming; an unknown field is a `bad_request`):

| Field | |
|---|---|
| `messages` | `[{role, content}]`, at least one; `role` is `"system"`, `"user"` or `"assistant"` and `content` is a string. Give **either** `messages` or `prompt`, never both |
| `prompt` | a string: the whole question as one text |
| `response_format` | optional: `{type: "json_schema", json_schema: <a JSON Schema>}` to get a JSON value back instead of text |
| `max_tokens` | optional: a whole number from 1 to 400, the most the answer may hold (a token is about four characters of English). Left out, the model's own default applies, which is 256 tokens. An answer that reaches the number is cut off there, so allow room, but no more than you need: see How long it takes |
| `temperature` | optional: 0 to 5 (the model's default is 0.6). Use 0 when you want the same answer for the same question |

The whole `input` is at most 32,000 bytes as JSON. Cut long text down before you send it.

**It returns `{response}`** and nothing else. Without `response_format`, `response` is the model's text. With it, `response` is the JSON value already parsed: do not `JSON.parse` it. The platform does not check the value against your schema, and a model can leave a field out, so check what you depend on before you write it to a record.

```js ai-example.js
const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const AISLES = ['produce', 'bakery', 'dairy', 'other'];
const schema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      maxItems: 20,
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, aisle: { type: 'string', enum: AISLES } },
        required: ['name', 'aisle'],
      },
    },
  },
  required: ['items'],
};

export async function scheduled(ctx) {
  try {
    const { response } = await ctx.ai.run(MODEL, {
      messages: [
        { role: 'system', content: 'You sort shopping items into supermarket aisles. Answer with JSON only.' },
        { role: 'user', content: 'oat milk, rye bread, leeks' },
      ],
      response_format: { type: 'json_schema', json_schema: schema },
      max_tokens: 200,
      temperature: 0,
    });
    const items = Array.isArray(response?.items) ? response.items.filter((i) => typeof i?.name === 'string' && AISLES.includes(i.aisle)) : [];
    return { items };
  } catch (e) {
    // Out of requests for today, or the model failed: skip this time instead of failing the run.
    if (e.code === 'conflict' || e.code === 'upstream') return { skipped: e.message };
    throw e;
  }
}
```

**Refusals** throw a `HandrollError`, like every other call:

- `forbidden`: the script has no `ai` grant.
- `bad_request`: a model that is not on the list, or an `input` that is not as above (a field too many, both `messages` and `prompt` or neither, `max_tokens` over 400, more than 32,000 bytes).
- `conflict`: the app has used its 50 requests for today. `.message` is "this app has used its 50 AI requests for today; the count starts again at 00:00 UTC" and `.resets` is that midnight in unix milliseconds.
- `upstream`: the model failed, answered nothing, or could not give JSON for your schema (`.message` starts "The AI model failed", for example "The AI model failed: … JSON Mode couldn't be met" or "The AI model failed: its answer was not JSON", which is what a JSON answer cut off by `max_tokens` gives). Asking again may work, but each try is a request; a simpler schema or a clearer instruction works better.
- `upstream`, too slow: `.message` is "The AI model took longer than 20 seconds and was given up on. Ask for a shorter answer: a lower max_tokens, a schema whose lists have a maxItems." The request still counts. Do not ask again in the same run: there is no time left for a second try.

**How long it takes.** The model writes at a speed of its own, and the time goes with the length of the **answer**, not of the question. Measured in November 2026:

| Answer | About |
|---|---|
| JSON (`response_format`), 100 tokens | 3 seconds |
| JSON, 250 tokens | 8 to 10 seconds |
| JSON, 400 tokens (the most) | 12 to 16 seconds |
| Text, 400 tokens | 6 to 8 seconds |

- **JSON is about half as fast as text**: 26 to 32 tokens a second against 35 to 75.
- **Bound every list in the schema** with `maxItems`, and say the number in the question too ("the 5 most urgent"). A list without a bound is written until `max_tokens` cuts it off, and a JSON answer that is cut off is not JSON: `upstream`, and the request is spent.
- **Set `max_tokens`** to a little more than the longest good answer, so a model that runs on stops early.
- **A run has about 25 seconds in all**, so one request of any size per run, or two or three small ones. A run that is cut off for time has `ok` false, the error "timed out after 25 s" and no logs.

**What it costs.**

- **50 requests a day per app**, by UTC date. A request counts once it is sent to the model, also when the model then fails. One that is refused as `forbidden`, `bad_request` or `conflict` does not count.
- **Dry runs spend from the same 50.** `dry_run_script` makes the real request and gets a real answer, because asking changes nothing. With `script_grants` it does so only when the user has already approved `ai`: a proposed `ai` alone is not an approval, and `ctx.ai.run` throws `forbidden` without asking the model. So do not loop over dry runs to tune a prompt, and never call the model once per record: put the records into one question.
- **One request is one of the run's 50 calls**, and its time is part of the run's 25 seconds, together with everything else the run does (see How long it takes). A request that was given up on, and a run that is cut off for time, still spent their requests.
- Nothing the model says is kept for you. Write what you need to a record.
