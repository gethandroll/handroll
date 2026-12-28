import { html } from 'hono/html';
import type { Reach } from './contract';

// The choice of which apps an agent may reach, as it stands on the consent page (src/mcp/consent.ts) and on the agent's own
// page from Settings (src/super/reach.ts). Plain fields, so each page's own form and script carry it.

/** One of the owner's apps to tick. `stops` says what unticking it stops, for an agent that has it now. */
export interface ReachApp {
  id: string;
  name: string;
  stops?: string;
}

export const REACH_STYLE = `
  .reach { border: 0; margin: 1.25rem 0; padding: 0; text-align: left; }
  .reach legend { padding: 0; font-weight: 600; }
  .reach label { display: flex; gap: 12px; align-items: flex-start; min-height: 44px; margin: 0; padding: 8px 0; font-weight: 400; overflow-wrap: anywhere; }
  .reach input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: var(--text); }
  .reach .some { margin: 0; padding: 0 0 0 36px; list-style: none; }
  .reach .some .note { margin: 0 0 8px 36px; }
  .reach:has([value='all']:checked) .some { display: none; }
`;

/** The fields: `reach` is "all" or "some", and each ticked app is an `app`. `reach` is what the agent has now, or starts from. */
export const reachFields = (apps: ReachApp[], reach: Reach) =>
  html`<fieldset class="reach">
    <legend>Which apps can it reach?</legend>
    <label
      ><input
        type="radio"
        name="reach"
        value="all"
        ${reach === null ? 'checked' : ''}
      /><span>Every app, and those you add later</span></label
    >
    <label
      ><input
        type="radio"
        name="reach"
        value="some"
        ${reach === null ? '' : 'checked'}
      /><span>Only these apps, and those it makes</span></label
    >
    <ul class="some">
      ${
        apps.length
          ? apps.map(
              (app) =>
                html`<li>
                  <label
                    ><input
                      type="checkbox"
                      name="app"
                      value="${app.id}"
                      ${reach?.includes(app.id) ? 'checked' : ''}
                      ${app.stops ? html`aria-describedby="stops-${app.id}"` : ''}
                    /><span>${app.name}</span></label
                  >
                  ${app.stops ? html`<p class="note" id="stops-${app.id}">${app.stops}</p>` : ''}
                </li>`,
            )
          : html`<li class="note">You have no apps yet.</li>`
      }
    </ul>
  </fieldset>`;
