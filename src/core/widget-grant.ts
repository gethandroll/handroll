import { CoreError, LIMITS, type KindDef, type RecordGrants, type WidgetGrant } from '../contract';
import { pointed } from './patterns';
import { recordValidator } from './validate';

// An app's `widget` grant: what a declaration must meet, and when a change of it is more than the owner agreed to.

const invalid = (part: string, message: string) => new CoreError(422, 'invalid', message, { field: `grants.widget${part}` });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const listed = (names: string[]) => names.join(', ') || 'none';

const SHAPE =
  '{"kind": "item", "where": {"state": "need"}, "title": "name", "detail"?: "qty", "tap"?: {"label": "Got it", "set": {"state": "got"}}}, or null for none';

/** Line breaks, control characters and those that turn the direction of text: any would break up the line that quotes the text to the owner. */
const BREAKS = /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;

/** An object with no other key than `keys`. */
function shaped(value: unknown, part: string, keys: string[]) {
  if (!isObject(value)) throw invalid(part, `grants.widget${part} must be an object. A widget is ${SHAPE}`);
  const other = Object.keys(value).find((key) => !keys.includes(key));
  if (other !== undefined) throw invalid(`${part}.${other}`, `grants.widget${part} has no part "${other}"; allowed: ${listed(keys)}. A widget is ${SHAPE}`);
  return value;
}

/**
 * Whether a field can only hold what fits in a line: text, a number, true or false, or null. `seen` holds the references
 * followed, so one that leads back to itself ends.
 */
function isPlain(field: unknown, schema: Record<string, unknown>, seen = new Set<string>()): boolean {
  if (!isObject(field)) return false;
  const { type, $ref, anyOf, oneOf = anyOf } = field;
  if (type !== undefined) return [type].flat().every((t) => ['string', 'number', 'integer', 'boolean', 'null'].includes(t as string));
  const values = 'const' in field ? [field.const] : field.enum;
  if (Array.isArray(values)) return values.every((v) => v === null || typeof v !== 'object');
  if (typeof $ref === 'string') return !seen.has($ref) && isPlain(pointed(schema, $ref), schema, seen.add($ref));
  return Array.isArray(oneOf) && oneOf.every((option) => isPlain(option, schema, seen));
}

/** The parts of a kind's schema that judge a field by itself, and what their references lead to. The others judge a whole record, as `required` does. */
const FIELD_RULES = ['properties', 'patternProperties', '$defs', 'definitions'];

/** The declaration in one form, or null for none. `records` is what the app's pages may do, already checked. */
export function checkWidget(input: unknown, kinds: Pick<KindDef, 'name' | 'schema' | 'file_fields'>[], records: RecordGrants): WidgetGrant | null {
  if (input === undefined || input === null) return null;
  const { kind: name, where, title, detail = null, tap = null } = shaped(input, '', ['kind', 'where', 'title', 'detail', 'tap']);
  const kind = kinds.find((k) => k.name === name);
  if (!kind) throw invalid('.kind', `grants.widget.kind must be a kind of this app; allowed: ${listed(kinds.map((k) => k.name))}`);
  const access = records[kind.name];
  if (!access || (tap !== null && access !== 'write'))
    throw invalid(
      '.kind',
      `The app's pages may not ${access ? 'change' : 'read'} "${kind.name}", so its widget may not either. ` +
        (access
          ? `Give "${kind.name}" "write" in grants.records, or leave out tap`
          : `Give "${kind.name}" "${tap === null ? 'read' : 'write'}" in grants.records`),
    );

  const fields = (kind.schema.properties ?? {}) as Record<string, unknown>;
  const isFile = (field: string) => !!kind.file_fields?.includes(field);
  const plain = () => Object.keys(fields).filter((f) => !isFile(f) && isPlain(fields[f], kind.schema));
  const checkField = (part: string, field: unknown): string => {
    if (typeof field !== 'string' || !Object.hasOwn(fields, field))
      throw invalid(part, `grants.widget${part} must name a field of "${kind.name}"; allowed: ${listed(plain())}`);
    if (isFile(field))
      throw invalid(part, `"${field}" of "${kind.name}" is a file field, and a widget would show the file's id, not the file; allowed: ${listed(plain())}`);
    if (!isPlain(fields[field], kind.schema))
      throw invalid(
        part,
        `"${field}" of "${kind.name}" may hold more than text, a number or true or false, so a widget cannot use it; allowed: ${listed(plain())}`,
      );
    return field;
  };
  const validate = recordValidator();
  const lone: KindDef = {
    name: kind.name,
    schema: Object.fromEntries(Object.entries(kind.schema).filter(([key]) => FIELD_RULES.includes(key))),
  };
  /** Fields and their values, sorted by name, so that the order they were sent in makes no difference. */
  const checkValues = (part: string, values: unknown) => {
    if (!isObject(values)) throw invalid(part, `grants.widget${part} maps a field to its value, as in ${SHAPE}`);
    const entries = Object.entries(values).map(([field, value]): [string, string | boolean] => {
      const at = `${part}.${field}`;
      checkField(at, field);
      if (typeof value !== 'string' && typeof value !== 'boolean') throw invalid(at, `grants.widget${at} must be text, or true or false`);
      if (typeof value === 'string' && (value.length > LIMITS.widget_value_chars || BREAKS.test(value)))
        throw invalid(at, `grants.widget${at} must be at most ${LIMITS.widget_value_chars} characters, with no line break or control character`);
      try {
        validate(lone, { [field]: value });
      } catch (error) {
        throw error instanceof CoreError ? invalid(at, `The schema refuses the value of grants.widget${at}. ${error.message}`) : error;
      }
      return [field, value];
    });
    return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
  };

  const shown = checkValues('.where', where);
  const [held, ...more] = Object.keys(shown);
  if (held === undefined || more.length)
    throw invalid('.where', 'grants.widget.where must have exactly one field, with the value a record must have to be shown');
  const lines = {
    kind: kind.name,
    where: shown,
    title: checkField('.title', title),
    detail: detail === null ? null : checkField('.detail', detail),
  };
  if (tap === null) return { ...lines, tap };

  const { label, set } = shaped(tap, '.tap', ['label', 'set']);
  const words = typeof label === 'string' ? label.trim() : '';
  if (!words || words.length > LIMITS.widget_label_chars || BREAKS.test(words))
    throw invalid(
      '.tap.label',
      `grants.widget.tap.label is the words on the button: 1 to ${LIMITS.widget_label_chars} characters, with no line break or control character`,
    );
  const changes = checkValues('.tap.set', set);
  // Leaving it out leaves the record as it is; and a record without the field already counts as `false`.
  if (!Object.hasOwn(changes, held) || changes[held] === shown[held])
    throw invalid(
      '.tap.set',
      `grants.widget.tap.set must give "${held}" another value than grants.widget.where does (${JSON.stringify(shown[held])}), so that a record leaves the widget once it is tapped`,
    );
  return { ...lines, tap: { label: words, set: changes } };
}

/** Does `after` show or change anything `before` did not? Any difference counts: what a widget puts on a home screen is read as one thing. */
export const addsWidget = (before: WidgetGrant | null, after: WidgetGrant | null) => after !== null && JSON.stringify(before) !== JSON.stringify(after);
