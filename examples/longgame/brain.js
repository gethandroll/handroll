// The page's side of the computer player: asks the worker (engine.js) and gives a promise of its answer.
let worker;
let asked = 0;
const waiting = new Map();

function begin() {
  worker = new Worker('engine.js', { type: 'module' });
  worker.onmessage = ({ data: { id, part, error, answer } }) => {
    const one = waiting.get(id);
    if (!one) return;
    if (part) return void one.tell?.(part);
    waiting.delete(id);
    if (error) one.fail(new Error(error));
    else one.done(answer);
  };
  // It could not start, or stopped: every question fails, and the next one starts it again.
  worker.onerror = (e) => {
    e.preventDefault?.();
    worker = undefined;
    for (const one of waiting.values()) one.fail(new Error('The computer player stopped.'));
    waiting.clear();
  };
}

/** Asks one thing: 'move', 'best' or 'game', as ASKS in engine.js has them. `tell` hears how far a long one is. */
export function ask(what, about, tell) {
  if (!worker) begin();
  const id = ++asked;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail, tell });
    worker.postMessage({ id, ask: what, ...about });
  });
}
