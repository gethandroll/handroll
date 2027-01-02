import type { CanLine } from '../../src/headline';

const ICONS: Record<CanLine['icon'], string> = {
  save: 'M4 5c0-4 16-4 16 0s-16 4-16 0v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0',
  clock: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3 2',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0',
  web: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  device: 'M4 7h4l2-3h4l2 3h4v13H4zM8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  phone: 'M7 2h10v20H7zM11 18h2',
  ai: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  same: 'M5 12l5 5L20 7',
};

/** What an app may do or what changes in it, a thing a line. Everything in it is text, whoever wrote it. */
export const Can = ({ lines, label }: { lines: CanLine[]; label?: string }) => (
  <ul class="can" aria-label={label}>
    {lines.map((l) => (
      <li>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={ICONS[l.icon]} />
        </svg>
        <span>
          {l.text}
          {l.note && [l.note].flat().map((n) => <small>{n}</small>)}
        </span>
      </li>
    ))}
  </ul>
);
