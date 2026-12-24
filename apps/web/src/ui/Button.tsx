import type { ComponentChildren } from 'preact';
import { t } from '../i18n/index.ts';
import { Icon, type IconName } from './Icon.tsx';
import './button.css';

type Kind = 'primary' | 'secondary' | 'quiet';

interface Look {
  /** One primary button per screen at most: the step that comes next. */
  kind?: Kind;
  large?: boolean;
  icon?: IconName;
  children: ComponentChildren;
}

function classes(kind: Kind, large: boolean | undefined): string {
  if (kind === 'quiet') return 'button-quiet';
  return `button${kind === 'primary' ? ' button-primary' : ''}${large ? ' button-large' : ''}`;
}

interface ButtonProps extends Look {
  onClick?: (event: MouseEvent) => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  /** For buttons that stay pressed. */
  pressed?: boolean;
  /** When the visible words are not enough on their own, for example "Remove" in a list. Must contain them. */
  label?: string;
  form?: string;
}

export function Button({ kind = 'secondary', large, icon, children, onClick, type = 'button', disabled, pressed, label, form }: ButtonProps) {
  return (
    <button
      type={type}
      class={classes(kind, large)}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={label}
      form={form}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** Looks like a button and goes somewhere. */
export function ButtonLink({ kind = 'secondary', large, icon, children, href }: Look & { href: string }) {
  return (
    <a class={classes(kind, large)} href={href}>
      {icon && <Icon name={icon} />}
      {children}
    </a>
  );
}

/** Closes what it stands in. */
export function CrossButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" class="cross-button" aria-label={t('common.close')} onClick={onClick}>
      <Icon name="cross" />
    </button>
  );
}
