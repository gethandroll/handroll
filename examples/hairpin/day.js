// Makes the road of the day off the page's own thread, since proving it means driving it many times.
import { roadOfTheDay } from './roads.js';

addEventListener('message', ({ data }) => {
  const { laid: _, ...road } = roadOfTheDay(data);
  postMessage(road);
});
