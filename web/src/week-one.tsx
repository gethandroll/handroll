import { useState } from 'preact/hooks';
import type { WeekOneBody } from '../../src/contract';
import { api, send, type Me } from './api';
import { inApp } from './native';
import { Problem, useAction } from './ui';
import { WEEK_ONE, WEEK_ONE_LEAD, type WeekOneAnswer } from './words';

/**
 * The one-time question on Apps in an owner's first week, shown while `/s/me` says `week_one`. Once it is answered or
 * put off with "Not now", the server stops offering it, and `me` says so here too, so it does not come back on this
 * visit when Apps is opened again.
 */
export function WeekOne({ me }: { me: Me }) {
  // The choices so far, by the field each is posted as. Setting it also redraws the card once it has gone.
  const [chosen, choose] = useState<Partial<WeekOneAnswer>>({});
  const act = useAction();
  if (!me.week_one || inApp()) return null; // it names a price, which the iOS app may not
  const post = (json: WeekOneBody) =>
    act.run(async () => {
      await send(api['week-one'].$post({ json }));
      me.week_one = false;
      choose({});
    });
  return (
    <section class="card">
      <h2>{WEEK_ONE_LEAD}</h2>
      {WEEK_ONE.map(([name, question, options]) => (
        <fieldset>
          <legend>{question}</legend>
          {options.map(([words, label]) => (
            <label class="check" key={label}>
              <input type="radio" name={name} onChange={() => choose({ ...chosen, [name]: label })} />
              {words}
            </label>
          ))}
        </fieldset>
      ))}
      <div class="row">
        <button disabled={!chosen.instead || !chosen.pay || act.busy} onClick={() => post(chosen as WeekOneAnswer)}>
          Send
        </button>
        <button class="link" disabled={act.busy} onClick={() => post({ dismissed: true })}>
          Not now
        </button>
      </div>
      <Problem>{act.error}</Problem>
    </section>
  );
}
