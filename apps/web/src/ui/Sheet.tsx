import type { ComponentChildren } from 'preact';
import './sheet.css';

interface Props {
  /** Of the text on the page: the margin line is on the side where its lines begin. */
  direction: 'ltr' | 'rtl';
  class?: string;
  children: ComponentChildren;
}

/** A page of the exercise book. Text inside stands on printed lines. Give the text itself its `lang`. */
export function Sheet({ direction, class: extra, children }: Props) {
  return (
    <div class={`sheet${extra ? ` ${extra}` : ''}`} dir={direction}>
      {children}
    </div>
  );
}
