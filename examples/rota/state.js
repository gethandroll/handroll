// What every screen reads: the home as its records tell it now, and who this phone is for.
import { homeOf } from './home.js';

/** What this phone keeps by itself, for each account apart: two people who use one phone never find each other's. */
export const local = {
  account: 'nobody',
  /** What this page has kept before Handroll said whose phone it is, with what was there before it. Null once it has. */
  early: new Map(),
  get(name, or = null) {
    try {
      return JSON.parse(localStorage.getItem(`rota.${this.account}.${name}`)) ?? or;
    } catch {
      return or;
    }
  },
  set(name, value) {
    if (this.early && !this.early.has(name)) this.early.set(name, this.get(name));
    try {
      if (value === null) localStorage.removeItem(`rota.${this.account}.${name}`);
      else localStorage.setItem(`rota.${this.account}.${name}`, JSON.stringify(value));
    } catch {}
  },
  /**
   * Handroll has said whose phone it is. What was typed on this page before that is theirs. What the last one had left here
   * stays that person's, but where nobody was known.
   */
  is(account) {
    const { early } = this;
    this.early = null;
    if (account === this.account) return;
    const moved = [];
    if (early) {
      const names = this.account === 'nobody' ? this.names() : [...early].filter(([, before]) => before === null).map(([name]) => name);
      for (const name of names) {
        moved.push([name, this.get(name)]);
        this.set(name, null);
      }
    }
    this.account = account;
    for (const [name, value] of moved) this.set(name, value);
  },
  names() {
    const start = `rota.${this.account}.`;
    try {
      return Object.keys(localStorage).filter((key) => key.startsWith(start)).map((key) => key.slice(start.length));
    } catch {
      return [];
    }
  },
};

export const app = {
  store: null,
  tab: 'today',
  home: homeOf([], Date.now()),
  /** The accounts that use the app, `{id, name, left}`, as Handroll last said; the owner's id is null. */
  accounts: [],
  /** Draws the screen again. */
  draw: () => {},
  go: () => {},
};

/** How a person's record names an account: Handroll gives the owner no id. */
export const accountOf = (id) => id ?? 'owner';
/** Works the home out again from the records and the time now. */
export const look = () => (app.home = homeOf(app.store.view(), Date.now()));

/** The person of this account, or null: nobody has said, or everybody uses this phone. */
export function me() {
  if (local.get('shared')) return null;
  return app.home.living.find((p) => p.account === local.account)?.id ?? null;
}
export const shared = () => local.get('shared') === true;
export const nameOf = (id) => app.home.person.get(id)?.name ?? 'Somebody';
export const pieceOf = (id) => app.home.person.get(id);
/** The name of an account, for "Ben changed it". */
export function accountName(id) {
  const known = app.home.people.find((p) => p.account === accountOf(id));
  return known?.name ?? app.accounts.find((a) => a.id === (id ?? null))?.name ?? 'Somebody else';
}
