import { describeOp, type FormOp, type LanguageSettings } from '@spellseed/core';
import { UserText } from '../../../ui/index.ts';

/** A form with its making in view: what stays of the word, what is added, what is taken off. */
export function OpWord({ language, op, base, size = 'body' }: { language: LanguageSettings; op: FormOp; base: string; size?: 'body' | 'plain' }) {
  return (
    <UserText language={language} size={size}>
      {describeOp(op, base).parts.map(({ role, text }, index) =>
        role === 'added' ? <mark key={index}>{text}</mark> : role === 'removed' ? <del key={index}>{text}</del> : text,
      )}
    </UserText>
  );
}
