import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { CrossButton } from './Button.tsx';
import './dialog.css';

interface Props {
  title: ComponentChildren;
  /** Called for Escape, the cross and Android's back gesture. The parent then stops rendering the dialog. */
  onClose: () => void;
  children: ComponentChildren;
}

/**
 * A modal question. Render it while it is open. The browser keeps the focus inside and gives it back.
 * Put the buttons into `<div class="dialog-actions">`, the one that goes ahead first.
 */
export function Dialog({ title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const element = dialog.current!;
    const before = document.activeElement;
    element.showModal();
    // The browser picks the cross, which is right for a question. Where something is to be filled in, start there.
    element.querySelector<HTMLElement>('.dialog-body :is(input, select, textarea)')?.focus();
    return () => {
      element.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  return (
    <dialog
      class="dialog"
      ref={dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div class="dialog-head">
        <h2 id={id}>{title}</h2>
        <CrossButton onClick={onClose} />
      </div>
      <div class="dialog-body">{children}</div>
    </dialog>
  );
}
