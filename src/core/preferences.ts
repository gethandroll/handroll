// "How I like my apps": one note in the owner's own words. Every agent the owner connects reads it beside the list of
// their apps; nothing an app runs can. It is the owner's typing, like an ask box, so only a signed-in owner writes it:
// a note an agent could write would be one agent instructing every later one.
import { CoreError, LIMITS, type PreferencesCore } from '../contract';
import { DEFAULT_GATES } from './auth';
import { owned } from './db';

export const preferences: PreferencesCore = {
  async get(env, actor) {
    // An installed app, a preview and a script act for one app. The note is about all of the owner's apps and is not
    // theirs to read: a page or a script could otherwise send it wherever the app may send things.
    if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'Only the owner and their agents can read this');
    return (await owned(env, actor.owner).prepare('SELECT preferences FROM settings WHERE owner = ?').bind(actor.owner).first<string>('preferences')) ?? '';
  },

  async set(env, actor, text) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can change how they like their apps');
    if (typeof text !== 'string') throw new CoreError(422, 'invalid', 'preferences must be text', { field: 'preferences' });
    // A browser sends a line break as two characters and counts it as one, so the count here is the one the screen shows.
    const words = text.replaceAll('\r\n', '\n').trim();
    if (words.length > LIMITS.preferences_chars)
      throw new CoreError(
        422,
        'invalid',
        `Keep it to ${LIMITS.preferences_chars.toLocaleString('en-US')} characters or fewer. It is ${words.length.toLocaleString('en-US')} now.`,
        {
          field: 'preferences',
        },
      );
    // An owner who never changed an approval rule may have no row yet: it starts with the default rules.
    await owned(env, actor.owner)
      .prepare('INSERT INTO settings (owner, gates, preferences) VALUES (?, ?, ?) ON CONFLICT (owner) DO UPDATE SET preferences = excluded.preferences')
      .bind(actor.owner, JSON.stringify(DEFAULT_GATES), words)
      .run();
    return words;
  },
};
