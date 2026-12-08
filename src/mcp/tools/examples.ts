import { z } from 'zod';
import { EXAMPLE_URI, exampleDocument, exampleNamed, examples } from '../examples';
import { READS, ok, tool } from '../tool';

// The example apps, as a tool for clients that read tools but not resources.

tool({
  name: 'get_example',
  title: 'Get an example app',
  description: `Working apps to start from. With no name, lists the examples. With a name, returns that example as the resource ${EXAMPLE_URI} does: "app" is create_app's arguments (add a reason) and "files" is write_app_files' files. Adapt it to what the user asked for.`,
  input: z.strictObject({ name: z.string().optional().describe('The example to get. Leave it out to list the examples.') }),
  output: z.looseObject({}),
  annotations: READS,
  run: async ({ name }) =>
    ok(
      name === undefined
        ? { examples: Object.values(examples).map((e) => ({ name: e.name, title: e.app.name, about: e.about, uri: EXAMPLE_URI.replace('{name}', e.name) })) }
        : exampleDocument(exampleNamed(name)),
    ),
});
