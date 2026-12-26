import { useLayoutEffect, useRef } from 'preact/hooks';
import './tabs.css';

interface Props {
  /** Names the row for screen readers. */
  label: string;
  items: { href: string; label: string; current: boolean }[];
}

/**
 * The places of a project. They have addresses, so these are links and not an ARIA tab list.
 * On a phone the row scrolls and keeps the current place in view.
 */
export function Tabs({ label, items }: Props) {
  const row = useRef<HTMLElement>(null);
  const current = items.findIndex((item) => item.current);

  useLayoutEffect(() => {
    const link = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (!row.current || !link) return;
    // Not scrollIntoView: that would move the page as well.
    const { left, width } = link.getBoundingClientRect();
    const box = row.current.getBoundingClientRect();
    row.current.scrollBy({ left: left + width / 2 - (box.left + box.width / 2) });
  }, [current]);

  return (
    <nav class="tabs" aria-label={label} ref={row}>
      <ul>
        {items.map((item) => (
          <li key={item.href}>
            <a class="tab" href={item.href} aria-current={item.current ? 'page' : undefined} data-label={item.label}>
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
