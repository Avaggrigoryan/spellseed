import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

let isFirst = true;

/**
 * The content of a screen: every screen has exactly one. A new screen starts at its top, for the eyes and for the
 * keyboard. Only the first one leaves the focus where the browser puts it, so that the skip link comes first.
 */
export function Main({ class: name, children }: { class?: string; children: ComponentChildren }) {
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!isFirst) {
      scrollTo(0, 0);
      // A form that starts in one of its fields has the focus already.
      if (!main.current!.contains(document.activeElement)) main.current!.focus({ preventScroll: true });
    }
    isFirst = false;
  }, []);
  return (
    <main id="main" class={name} ref={main} tabIndex={-1}>
      {children}
    </main>
  );
}
