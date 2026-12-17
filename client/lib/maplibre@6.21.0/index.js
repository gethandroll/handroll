// MapLibre with its worker set: a `blob:` worker is refused by an app page's policy, so the worker is the file served
// beside this one. A page links maplibre.css itself.
import { setWorkerUrl } from 'maplibre-gl';

setWorkerUrl(new URL('./worker.js', import.meta.url).href);

export * from 'maplibre-gl';
