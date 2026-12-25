import { Fragment, type ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import './menu.css';

export interface MenuItem {
  label: ComponentChildren;
  run: () => void;
  disabled?: boolean;
  /** Draws a line above, to set off a different kind of action. */
  apart?: boolean;
}

/** A button that opens a short list of actions. Arrow keys move, Escape closes, as in every menu. */
export function Menu({ label, items }: { label: ComponentChildren; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  const entries = () => [...box.current!.querySelectorAll<HTMLButtonElement>('.menu-item:not(:disabled)')];
  const trigger = () => box.current!.querySelector('button')!;
  const close = (focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) trigger().focus();
  };

  useLayoutEffect(() => {
    if (!open) return;
    entries()[0]?.focus();
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const target = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[event.key];
    if (target !== undefined) {
      event.preventDefault();
      list[(target + list.length) % list.length]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') close(false);
  };

  return (
    <div class="menu" ref={box} onKeyDown={onKeyDown}>
      <MenuTrigger id={id} open={open} onClick={() => setOpen(!open)}>
        {label}
      </MenuTrigger>
      {open && (
        <div class="menu-list" role="menu" aria-labelledby={id}>
          {items.map((item, index) => (
            <Fragment key={index}>
              {item.apart && <hr class="menu-line" />}
              <button
                type="button"
                role="menuitem"
                class="menu-item"
                tabIndex={-1}
                disabled={item.disabled}
                onClick={() => {
                  close(true);
                  item.run();
                }}
              >
                {item.label}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

function MenuTrigger({ id, open, onClick, children }: { id: string; open: boolean; onClick: () => void; children: ComponentChildren }) {
  return (
    <button type="button" id={id} class="button" aria-haspopup="menu" aria-expanded={open} onClick={onClick}>
      {children}
    </button>
  );
}
