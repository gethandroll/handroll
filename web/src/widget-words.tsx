import type { FunctionComponent } from 'preact';
import type { AppDetail, WidgetGrant } from '../../src/contract';

/**
 * What a request puts on the home screen, in the words the owner approves: what the widget shows, that anyone who sees
 * the phone can see it, and what a tap changes. `app` is the app as it is, null for a new one or once decided.
 * Not written yet, so it shows nothing.
 */
export const WidgetWords: FunctionComponent<{ after: WidgetGrant | null; app: AppDetail | null; name: string }> = () => null;
