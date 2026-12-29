import type { WidgetsCore } from '../contract';

// What a home screen widget shows, and the one change a tap on it makes. Not built yet.
export const widgets: WidgetsCore = {
  view: () => Promise.reject(new Error('widgets.view is not built')),
  tap: () => Promise.reject(new Error('widgets.tap is not built')),
};
