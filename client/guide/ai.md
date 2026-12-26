# AI

With the `ai` grant a script can ask AI to **decide**: yes or no, one of a list, or a level on a scale. That sorts, picks and scores. It never writes: no summary, reply or title, and no value pulled out of a sentence. For those, declare a **routine**: you write on its schedule, and save a record the app shows. A page has no AI: it reads what the script saved.

`const { answers } = await ctx.ai.decide({ state, questions })` takes no other field, and at most 32,000 bytes as JSON. Handroll picks the model. Send only what the questions need: a long state full of ids, dates or numbers can be cut short with no error.

- **`state`**: what the questions are about: text, an object or a list, such as records.
- **`questions`**: 1 to 64, each under an id you choose (letters, digits, `_.-`; a record's id works). Each has a `type`, its `instructions` (the question, in a sentence) and `criteria`:

| `type` | `criteria` | Its answer |
|---|---|---|
| `"noul"`: yes or no | optional: `{true: "what counts as yes", false: "what counts as no"}` | `{type, noul}`: how likely yes is, 0 to 1 |
| `"choice"`: one of a list | `{option: "what belongs there"}`, 2 to 255 options; `null` where the name says it all | `{type, choice, probabilities, confidence}` |
| `"score"`: a level | 2 to 10 descriptions, lowest first | `{type, score, probabilities, confidence}`: `score` counts from 0 and can fall between two levels |

`answers` has one answer for each question, under the same id, and a `choice` is always one of your options.

```js ai-example.js
const AISLES = {
  produce: 'fresh fruit and vegetables',
  bakery: 'bread and cakes',
  dairy: 'milk, cheese, eggs and plant milks',
  none: 'none of these',
};

export async function scheduled(ctx) {
  const items = ['oat milk', 'rye bread', 'leeks'];
  const questions = Object.fromEntries(
    items.map((name, i) => [`item_${i}`, { type: 'choice', instructions: `Which aisle is "${name}" in?`, criteria: AISLES }]),
  );
  try {
    const { answers } = await ctx.ai.decide({ state: { shopping_list: items }, questions });
    return {
      items: items.map((name, i) => {
        const { choice, confidence } = answers[`item_${i}`];
        return { name, aisle: confidence >= 0.6 ? choice : null }; // null: undecided, for the user
      }),
    };
  } catch (e) {
    // Out of requests for today, or the model failed: skip this time.
    if (e.code === 'conflict' || e.code === 'upstream') return { skipped: e.message };
    throw e;
  }
}
```

**Good questions**

- **Ask about one thing each**, and name it in `instructions`. Put many records in one request, a question each.
- **Describe the options, and offer "none of these"**: it must pick one, even when nothing fits.
- **Treat low confidence as undecided**, and leave it for the user to settle. In our test every pick under 0.35 was wrong and every one over 0.6 right; half the wrong ones should have been "none of these". A `noul` has no `confidence`: between 0.3 and 0.7 is undecided.
- Do arithmetic, dates and exact matches in code.

**Refusals** throw a `HandrollError`. Plan for two:

- `conflict`: the day's requests are used up, this app's 50 or the 100 all the user's apps share. `.resets` is when the count starts again, in unix milliseconds.
- `upstream`: the model failed, as `.message` says. A retry costs a request. Too slow is "The AI model took longer than 20 seconds and was given up on. Ask fewer questions, about less text." Do not ask again in that run.

**Speed.** Usually under a second, 3 at the slowest (measured December 2026).

**Cost.** 50 requests a day per app, by UTC date. A request counts once it is sent, even if the model fails or the run is cut off; one refused as `forbidden`, `bad_request` or `conflict` does not.

- Dry runs make the real request and spend from the same 50; with `script_grants`, only once the user has approved `ai` (else `forbidden`). Do not tune a question with dry runs.
- Nothing is kept: write what you need to a record.
