// The worker that works throws out (physics.js), so that the page goes on drawing meanwhile.
import RAPIER from '/_handroll/lib/rapier3d@0.21.0/index.js';
import { fly, pour } from './physics.js';

addEventListener('message', ({ data: { id, thrown, poured } }) => {
  const flight = thrown ? fly(RAPIER, thrown) : pour(RAPIER, poured);
  postMessage({ id, flight }, flight ? { transfer: [flight.frames.buffer] } : {});
});
// Heard only now that the engine has started: what is sent before would reach nobody.
postMessage({ ready: true });
