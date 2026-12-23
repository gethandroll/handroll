import type { ComponentChildren } from 'preact';

/** In place of an ask box inside the iOS app, where no app is made or changed: the person asks in the agent's own app. */
export const AskThere = ({ id, children }: { id?: string; children: ComponentChildren }) => (
  <p class="muted" id={id} tabIndex={id ? -1 : undefined}>
    {children} ask the AI agent you connected, in its own app. What it makes waits here for your approval.
  </p>
);
