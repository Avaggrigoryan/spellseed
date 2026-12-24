import './mark.css';

/** The mark of the app: a squiggle that straightens and comes into leaf. Same drawing as public/icons/mark.svg. */
export function Mark() {
  return (
    <svg class="mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <rect class="mark-paper" width="32" height="32" />
      <path class="mark-stem" d="M2.8 21.5c1.7-7 4.3-7 6 0s4.3 7 6 0c.8-3.3 1.6-5.6 3.7-8.5" />
      <path class="mark-leaf" d="M15.5 17C14.5 8.5 19.5 3.8 29 3.8 29 12.8 24.5 18 15.5 17z" />
    </svg>
  );
}
