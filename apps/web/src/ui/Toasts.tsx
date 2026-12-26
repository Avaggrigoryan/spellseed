import { effect, signal } from '@preact/signals';
import { t } from '../i18n/index.ts';
import { Button } from './Button.tsx';
import './notice.css';

export interface ToastAction {
  label: string;
  run: () => void;
  /** Reads signals. When it turns false, the message goes. */
  isPossible?: () => boolean;
}

interface ToastItem {
  id: number;
  text: string;
  action: ToastAction | undefined;
}

const toasts = signal<ToastItem[]>([]);
/** Text for screen readers only, for changes that are plain to see. */
const spoken = signal('');
let nextId = 1;

const dismiss = (id: number) => {
  toasts.value = toasts.value.filter((toast) => toast.id !== id);
};

effect(() => {
  const possible = toasts.value.filter(({ action }) => action?.isPossible?.() ?? true);
  if (possible.length < toasts.value.length) toasts.value = possible;
});

/** Says that something happened, and can offer one way to react. One with an action stays until it is used or closed. */
export function toast(text: string, action?: ToastAction): void {
  const id = nextId++;
  // Two at most: more would cover the work.
  toasts.value = [...toasts.value.slice(-1), { id, text, action }];
  if (!action) setTimeout(() => dismiss(id), Math.max(4000, text.length * 90));
}

/** Tells screen readers about a change without showing anything. */
export function announce(text: string): void {
  // The same text twice would not be read again, so make it differ by something nobody hears.
  spoken.value = text === spoken.value ? `${text}\u00a0` : text;
}

/** Rendered once, by the app. */
export function Toasts() {
  return (
    <>
      <div class="visually-hidden" role="status" aria-live="polite">
        {spoken}
      </div>
      <div class="toasts" role="status" aria-live="polite">
        {toasts.value.map(({ id, text, action }) => (
          <div class="toast" key={id}>
            <span>{text}</span>
            {action && (
              <span class="row">
                <Button
                  kind="quiet"
                  onClick={() => {
                    dismiss(id);
                    action.run();
                  }}
                >
                  {action.label}
                </Button>
                <Button kind="quiet" onClick={() => dismiss(id)}>
                  {t('common.close')}
                </Button>
              </span>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
