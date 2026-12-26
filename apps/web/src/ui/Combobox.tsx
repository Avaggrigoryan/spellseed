import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { AS_TYPED, Field } from './Field.tsx';
import { announce } from './Toasts.tsx';
import './combobox.css';

export interface ComboboxOption {
  id: string;
  label: ComponentChildren;
  note?: ComponentChildren;
}

interface Props {
  label: string;
  hint?: ComponentChildren;
  error?: string | undefined;
  value: string;
  /** The text changed: compute the new options. */
  onValue: (value: string) => void;
  options: ComboboxOption[];
  onChoose: (id: string) => void;
  /** Read out when the options change, "12 languages found". Shown in the list when there are none. */
  status: string;
}

/** A text field that offers matching entries while typing. */
export function Combobox({ label, hint, error, value, onValue, options, onChoose, status }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** What stands in the field was taken from the list, and there is nothing left to offer. */
  const chosen = useRef(value !== '');
  const shown = open && value.trim() !== '';
  const at = Math.min(active, options.length - 1);

  useEffect(() => {
    if (!shown) return;
    // Not for every letter: wait until the typing pauses.
    const timer = setTimeout(() => announce(status), 600);
    return () => clearTimeout(timer);
  }, [shown, status]);

  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at, shown]);

  useLayoutEffect(() => {
    if (!shown) return;
    const onClick = ({ target }: MouseEvent) => {
      if (!box.current?.contains(target as Node)) setOpen(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [shown]);

  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    chosen.current = true;
    onChoose(option.id);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!shown) setOpen(true);
      else setActive((at + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % Math.max(1, options.length));
    } else if (event.key === 'Enter' && shown && options.length > 0) {
      event.preventDefault();
      choose(at);
    } else if (event.key === 'Escape' && shown) {
      // Closes the list only, not the dialog around it.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <div class="combobox" ref={box}>
          <input
            {...control}
            class="input"
            role="combobox"
            {...AS_TYPED}
            aria-autocomplete="list"
            aria-expanded={shown}
            aria-controls={`${control.id}-list`}
            aria-activedescendant={shown && at >= 0 ? `${control.id}-${at}` : undefined}
            value={value}
            onInput={(event) => {
              chosen.current = false;
              setOpen(true);
              setActive(0);
              onValue(event.currentTarget.value);
            }}
            onKeyDown={onKeyDown}
            // Whoever comes back to a name that was not chosen yet finds the list again.
            onClick={() => !chosen.current && setOpen(true)}
            // Only when another field or button is in use now. An iPhone takes the focus away before a tap on the list counts, and
            // also when its keyboard is put away. The same goes for a look at another window, perhaps to look the name up.
            onBlur={({ relatedTarget }) => relatedTarget && !list.current?.contains(relatedTarget as Node) && setOpen(false)}
          />
          {shown && (
            <div class="combobox-list" ref={list}>
              {options.length === 0 && <p class="combobox-empty">{status}</p>}
              <div role="listbox" id={`${control.id}-list`} aria-label={label}>
                {options.map((option, index) => (
                  <div
                    key={option.id}
                    id={`${control.id}-${index}`}
                    class="combobox-option"
                    role="option"
                    aria-selected={index === at}
                    // Keeps the focus in the field where a mouse is used.
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => choose(index)}
                  >
                    <span>{option.label}</span>
                    {option.note && <span class="combobox-note">{option.note}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Field>
  );
}
