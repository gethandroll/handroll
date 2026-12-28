// The opponent thinks here, off the page's own thread, so that the table stays smooth while it does.
import { plan } from './ai.js';

addEventListener('message', ({ data: { id, game, level, seed } }) => postMessage({ id, plan: plan(game, level, seed) }));
