import { batch, signal } from '@preact/signals';
import {
  decisionAbout, passingSpellings, type Decision, type FormOp, type Pattern, type PatternMember, type Project,
} from '@spellseed/core';
import type { FormRow, PatternRows } from '../../../worker/endings.ts';
import { opKey, untouched, type RowMark } from './patterns.ts';

/** Words looked at together: enough to compare them, and few enough to take in. */
export const AT_ONCE = 8;

/** The pattern as it was when the worker was asked, the words that were on the screen, and those passed by. */
export interface Asked {
  pattern: Pattern;
  now: string[];
  passed: string[];
}

/**
 * What somebody said about a word and those of its forms that they pressed. By the form and not by its place, because
 * forms can be added or taken out.
 */
interface Said {
  out: boolean;
  /** Struck out, or brought back against this "No" of the word list. One that is given later counts again. */
  forms: ReadonlyMap<string, 'out' | Decision>;
}

/** The "No" that keeps a form out of the word list. */
const refusalOf = (form: string, project: Project): Decision | undefined =>
  decisionAbout(form, passingSpellings(form, project.language.casing), project);

/**
 * Looking through the words that may behave like a pattern's example. Remembers which are on the screen and what
 * was marked in them, also while another place is open, until they are accepted.
 */
export class Checking {
  readonly now = signal<string[]>([]);
  readonly passed = signal<string[]>([]);
  /** The last one about the words on the screen. */
  readonly answer = signal<(PatternRows & { asked: Asked }) | null>(null);
  readonly #said = signal<ReadonlyMap<string, Said>>(new Map());
  /** The marks behind answers that somebody has taken back to be asked again. Undo brings back that very answer. */
  readonly #behind = new WeakMap<PatternMember, Said>();
  #pattern: Pattern | undefined;

  /** The rows on the screen. None as long as only those with other forms are at hand. */
  rowsOf({ ops }: Pattern): FormRow[] {
    const { answer } = this;
    if (answer.value?.asked.pattern.ops !== ops) return [];
    const byWord = new Map([...answer.value.next, ...answer.value.rows].map((row) => [row.word, row]));
    return this.now.value.map((word) => byWord.get(word)).filter((row) => row !== undefined);
  }

  /** `pattern` is the one there is by now. */
  receive(answer: PatternRows & { asked: Asked }, pattern: Pattern): void {
    // Other words are on the screen by now, and this may lack some of them. The answer about them is on its way.
    if (answer.asked.now !== this.now.value) return;
    this.answer.value = answer;
    const answered = new Set(pattern.members.map(({ word }) => word));
    // None left of those on the screen: they were accepted with the rest, or none of them fits the forms any more.
    if (!answer.rows.some(({ word }) => this.now.value.includes(word) && !answered.has(word))) this.next(pattern);
  }

  /** Puts the next words on the screen, which are at hand already. */
  next({ members }: Pattern): void {
    const gone = new Set([...members.map(({ word }) => word), ...this.passed.value, ...this.now.value]);
    const { rows = [], next = [] } = this.answer.value ?? {};
    const words = [...rows, ...next].map(({ word }) => word).filter((word) => !gone.has(word)).slice(0, AT_ONCE);
    // Every other list is asked about anew. With one empty list after the other that would never end.
    if (words.length > 0 || this.now.value.length > 0) this.now.value = words;
  }

  pass(pattern: Pattern): void {
    batch(() => {
      this.passed.value = [...this.passed.value, ...this.now.value];
      this.next(pattern);
    });
  }

  passedBack(): void {
    batch(() => {
      this.passed.value = [];
      this.now.value = [];
    });
  }

  markOf(row: FormRow, { ops }: Pattern, project: Project): RowMark {
    const before = untouched(row);
    const said = this.#said.value.get(row.word);
    if (!said) return before;
    const isOff = (op: FormOp, index: number): boolean => {
      const mark = said.forms.get(opKey(op));
      return mark === 'out' || (before.off.has(index) && (!mark || mark !== refusalOf(row.forms[index]!.text, project)));
    };
    return { out: said.out, off: new Set(ops.flatMap((op, index) => (isOff(op, index) ? [index] : []))) };
  }

  mark(row: FormRow, { out, off }: RowMark, pattern: Pattern, project: Project): void {
    const before = this.markOf(row, pattern, project).off;
    const plain = untouched(row).off;
    const forms = new Map(this.#said.value.get(row.word)?.forms);
    // Nothing is remembered about the others. The word list can refuse them later, and that has to show here.
    pattern.ops.forEach((op, index) => {
      if (off.has(index) === before.has(index)) return;
      const mark = off.has(index) === plain.has(index) ? undefined : off.has(index) ? 'out' : refusalOf(row.forms[index]!.text, project);
      if (mark) forms.set(opKey(op), mark);
      else forms.delete(opKey(op));
    });
    this.#said.value = new Map(this.#said.value).set(row.word, { out, forms });
  }

  /** For a word that somebody wants to be asked about again, as if for the first time. */
  forget(member: PatternMember): void {
    const said = new Map(this.#said.value);
    const marks = said.get(member.word);
    if (!marks) return;
    this.#behind.set(member, marks);
    said.delete(member.word);
    this.#said.value = said;
  }

  /**
   * To be told of the pattern whenever there is another one, however it came about. What has an answer by now goes, and
   * after undo the words that lost theirs come back as they were marked.
   */
  follow(pattern: Pattern): void {
    const before = this.#pattern;
    this.#pattern = pattern;
    if (!before || before.members === pattern.members) return;
    for (const member of pattern.members) {
      const marks = this.#behind.get(member);
      if (marks) this.#said.value = new Map(this.#said.value).set(member.word, marks);
    }
    const answered = new Set(pattern.members.map(({ word }) => word));
    const back = before.members.map(({ word }) => word).filter((word) => !answered.has(word));
    const left = this.now.value.filter((word) => !answered.has(word));
    if (back.length > 0 && back.length <= AT_ONCE) this.now.value = back;
    else if (left.length === 0) this.next(pattern);
    else if (left.length < this.now.value.length) this.now.value = left;
  }
}

const open = new Map<string, Checking>();

export function checkingOf(patternId: string): Checking {
  let checking = open.get(patternId);
  if (!checking) open.set(patternId, (checking = new Checking()));
  return checking;
}

/** Another project has other words, even where its patterns have the same ids. */
export const forgetChecking = (): void => open.clear();
