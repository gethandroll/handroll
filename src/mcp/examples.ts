// The examples as an agent reads them: one JSON document each for the resource `handroll://examples/<name>`, and for
// the `get_example` tool the same app with its files listed, then one file a call.
import { CoreError } from '../contract';
import { examples, type Example } from '../examples';

export { examples };

export const EXAMPLE_URI = 'handroll://examples/{name}';

/**
 * The app as create_app takes it: its layers as names, where app.json holds pins (`create_app` pins each name at the
 * layer's newest version, and an example's pins are that version).
 */
const asCreateArguments = ({ layers, ...app }: Example['app']) => ({ ...app, ...(layers && { layers: layers.map((pin) => pin.name) }) });

/** create_app's arguments ("app"), write_app_files' files ("files"), and a line on what the app is. */
export const exampleDocument = ({ about, app, files }: Example) => ({ about, app: asCreateArguments(app), files });

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** An example without its files' text: each file's path and its size in bytes. */
export const exampleListing = ({ about, app, files }: Example) => ({
  about,
  app: asCreateArguments(app),
  files: Object.entries(files).map(([path, text]) => ({ path, size: bytes(text) })),
});

/** One file of an example, or a 404 that lists the paths it has. */
export function exampleFile(example: Example, path: string) {
  const text = Object.hasOwn(example.files, path) ? example.files[path] : undefined;
  if (text === undefined)
    throw new CoreError(404, 'not_found', `The example "${example.name}" has no file "${path}". Its files are: ${Object.keys(example.files).join(', ')}.`);
  return { path, size: bytes(text), text };
}

/** The example called `name`, or a 404 that lists the ones there are. */
export function exampleNamed(name: string): Example {
  const example = Object.hasOwn(examples, name) ? examples[name] : undefined;
  if (!example) throw new CoreError(404, 'not_found', `No example "${name}". The examples are: ${Object.keys(examples).join(', ')}.`);
  return example;
}
