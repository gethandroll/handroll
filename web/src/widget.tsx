import type { FunctionComponent } from 'preact';

/**
 * "Add widget", for a live app that has a home screen widget, which whoever places this has checked: only inside Handroll's Android app, which can ask the phone
 * to place one. Not built yet, so it shows nothing.
 */
export const AddWidget: FunctionComponent<{ app: { id: string; name: string } }> = () => null;
