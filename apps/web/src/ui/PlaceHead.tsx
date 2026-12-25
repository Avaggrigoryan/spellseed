import type { ComponentChildren } from 'preact';
import './place-head.css';

/** Title of a screen, and one or two sentences on what one does there, unless that is plain to see. */
export function PlaceHead({ title, children }: { title: string; children?: ComponentChildren }) {
  return (
    <header class="place-head">
      <h1>{title}</h1>
      {children && <p class="reading">{children}</p>}
    </header>
  );
}
