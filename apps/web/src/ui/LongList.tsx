import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import './list.css';

interface Props<T> {
  /** Names the list for screen readers. */
  label: string;
  items: ArrayLike<T>;
  keyOf: (item: T, index: number) => string | number;
  children: (item: T, index: number) => ComponentChildren;
  /** All rows are equally high, in pixels at the default text size. */
  rowHeight?: number;
  /** Height of the window onto the list, any CSS length. Not in `dvh`: that changes on phones whenever somebody scrolls. */
  height?: string;
  /** Told which rows are built, from `first` up to but not including `last`: for rows that have to be fetched. */
  onView?: (first: number, last: number) => void;
}

/** Rows kept outside the window on each side, so that quick scrolling shows no holes. */
const MARGIN = 8;

/** A list of any length that only builds the rows in view. 100,000 words cost as much as 30. */
export function LongList<T>({ label, items, keyOf, children, rowHeight = 56, height = '60svh', onView }: Props<T>) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ first: 0, last: 30 });
  // Rows grow with the text size of the browser, otherwise large text would be cut off.
  const [scale, setScale] = useState(1);
  const row = Math.round(rowHeight * scale);

  useLayoutEffect(() => {
    const element = box.current!;
    const update = () => {
      const size = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      setScale(size);
      const step = Math.round(rowHeight * size);
      const first = Math.max(0, Math.floor(element.scrollTop / step) - MARGIN);
      const last = Math.ceil((element.scrollTop + element.clientHeight) / step) + MARGIN;
      setView((old) => (old.first === first && old.last === last ? old : { first, last }));
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [rowHeight]);

  useEffect(() => onView?.(view.first, view.last), [view]);

  const last = Math.min(items.length, view.last);
  const rows: ComponentChildren[] = [];
  for (let index = Math.min(view.first, last); index < last; index++) {
    const item = items[index] as T;
    rows.push(
      <li key={keyOf(item, index)} style={{ top: `${index * row}px`, height: `${row}px` }} aria-setsize={items.length} aria-posinset={index + 1}>
        {children(item, index)}
      </li>,
    );
  }
  return (
    <div class="long-list" ref={box} style={{ height }} tabIndex={0} role="region" aria-label={label}>
      <ul style={{ height: `${items.length * row}px` }}>{rows}</ul>
    </div>
  );
}
