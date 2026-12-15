# AI

With the `ai` grant a script can ask a language model to sort, label, summarise or pull fields out of text. There is no AI in the page: a page that wants an answer reads a record the script wrote.

`const { response } = await ctx.ai.run(model, input)` takes **two arguments**.

- **`model`**: `"@cf/meta/llama-3.3-70b-instruct-fp8-fast"`, the only one.
- **`input`**: these fields and no others:

| Field | |
|---|---|
| `messages` | `[{role, content}]`, at least one; `role` is `"system"`, `"user"` or `"assistant"`. Give **either** `messages` or `prompt` |
| `prompt` | the whole question as one string |
| `response_format` | optional: `{type: "json_schema", json_schema: <a JSON Schema>}` for a JSON answer |
| `max_tokens` | optional, 1 to 320; default 256. A token is about four characters; the answer is cut off there |
| `temperature` | optional, 0 to 5; default 0.6. 0 gives the same answer to the same question |

The whole `input` is at most 32,000 bytes as JSON: cut long text first.

It returns `{response}`: the text or, with `response_format`, the JSON value already parsed (do not `JSON.parse` it). Nothing checks it against your schema, so check what you depend on before you write it.

```js ai-example.js
const AISLES = ['produce', 'bakery', 'dairy', 'other'];
const item = { type: 'object', properties: { name: { type: 'string' }, aisle: { type: 'string', enum: AISLES } }, required: ['name', 'aisle'] };
const schema = { type: 'object', properties: { items: { type: 'array', maxItems: 20, items: item } }, required: ['items'] };

export async function scheduled(ctx) {
  try {
    const { response } = await ctx.ai.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      messages: [
        { role: 'system', content: 'Sort shopping items into aisles. Answer with JSON only.' },
        { role: 'user', content: 'oat milk, rye bread, leeks' },
      ],
      response_format: { type: 'json_schema', json_schema: schema },
      max_tokens: 200,
      temperature: 0,
    });
    const items = Array.isArray(response?.items) ? response.items.filter((i) => typeof i?.name === 'string' && AISLES.includes(i.aisle)) : [];
    return { items };
  } catch (e) {
    // Out of requests for today, or the model failed: skip this time, not fail the run.
    if (e.code === 'conflict' || e.code === 'upstream') return { skipped: e.message };
    throw e;
  }
}
```

**Refusals** throw a `HandrollError`. Plan for two:

- `conflict`: "this app has used its 50 AI requests for today; the count starts again at 00:00 UTC", with `.resets`, that midnight in unix milliseconds.
- `upstream`: the model failed, as `.message` says; a JSON answer cut off by `max_tokens` is one. A retry costs a request; a simpler schema or a clearer instruction works better. Too slow is "The AI model took longer than 20 seconds and was given up on. Ask for a shorter answer: a lower max_tokens, a schema whose lists have a maxItems." Do not ask again in that run: no time is left.

**Speed.** Time goes with the answer's length, not the question's: about 30 tokens a second for JSON, 35 to 75 for text (measured November 2026). 320 tokens of JSON take 10 to 15 seconds.

- **Bound every list** in the schema with `maxItems`, and say the number in the question ("the 5 most urgent"). An unbounded list runs into `max_tokens`: `upstream`, and the request spent.
- **Set `max_tokens`** just above the longest good answer.
- A run has about 25 seconds: one request, or two or three small ones.

**Cost.** 50 requests a day per app, by UTC date. A request counts once it is sent, even if the model fails or the run is cut off; one refused as `forbidden`, `bad_request` or `conflict` does not.

- Dry runs make the real request and spend from the same 50; with `script_grants`, only once the user has approved `ai` (else `forbidden`). Do not loop over dry runs to tune a prompt, and never ask once per record: put the records into one question.
- Nothing the model says is kept: write what you need to a record.
