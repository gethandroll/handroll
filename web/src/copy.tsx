import type { CopyOffer } from '../../src/contract';
import { call } from './api';
import { DeviceLine } from './device-line';
import { AppIcon, Back, Heading, Loading, Problem, go, useAction, useLoad } from './ui';
import { list } from './words';

/**
 * `/copy/<code>`: what a copy link offers, and adding it to the signed-in account. The link this account already used opens
 * the app it made. For any other link that is not open, the server's words say what to do.
 */
export function AcceptCopy({ code }: { code: string }) {
  const { data: offer, error } = useLoad(
    () => call<CopyOffer & { used?: string }>(`/s/copies/${code}`).then((r) => (r.used ? go(`/apps/${r.used}`, true) : r)),
    [code],
  );
  const act = useAction();
  const add = () =>
    void act.run(async () => {
      const r = await call<{ slug: string }>(`/s/copies/${code}/accept`, 'POST');
      go(`/apps/${r.slug}`);
    });
  if (!offer)
    return (
      <>
        <Back to="/" name="Apps" />
        <Heading title="Copy" />
        {error ? <Problem>{error.message}</Problem> : <Loading />}
      </>
    );
  return (
    <>
      <Back to="/" name="Apps" />
      <Heading title={offer.name} />
      <p>
        <AppIcon accent={offer.accent} src={offer.icon_url} />
      </p>
      <p>
        {offer.from_username} is giving you a copy of {offer.name}. It starts with none of their saved things
        {offer.kinds.length > 0 && <>; it keeps {list(offer.kinds)}</>}.
      </p>
      <p>
        <strong>What you put in it could reach {offer.from_username}.</strong> They made it, and it can send what you keep in it to them or to other sites. Add
        it only if you trust {offer.from_username}.
      </p>
      <p class="muted">The link works once and expires {new Date(offer.expires).toLocaleDateString()}.</p>
      <DeviceLine devices={offer.devices} />
      <p>
        <button type="button" disabled={act.busy} onClick={add}>
          Add to my Handroll
        </button>
      </p>
      <Problem>{act.error}</Problem>
    </>
  );
}
