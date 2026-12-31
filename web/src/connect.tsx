import { useEffect, useRef, useState } from 'preact/hooks';
import type { ConnectStep } from '../../src/super/connect';
import { api, send, type Agent } from './api';
import { OUT, inApp } from './native';
import { CopyBox, useCopy } from './ui';

// The inside of the "Connect an agent" card (ConnectCard in ui.tsx), loaded when the card is first shown. The agents and
// their steps come from the server, which keeps their text out of the super app's JavaScript.

const ask = () => send(api.connect.$get());
type Answer = Awaited<ReturnType<typeof ask>>;
type Guide = Answer['agents'][number];

// What was asked for and picked stays for the visit, so a card that comes back is as it was left.
let asked: Promise<Answer> | undefined;
let picked = '';
const load = () => (asked ??= ask().catch((e) => ((asked = undefined), Promise.reject(e))));

/**
 * The steps that go with a connected agent. It names itself, sometimes with more after the name, as in "Claude Code
 * (handroll)", so the last that fits is it: the list has Claude before Claude Code. One that fits none is taken to be the
 * one just picked, else any other.
 */
export function guideOf(agents: Guide[], agent: Agent, pick = picked): Guide {
  const last = (fits: (g: Guide) => unknown) => agents.filter(fits).at(-1);
  return last((g) => agent.name.startsWith(g.name)) ?? last((g) => g.id === agent.opens) ?? last((g) => g.id === pick) ?? agents.at(-1)!;
}

/** What is left to do in an agent that has just connected. */
export const nextIn = (agent: Agent) => load().then((a) => guideOf(a.agents, agent).next);

export interface CardProps {
  /** The card's heading, where it is not "Connect an agent". */
  title?: string;
  /** An agent that connected while the page was open. The card's heading says so. */
  joined?: Agent;
  /** Shows the agents to pick from again. */
  again?: () => void;
  /** The account has as many agents as it may. */
  full?: boolean;
}

/** The card's inside with what it shows already in hand, so that it is drawn whole. */
export async function card() {
  const answer = await load();
  return ({ joined, again, full }: CardProps) =>
    joined ? (
      <Connected guide={guideOf(answer.agents, joined)} starter={answer.starter} again={again} />
    ) : full ? (
      <Full says={answer.words.full} />
    ) : (
      <Picker {...answer} />
    );
}

/** Words with the parts between `**` in bold. */
const Says = ({ text }: { text: string }) => <>{text.split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}</>;

// The iOS app opens other sites in a sheet with no sign-ins, so there an agent opens by the way out to the browser.
const Out = ({ url, label }: { url: string; label: string }) =>
  inApp() ? (
    <a class="button action" href={`${OUT}agent=${picked}`}>
      {label}
    </a>
  ) : (
    <a class="button action" href={url} target="_blank" rel="noopener">
      {label}
    </a>
  );

/** A button that copies, and says under itself how that went. `beside` stands before it in its row. */
function CopyButton({ value, label, done, beside }: { value: string; label: string; done?: string; beside?: Guide['steps'][number]['open'] }) {
  const { note, copy } = useCopy(value, done);
  return (
    <>
      <div class="row">
        {beside && <Out {...beside} />}
        <button type="button" class={beside ? 'plain' : 'action'} onClick={copy}>
          {label}
        </button>
      </div>
      <p class="muted" role="status">
        {note}
      </p>
    </>
  );
}

const Step = ({ says, open, copy, note }: ConnectStep) => (
  <li>
    <p>
      <Says text={says} />
    </p>
    {!copy ? (
      open && <Out {...open} />
    ) : copy.kind === 'address' || copy.kind === 'client-id' ? (
      <CopyBox value={copy.value} label={copy.kind === 'address' ? 'Handroll’s address' : 'Client ID'} buttonLabel={copy.button} />
    ) : (
      <div class="paste">
        {copy.kind === 'message' ? <p>{copy.value}</p> : <pre tabIndex={0}>{copy.value}</pre>}
        <CopyButton value={copy.value} label={copy.button} beside={open} />
      </div>
    )}
    {note && <p class="muted">{note}</p>}
  </li>
);

/** A tile for each agent, and every step for the one picked. */
function Picker({ agents, words }: Answer) {
  const [id, pick] = useState(picked);
  const tiles = useRef<HTMLFieldSetElement>(null);
  const guide = agents.find((g) => g.id === id);
  const first = useRef(!guide);
  // The first pick brings the tiles to the top, so that the steps under them are in view too.
  useEffect(() => {
    if (guide && first.current) tiles.current!.scrollIntoView();
    first.current = !guide;
  }, [!guide]);
  return (
    <>
      <p>{words.intro}</p>
      <fieldset class="agents" ref={tiles}>
        <legend>Which one do you use?</legend>
        <div class="tiles">
          {agents.map((g) => (
            <label key={g.id}>
              <input type="radio" name="agent" checked={g.id === id} onChange={() => pick((picked = g.id))} />
              {g.logo && <img src={`/agents/${g.logo}`} alt="" onError={(e) => e.currentTarget.remove()} />}
              {g.name}
            </label>
          ))}
        </div>
      </fieldset>
      {guide && (
        <section class="guide" aria-labelledby="guide-title">
          <h3 id="guide-title">Add Handroll to {guide.id === 'other' ? 'your agent' : guide.name}</h3>
          <p class="needs-first">{guide.needs}</p>
          {guide.steps.length > 0 && (
            <>
              {/* Each agent's own list, so that a "Copied." does not stay for the next one. */}
              <ol class="numbered" key={guide.id}>
                {guide.steps.map((s, i) => (
                  <Step key={i} {...s} />
                ))}
              </ol>
              <p>
                <Says text={words.back} />
              </p>
            </>
          )}
          {/* The help pages name prices, which the iOS app's own view may not. */}
          {!inApp() && (
            <p class="muted">
              Stuck? <a href={guide.help}>See the help page</a>.
            </p>
          )}
        </section>
      )}
    </>
  );
}

function Connected({ guide, starter, again }: { guide: Guide; starter: string; again?: () => void }) {
  return (
    <>
      <p>{guide.next}</p>
      {/* No app is asked for inside the iOS app. */}
      {!inApp() && (
        <CopyButton
          value={starter}
          label="Copy a first message"
          done="Copied. Paste it in a new chat."
          beside={guide.start ? { url: guide.start, label: `Start in ${guide.name}` } : undefined}
        />
      )}
      <button type="button" class="link" onClick={again}>
        Connect another agent
      </button>
    </>
  );
}

/** Said before anyone starts, since the agent would be turned away only after every step. */
const Full = ({ says }: { says: string[] }) => (
  <div class="problem">
    <div>
      {says.map((line) => (
        <p key={line}>
          <Says text={line} />
        </p>
      ))}
    </div>
  </div>
);
