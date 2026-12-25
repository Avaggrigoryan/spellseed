import type { ComponentChildren } from 'preact';
import './part.css';

/** A part of a long page: what it is about at the start of the line, the rest beside it. */
export function Part({ title, children }: { title: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="part">
      <h3>{title}</h3>
      <div class="part-body">{children}</div>
    </section>
  );
}
