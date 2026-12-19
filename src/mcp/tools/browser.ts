import { z } from 'zod';
import type { PlayStep } from '../../contract';
import { apps } from '../../core/apps';
import { browser } from '../../core/browser';
import { checksOf } from '../../layers';
import { ADDS, appOf, ok, tool } from '../tool';
import { slug } from '../schemas';

// Running a draft in the platform's browser, for an agent that has no browser of its own.

function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

tool({
  name: 'run_preview',
  title: 'Run a draft in a browser',
  description:
    'Run an app\'s draft in the platform\'s browser, on a phone-sized screen (390 by 844), when you cannot open the preview yourself. It plays your steps and answers with the console and a sheet of frames from the run: look at it (ChatGPT shows none). Points are CSS pixels. A check page (give its path as "page" and no steps) reports by setting its title to "pass: …" or "fail: …", and "result" holds that. It runs on the preview\'s scratch records; "records" starts them again.',
  input: z.strictObject({
    app: slug,
    page: z.string().optional().describe('A path of the draft, such as "levels.html". "/" when left out.'),
    steps: z
      .array(z.record(z.string(), z.unknown()))
      .optional()
      .describe(
        'What to do, in order, at most 12 seconds in all: {"tap": [x, y]} or {"tap": "name of a button, link or field"}; {"drag": [[x, y], …], "ms": 400} as one touch; {"key": "ArrowLeft", "ms": 200} held; {"type": "text"}; {"wait": 1000}. With none, the page is only loaded.',
      ),
    records: z
      .enum(['copy', 'empty'])
      .optional()
      .describe("Start the preview's records again first: from a copy of the app's records, or with none. Leave it out to keep them as they are."),
    dark: z.boolean().optional().describe('Run in the dark colour scheme.'),
    checks: z.boolean().optional().describe("Run the app's layer checks after the steps."),
  }),
  output: z.looseObject({
    result: z
      .looseObject({ pass: z.boolean(), text: z.string() })
      .nullable()
      .describe('What a check page reported in its title. Null when the page reported nothing.'),
    console: z.array(z.looseObject({ level: z.string(), text: z.string() })).describe("The page's console lines and uncaught errors."),
    cut: z.number().int().describe('Console lines left out of "console".'),
    frames: z.array(z.number()).describe('When each tile of the sheet was taken, in milliseconds from the first step, left to right and top to bottom.'),
    frames_per_second: z.number().describe('How fast the page drew while it ran.'),
    webgl: z
      .enum(['none', 'standard', 'lab', 'unavailable'])
      .describe('"none": the page asked for no WebGL. "lab": it did, and a browser that draws it ran the page. "unavailable": it did, and none could.'),
    refused: z.array(z.string()).describe('Hosts the page asked for that the browser would not reach: only the draft is open to it.'),
    ms: z.number().int().describe('How long the run took, in milliseconds.'),
    runs_left: z.number().int().describe("Runs left in today's count."),
    checks: z.array(z.looseObject({ layer: z.string(), name: z.string(), pass: z.boolean(), text: z.string() })),
    message: z.string(),
  }),
  // It writes nothing the owner keeps: at most it starts the preview's scratch again. It spends one of the day's runs each time.
  annotations: ADDS,
  run: async ({ app: appSlug, steps, checks, ...input }, { env, actor }) => {
    const app = await appOf(env, actor, appSlug);
    // The layers' checks are read here, never in core: core is handed the functions to run.
    if (checks) Object.assign(input, { checks: checksOf((await apps.get(env, actor, app.id)).layers) });
    // The schema stays short; core's player.check refuses a step that is not one of the five, in its own words.
    const { sheet, ...run } = await browser.run(env, actor, app.slug, { ...input, ...(steps && { steps: steps as PlayStep[] }) });
    const answer = ok(run);
    // The sheet is a picture for the model to look at, so it is a block of its own and not part of the JSON.
    if (sheet.byteLength > 0) answer.content.push({ type: 'image', data: toBase64(sheet), mimeType: 'image/jpeg' });
    return answer;
  },
});
