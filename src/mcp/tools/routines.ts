import { z } from 'zod';
import { CoreError } from '../../contract';
import { apps } from '../../core/apps';
import { routines as routinesCore } from '../../core/routines';
import { gated } from '../gated';
import { gated as gatedOutput, reason, routineView, routinesInput, slug } from '../schemas';
import { ADDS, CHANGES, appOf, ok, tool } from '../tool';

// Routines: work an agent keeps doing for an app, so that the user can see it and another agent can take it on. The
// guide says what a routine is and how to write one, so these tools say little of themselves.

const appSlug = slug.describe("The app's slug.");

tool({
  name: 'change_app_routines',
  title: "Change an app's routines",
  description:
    'Set the routines of an app, the work you keep doing for it. The set is whole: one you leave out is removed. Adding one, or changing what the user reads of one, needs their approval by default. Rewording the instructions of a routine you do, or removing one, applies at once; only the agent that does a routine may reword it, so claim_routine one no agent does first.',
  input: z.strictObject({
    app: appSlug,
    routines: routinesInput,
    reason: reason.describe('Why. The user reads it.'),
  }),
  output: gatedOutput,
  annotations: CHANGES,
  run: async ({ app, routines, reason }, call) =>
    gated(call, async () => apps.changeRoutines(call.env, call.actor, (await appOf(call.env, call.actor, app)).id, routines, reason)),
});

tool({
  name: 'claim_routine',
  title: 'Take on a routine',
  description: 'Become the agent that does a routine no agent does yet, such as one from a copy of an app. Refused when another agent does it.',
  input: z.strictObject({ app: appSlug, routine: z.string().describe("The routine's name.") }),
  output: z.looseObject({ routine: routineView }),
  // Claiming a routine you already do changes nothing.
  annotations: { ...ADDS, idempotentHint: true },
  run: async ({ app, routine }, { env, actor }) => {
    const claimed = (await routinesCore.claim(env, actor, (await appOf(env, actor, app)).id, routine)).routines.find((r) => r.name === routine);
    if (!claimed) throw new CoreError(404, 'not_found', `No routine "${routine}" in this app. get_app lists its routines.`);
    return ok({ routine: claimed });
  },
});
