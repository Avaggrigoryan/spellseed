import type { ComponentChildren } from 'preact';
import { t } from '../i18n/index.ts';
import { CrossButton } from './Button.tsx';
import { Icon } from './Icon.tsx';
import './notice.css';

interface Props {
  /** "problem": something needs an answer or went wrong. */
  kind?: 'note' | 'problem' | 'done';
  title?: ComponentChildren;
  children?: ComponentChildren;
  /** Adds a cross, for notes that need not be seen again. */
  onClose?: () => void;
}

const KINDS = {
  note: { icon: 'note', name: 'common.note' },
  problem: { icon: 'problem', name: 'common.problem' },
  done: { icon: 'check', name: 'common.done' },
} as const;

/** Stays on the page as long as it is true. For messages that pass, see toast(). */
export function Notice({ kind = 'note', title, children, onClose }: Props) {
  return (
    <div class={`notice notice-${kind}`} role={kind === 'problem' ? 'alert' : undefined}>
      <Icon name={KINDS[kind].icon} />
      <div class="notice-body">
        <span class="visually-hidden">{t(KINDS[kind].name)}</span>
        {title && <p class="notice-title">{title}</p>}
        {children}
      </div>
      {onClose && <CrossButton onClick={onClose} />}
    </div>
  );
}
