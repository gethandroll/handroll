// Handroll's mark: a folded paper ribbon forming an "h" (two-tone: paper + fold creases).
// Coloured by style.css to match light/dark mode and the surface (page background vs vermilion bar).
export const Mark = ({ big }: { big?: boolean }) => (
  <svg class={big ? 'mark big' : 'mark'} viewBox="16 10 32 44" aria-hidden="true">
    <path class="crease" d="M16 47 26 32.6 16 54zM36.3 34 41 24 38 34zM38 34 48 34 38 39z" />
    <path class="paper" d="M16 10 26 10 26 32.6 16 47zM16 54 27 54 41 24 30 24zM41 24 48 34 38 34zM38 39 48 34 48 54 38 54z" />
  </svg>
);
