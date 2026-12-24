import type { ComponentChildren } from 'preact';
import './squiggle.css';

interface Props {
  /** Known words have no line. Going from unknown to known plays the release. */
  known: boolean;
  children: ComponentChildren;
}

/**
 * A word that is underlined as long as the dictionary does not know it.
 *
 * The line is for the eye. Say the same in words nearby: a count for a passage, "not in the list" for
 * a single word.
 */
export function Squiggle({ known, children }: Props) {
  return (
    <span class="squiggle" data-known={known || undefined}>
      {children}
    </span>
  );
}
