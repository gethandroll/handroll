import type { FunctionComponent } from 'preact';
import type { AppDetail, KindDef, WidgetGrant } from '../../src/contract';
import { fields, list, plural } from './words';

/** Its parts as the rest of the page names them: "link" for `url`. */
const called = (names: string[]) => list(names.flatMap((name) => fields({ schema: { properties: { [name]: {} } } } as unknown as KindDef)));
/** "state “got” and done “yes”". */
const values = (of: Record<string, string | boolean>) =>
  list(Object.entries(of).map(([name, v]) => `${called([name])} “${v === true ? 'yes' : v === false ? 'no' : v}”`));

/**
 * What a request puts on the home screen, in the words the owner approves: what the widget shows, that anyone who sees
 * the phone can see it, and what a tap changes. `app` is the app as it is, null for a new one or once decided.
 */
export const WidgetWords: FunctionComponent<{ after: WidgetGrant | null; app: AppDetail | null; name: string }> = ({ after, app, name }) => {
  // Two that are the same are stored the same: core puts each in one form.
  if (JSON.stringify(app?.grants.widget ?? null) === JSON.stringify(after)) return null;
  if (!after) return <p>{name} will no longer have a home screen widget.</p>;
  const { kind, where, title, detail, tap } = after;
  return (
    <p>
      The home screen widget of {name} will show the {called(detail ? [title, detail] : [title])} of {plural(kind)} with {values(where)}. Anyone who sees the
      phone can see them.{tap && ` Tapping “${tap.label}” beside one makes its ${values(tap.set)}.`} You add it with “Add widget” in Handroll’s Android app.
    </p>
  );
};
