import { LIMITS, type EventView, type FeedEvent } from '../contract';
import { count, recordTitle, scriptOf, singular } from '../../web/src/words';

// What the feed says of each event. It is sent with the event, so none of it is in the super app's JavaScript.

type Upload = { version?: number; note?: string | null; files?: Record<string, string> };
/** "changed 3 files in draft 4 of" */
function upload(u: Upload | null) {
  const n = Object.keys(u?.files ?? {}).length;
  const what = n ? `changed ${count(n, 'file')} in` : 'worked on';
  return `${what}${u?.version ? ` draft ${u.version} of` : ''}`;
}

/** Who did it. What a script did reads as the app's script, never as an agent or the person. What Handroll did names nobody. */
function who(e: EventView, appName: string) {
  if (e.action === 'app.safety_notice') return (e.after as { devices: number }).devices ? 'Told you' : `A notification that ${appName} needs a safety update`;
  return e.actor_type === 'session' || e.actor_type === 'app' ? 'You' : e.actor_type === 'script' ? scriptOf(appName) : e.actor_name;
}

/** "asked for 3 pictures from a.example and b.example for" */
function asked(addresses: string[]) {
  // Text that is no address names no site. The rest are named even when Handroll refused to ask them: the line says what was asked for.
  const sites = [...new Set(addresses.flatMap((address) => URL.parse(address)?.hostname || []))];
  const from = sites.length ? ` from ${new Intl.ListFormat('en').format(sites)}` : '';
  return `asked for ${count(addresses.length, 'picture')}${from} for`;
}

/** What was done, to follow who did it. Null for a script's run: its line has a time in it, and only the page knows the reader's time zone. */
function did(e: EventView, appName: string): string | null {
  const thing = e.kind ? singular(e.kind) : 'item';
  const rec = (e.after ?? e.before) as { data?: Record<string, unknown> } | null;
  const item = `${thing} “${recordTitle(rec?.data)}”`;
  switch (e.action) {
    case 'record.create':
      return `added ${item}`;
    case 'record.update':
      return `changed ${item}`;
    case 'record.delete':
      return `deleted ${item}`;
    case 'record.restore':
      return `brought back ${item}`;
    case 'record.purge':
      return `deleted ${item} for good`;
    case 'file.import':
      return `${asked((e.after as { addresses: string[] }).addresses)} ${appName}`;
    case 'app.create':
      return `created the app ${appName}`;
    case 'app.update':
      return `${upload(e.after as Upload | null)} ${appName}`;
    case 'app.publish':
      return `made ${appName} live${(e.after as { live_version?: number } | null)?.live_version ? ` (version ${(e.after as { live_version: number }).live_version})` : ''}`;
    case 'app.remove':
      return `removed the app ${appName}`;
    case 'identity.change': {
      // `after` holds the fields that changed; an icon is only marked.
      const fields = Object.keys(e.after ?? {});
      const described = fields.includes('about');
      if (described && fields.length === 1) return `changed the description of ${appName}`;
      return `changed the ${described ? 'name, look or description' : 'name or look'} of ${appName}`;
    }
    case 'brief.change':
      return `changed what ${appName} is for`;
    case 'kind.change':
      return `changed what ${appName} keeps`;
    case 'app.notify':
    case 'app.notify_unreached':
      return `sent a notification from ${appName}${e.action === 'app.notify' ? '' : ' that reached none of your devices'}${(e.after as { title?: string } | null)?.title ? `: “${(e.after as { title: string }).title}”` : ''}`;
    case 'app.safety_notice':
      return (e.after as { devices: number }).devices ? `${appName} needs a safety update` : 'reached none of your devices';
    case 'grants.change':
      return `changed what you can do in ${appName}`;
    case 'script.change':
      return `changed what ${appName} may do on its own`;
    case 'script.run':
      return null;
    case 'script.pause':
      return (e.after as { reason?: string } | null)?.reason === 'failures'
        ? `was paused after failing ${LIMITS.failures_to_pause} times in a row`
        : `paused ${scriptOf(appName)}`;
    case 'script.resume':
      return `started ${scriptOf(appName)} again`;
    // An agent changes what it keeps doing itself; the owner changes what their agents keep doing.
    case 'routine.change':
      return e.actor_type === 'agent' ? `changed what it keeps doing for ${appName}` : `changed what your agents keep doing for ${appName}`;
    case 'routine.claim':
      return `took on ${(e.after as { routine?: string } | null)?.routine ?? 'a routine'}`;
    case 'routine.release': {
      const { routine, agent } = (e.after ?? {}) as { routine?: string; agent?: string };
      return `took ${routine ?? 'a routine'} from ${agent ?? 'its agent'}`;
    }
    // A Handroll that was rolled back meets the events of a newer one. `never` keeps this from hiding one that has no words yet.
    default:
      e.action satisfies never;
      return `did something in ${appName}`;
  }
}

/** `appName` is the app's name now, or for a removed app the one its event kept. */
export const said = (e: EventView, appName: string): FeedEvent => ({ ...e, who: who(e, appName), did: did(e, appName) });
