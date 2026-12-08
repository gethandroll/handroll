// The examples as an agent reads them: one JSON document each, the same for the resource `handroll://examples/<name>`
// and for the `get_example` tool.
import { CoreError } from '../contract';
import { examples, type Example } from '../examples';

export { examples };

export const EXAMPLE_URI = 'handroll://examples/{name}';

/** create_app's arguments ("app") and write_app_files' files ("files"), with a line on what the app is. */
export const exampleDocument = ({ about, app, files }: Example) => ({ about, app, files });

/** The example called `name`, or a 404 that lists the ones there are. */
export function exampleNamed(name: string): Example {
  const example = Object.hasOwn(examples, name) ? examples[name] : undefined;
  if (!example) throw new CoreError(404, 'not_found', `No example "${name}". The examples are: ${Object.keys(examples).join(', ')}.`);
  return example;
}
