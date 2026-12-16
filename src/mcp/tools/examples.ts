import { z } from 'zod';
import { CoreError } from '../../contract';
import { EXAMPLE_URI, exampleFile, exampleListing, exampleNamed, examples } from '../examples';
import { READS, ok, tool } from '../tool';

// The example apps, as a tool for clients that read tools but not resources. A client may cut a long answer short,
// so an example is read a file at a time: its name lists the files, and each file is one call.

tool({
  name: 'get_example',
  title: 'Get an example app',
  description: `Working apps to start from. With no name, lists the examples. With a name, returns that example without its files' text: "app" is create_app's arguments (add a reason) and "files" lists each file's path and size, and "vendor" the library and WebAssembly files it also needs, each with the package and version to make it from. With a name and a file, returns that file's text; read the files you need, then pass them to write_app_files. The resource ${EXAMPLE_URI} is the whole example in one document. Adapt it to what the user asked for.`,
  input: z.strictObject({
    name: z.string().optional().describe('The example to get. Leave it out to list the examples.'),
    file: z.string().optional().describe("One of the example's file paths, to read that file. Only with a name."),
  }),
  output: z.looseObject({}),
  annotations: READS,
  run: async ({ name, file }) => {
    if (name === undefined) {
      if (file !== undefined)
        throw new CoreError(400, 'invalid', 'Give the example\'s name with "file". Call get_example with no arguments to list the examples.');
      return ok({
        examples: Object.values(examples).map((e) => ({ name: e.name, title: e.app.name, about: e.about, uri: EXAMPLE_URI.replace('{name}', e.name) })),
      });
    }
    const example = exampleNamed(name);
    if (file === undefined) return ok(exampleListing(example));
    // The text goes once, in the answer's text. A client may count the structured value against the same cap.
    const { path, size, text } = exampleFile(example, file);
    return { content: [{ type: 'text', text: JSON.stringify({ path, text }) }], structuredContent: { path, size } };
  },
});
