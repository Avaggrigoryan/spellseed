import type { ComponentChildren, Ref } from 'preact';
import { useId } from 'preact/hooks';
import { t } from '../i18n/index.ts';
import { Icon } from './Icon.tsx';
import './field.css';

interface FieldProps {
  label: ComponentChildren;
  hint?: ComponentChildren;
  /** Says what is wrong and what to do. Shown with an icon and tied to the control. */
  error?: string | undefined;
  optional?: boolean;
  /** Receives what the control needs so that label, hint and error belong to it. */
  children: (control: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': boolean }) => ComponentChildren;
}

export function Field({ label, hint, error, optional, children }: FieldProps) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div class="field">
      <label class="field-label" for={id}>
        {label}
        {optional && <span class="field-optional"> ({t('common.optional')})</span>}
      </label>
      {hint && (
        <div class="field-hint" id={`${id}-hint`}>
          {hint}
        </div>
      )}
      {children({ id, 'aria-describedby': described, 'aria-invalid': Boolean(error) })}
      <FieldError id={`${id}-error`} text={error} />
    </div>
  );
}

export function FieldError({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null;
  return (
    <div class="field-error" id={id}>
      <Icon name="problem" />
      <span>{text}</span>
    </div>
  );
}

type Common = Omit<FieldProps, 'children'> & {
  value: string;
  onValue: (value: string) => void;
};

interface TextProps extends Common {
  /** Set for text in the user's language: larger type, and no spell checker of another language. */
  user?: { lang: string; dir: 'ltr' | 'rtl' };
  placeholder?: string;
  maxLength?: number;
  /**
   * Only for the name of the person who is typing: the browser may offer it, and WCAG 1.3.5 asks for it. The field is then called
   * so, too. Without that, Firefox files what it remembers under the `id`: here a number that is another one the next time, and
   * that fields of quite different websites may have.
   */
  autocomplete?: 'name';
  /** When the field is left: the moment to put the value into the project. */
  onBlur?: () => void;
}

/**
 * Firefox and Chrome remember what was typed into a field, and on another day they lay a list of it over the buttons below.
 * They also keep it when the project is gone.
 */
const NOT_KEPT = { autocomplete: 'off' } as const;

/**
 * For fields that take words of the user's language. Phones and browsers only know other languages, so they should leave
 * every word as it is typed. `autoCorrect` needs its capital letter: as `autocorrect`, Preact would set the property of
 * that name, which is a yes or no, and takes the text "off" for a yes.
 */
export const AS_TYPED = { ...NOT_KEPT, spellcheck: false, autocapitalize: 'none', autoCorrect: 'off' } as const;

const ownProps = (user: TextProps['user']) => (user ? { ...user, ...AS_TYPED, class: 'input input-user' } : { ...NOT_KEPT, class: 'input' });

export function TextField({
  label, hint, error, optional, value, onValue, user, inputRef, ...rest
}: TextProps & { inputRef?: Ref<HTMLInputElement>; inputMode?: 'text' | 'numeric' | 'decimal' | 'url' }) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional}>
      {(control) => (
        <input {...ownProps(user)} {...rest} {...control} name={rest.autocomplete} ref={inputRef} value={value} onInput={(event) => onValue(event.currentTarget.value)} />
      )}
    </Field>
  );
}

export function TextArea({ label, hint, error, optional, value, onValue, user, ...rest }: TextProps & { rows?: number }) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional}>
      {(control) => (
        <textarea {...ownProps(user)} {...rest} {...control} value={value} onInput={(event) => onValue(event.currentTarget.value)} />
      )}
    </Field>
  );
}

export function SelectField({ label, hint, error, optional, value, onValue, options }: Common & { options: { value: string; label: string }[] }) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional}>
      {(control) => (
        <select class="input" {...control} value={value} onChange={(event) => onValue(event.currentTarget.value)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface CheckboxProps {
  label: ComponentChildren;
  hint?: ComponentChildren;
  checked: boolean;
  onChecked: (checked: boolean) => void;
  disabled?: boolean;
}

export function Checkbox({ label, hint, checked, onChecked, disabled }: CheckboxProps) {
  const id = useId();
  return (
    <label class="choice">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        // The hint would be read twice if it were a part of the name, too.
        aria-labelledby={hint ? `${id}-label` : undefined}
        aria-describedby={hint ? id : undefined}
        onChange={(event) => onChecked(event.currentTarget.checked)}
      />
      <span id={`${id}-label`}>{label}</span>
      {hint && (
        <span class="field-hint" id={id}>
          {hint}
        </span>
      )}
    </label>
  );
}

interface RadioGroupProps<T extends string> {
  legend: ComponentChildren;
  value: T;
  onValue: (value: T) => void;
  options: { value: T; label: ComponentChildren }[];
}

export function RadioGroup<T extends string>({ legend, value, onValue, options }: RadioGroupProps<T>) {
  const name = useId();
  return (
    <fieldset class="field">
      <legend>{legend}</legend>
      <div class="choices">
        {options.map((option) => (
          <label class="choice" key={option.value}>
            <input type="radio" name={name} checked={option.value === value} onChange={() => onValue(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
