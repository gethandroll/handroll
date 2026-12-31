// The admin's screens: the overview at /admin, and a screen for each list it leads to. Loaded only for the admin.
import type { FunctionComponent } from 'preact';
import { useEffect, useLayoutEffect } from 'preact/hooks';
import type { Glance } from '../../src/contract';
import { Line, List, type RowProps } from './admin-list';
import { Entry, Invites, Note } from './admin-lists';
import { Person } from './admin-people';
import { SignUp } from './admin-signup';
import { api, send } from './api';
import { Back, Failed, Heading, Link, NotFound, Row, useLoad } from './ui';
import { when } from './words';

/** The lists, each by its name in the address, with what its rows are and its filters. */
const LISTS: Record<string, [FunctionComponent<RowProps<any>>, ...string[]]> = {
  people: [Person, 'new', 'suspended', 'removed', 'invited', 'no-invite', 'shared-app'],
  feedback: [Note, 'open', 'done'],
  waitlist: [Entry],
  // How many live apps name each version, and which are on one with a known problem.
  libraries: [({ item }) => <Line title={item.id} detail={item.detail} />],
};

/** In the order that what waits on the admin is told. */
const CARDS = ['production', 'spots', 'feedback', 'people', 'waitlist', 'invites'] as const;
type Card = (typeof CARDS)[number];
/** The cards as last read, so that the way back to the overview finds it as long as it was, and scrolled where it was. */
const kept: { [card in Card]?: Glance } = {};
/** The screen last opened from the overview, whose link has focus on the way back. */
let left = '';

function useGlance(card: Card) {
  const { data, error } = useLoad(async () => (kept[card] = await send(api.admin.glance[':card'].$get({ param: { card } }))));
  return { error, data: error ? undefined : (data ?? kept[card]) };
}
type Read = ReturnType<typeof useGlance>;

/** A card as a block of colour with its number: a link to its list where it has one. */
function Tile({ read: { data, error }, name, to }: { read: Read; name: string; to?: string }) {
  if (error) return <Failed error={error} />;
  const Block: any = to ? Link : 'div';
  return (
    <Block to={to} class={`glance ${name}`}>
      <strong>{data?.value ?? '…'}</strong> <span>{data?.of ?? 'Loading…'}</span>
      {data?.part !== undefined && (
        <span class="part">
          <span style={{ width: `${data.part * 100}%` }} />
        </span>
      )}{' '}
      <small>{data?.trend}</small>
      {!to && (
        <ul>
          {data?.rows.map((r) => (
            <li key={r.detail}>
              <strong>{r.label}</strong> {r.detail}
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

/** The newest few of a list, and the way to all of it. */
const Peek = ({ read: { data, error }, title, at }: { read: Read; title: string; at: string }) => (
  <section>
    <h2>{title}</h2>
    {error && <Failed error={error} />}
    <ul class="rows peek">
      {data?.rows.map((r, i) => (
        <Row key={i} to={`/admin/${at}`} label={r.label} hint={`${r.detail} ${when(r.at!)}`} />
      ))}
      <Row to={`/admin/${at}`} label={`All ${at}`} hint={data && `${data.value} ${data.of}`} />
    </ul>
  </section>
);

function Overview() {
  const cards = CARDS.map(useGlance);
  const [production, spots, feedback, people, waitlist, invites] = cards;
  const needs = cards.flatMap((c) => c.data?.needs ?? []);
  useLayoutEffect(() => {
    if (left) document.querySelector<HTMLElement>(`main a[href^="${left}"]`)?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <Back to="/settings" name="Settings" />
      <Heading title="Admin" />
      <div role="status">
        {needs.length ? (
          <ul class="waits">
            {needs.map(({ text, to }) => (
              <li key={text}>{to ? <Link to={to}>{text}</Link> : text}</li>
            ))}
          </ul>
        ) : (
          // A card that could not be read says so itself, and then this is not known.
          <p class="muted">{cards.every((c) => c.data) && 'Nothing waits for you.'}</p>
        )}
      </div>
      <div class="glances">
        <Tile read={people} name="people" to="/admin/people" />
        <Tile read={spots} name="spots" to="/admin/signup" />
        <Tile read={waitlist} name="waitlist" to="/admin/waitlist" />
        <Link to="/admin/invites" class="glance invite">
          <strong aria-hidden="true">+</strong> <span>Make an invite</span>
        </Link>
        <Tile read={production} name="production" />
      </div>
      <Peek read={feedback} title="Open feedback" at="feedback" />
      {!people.error && <Peek read={people} title="Newest people" at="people" />}
      <Peek read={invites} title="Open invites" at="invites" />
      <ul class="rows">
        <Row to="/admin/libraries" label="Libraries" hint="How many live apps use each version" />
        <li>
          <a href="/try-pages">Try pages</a>
        </li>
      </ul>
    </>
  );
}

export function Admin({ at }: { at?: string }) {
  useEffect(() => void (left = at ? `/admin/${at}` : ''), [at]);
  if (!at) return <Overview />;
  if (at === 'invites') return <Invites />;
  if (at === 'signup') return <SignUp />;
  if (!Object.hasOwn(LISTS, at)) return <NotFound to="/admin" name="Admin" />;
  const [Item, ...shows] = LISTS[at];
  return <List key={at} at={at} shows={shows} Item={Item} />;
}
