import { DEVICES, type AppGrants, type KindDef, type WidgetGrant } from '../../src/contract';
import type { CanLine } from '../../src/headline';
import { fields, list, plural } from './words';

/** A widget's parts as the rest of the page names them: "link" for `url`. */
const called = (names: string[]) => list(names.flatMap((name) => fields({ schema: { properties: { [name]: {} } } } as unknown as KindDef)));
/** "state “got” and done “yes”". */
const values = (of: Record<string, string | boolean>) =>
  list(Object.entries(of).map(([name, v]) => `${called([name])} “${v === true ? 'yes' : v === false ? 'no' : v}”`));

const widgetLine = ({ kind, where, title, detail, tap }: WidgetGrant): CanLine => ({
  icon: 'phone',
  text: `Show the ${called(detail ? [title, detail] : [title])} of ${plural(kind)} with ${values(where)} on your home screen`,
  note: `Anyone who sees the phone can see them.${tap ? ` Tapping “${tap.label}” beside one makes its ${values(tap.set)}.` : ''}`,
});

/** What an app's own pages may do with the kinds named, and with the phone. */
export function appLines(kinds: string[], grants: Partial<AppGrants>): CanLine[] {
  const say = (icon: CanLine['icon'], text: string, names: string[], note?: string) =>
    names.length ? [{ icon, text: `${text} your ${list(names)}`, note }] : [];
  const at = (level?: string) => kinds.filter((k) => grants.records?.[k] === level).map(plural);
  return [
    ...say('save', 'Save', at('write')),
    ...say('save', 'Show', at('read'), 'Its pages cannot change them'),
    ...say('save', 'Keep', at(), 'Its pages cannot open them'),
    ...say(
      'device',
      'Ask for',
      DEVICES.filter((d) => grants[d]),
    ),
    ...(grants.share_target ? [{ icon: 'phone', text: 'Show up when you share a page, a photo or a file' } as const] : []),
    ...(grants.widget ? [widgetLine(grants.widget)] : []),
  ];
}

/**
 * What a change of grants gives, takes away and leaves. The grants are compared, not their words, as two can read alike.
 * A kind the pages may do more with is new, and nothing of it goes.
 */
export function compare(kinds: string[], was: Partial<AppGrants>, will: Partial<AppGrants>) {
  const half = (of: Partial<AppGrants>, other: Partial<AppGrants>, kept: boolean, some = kinds) => {
    const pick = (a: unknown, b: unknown) => (JSON.stringify(a) === JSON.stringify(b)) === kept;
    return appLines(
      some.filter((k) => pick(of.records?.[k], other.records?.[k])),
      Object.fromEntries(Object.entries(of).filter(([k, v]) => k === 'records' || pick(v, other[k as keyof AppGrants]))),
    );
  };
  return {
    added: half(will, was, false),
    gone: half(
      was,
      will,
      false,
      kinds.filter((k) => was.records?.[k] && will.records?.[k] !== 'write'),
    ),
    kept: half(will, was, true),
  };
}

/** What a change to what an app keeps does to each kind it names, which can only add to one it has. `now` is what the app keeps, null when there is nothing to compare with; `records` is null when what its pages may do is not known. */
export function kindLines(kinds: KindDef[], records: AppGrants['records'] | null, now: KindDef[] | null): CanLine[] {
  return kinds.flatMap((k) => {
    const [line] = appLines([k.name], { records: records ?? {} });
    const had = now?.find((x) => x.name === k.name)?.schema.properties ?? {};
    const more = fields(k, had);
    const what = !now ? more.join(', ') : more.length ? `New: ${more.join(', ')}` : 'No new details';
    return { ...line!, note: [what, (records && line!.note) || []].flat() };
  });
}
