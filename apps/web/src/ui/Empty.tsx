import type { ComponentChildren } from 'preact';
import './empty.css';

/** What a screen shows while there is nothing to work on: why, and the way out. */
export function Empty({ title, children }: { title: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class="empty">
      <h2 class="empty-title">{title}</h2>
      {children}
    </div>
  );
}
