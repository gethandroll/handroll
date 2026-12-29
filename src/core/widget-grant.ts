import type { KindDef, RecordGrants, WidgetGrant } from '../contract';

// An app's `widget` grant: what a declaration must meet, and when a change of it is more than the owner agreed to.

/** The declaration in one form, or null for none. Its checks are not built yet. */
export const checkWidget: (input: unknown, kinds: Pick<KindDef, 'name' | 'schema'>[], records: RecordGrants) => WidgetGrant | null = (input) => {
  if (input === undefined || input === null) return null;
  const { kind, where, title, detail = null, tap = null } = input as WidgetGrant;
  return { kind, where, title, detail, tap };
};

/** Does `after` show or change anything `before` did not? Any difference counts: what a widget puts on a home screen is read as one thing. */
export const addsWidget = (before: WidgetGrant | null, after: WidgetGrant | null) => after !== null && JSON.stringify(before) !== JSON.stringify(after);
