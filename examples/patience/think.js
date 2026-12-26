// The search for ways on, off the page's thread: on a rare table it takes a second on a slow phone, and a drag must not wait.
import { waysOn } from './rules.js';

onmessage = ({ data: { id, table } }) => postMessage({ id, ways: waysOn(table) });
