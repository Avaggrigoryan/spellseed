import { batch, signal } from '@preact/signals';
import type { Pattern } from '@spellseed/core';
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

/** What somebody said about a word and its forms. By the form and not by its place, because forms can be added or taken out. */
interface Said {
  out: boolean;
  isOff: ReadonlyMap<string, boolean>;
}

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

  markOf(row: FormRow, { ops }: Pattern): RowMark {
    const before = untouched(row);
    const said = this.#said.value.get(row.word);
    if (!said) return before;
    return { out: said.out, off: new Set(ops.flatMap((op, index) => (said.isOff.get(opKey(op)) ?? before.off.has(index) ? [index] : []))) };
  }

  mark(row: FormRow, { out, off }: RowMark, { ops }: Pattern): void {
    const isOff = new Map(this.#said.value.get(row.word)?.isOff);
    ops.forEach((op, index) => isOff.set(opKey(op), off.has(index)));
    this.#said.value = new Map(this.#said.value).set(row.word, { out, isOff });
  }

  /**
   * To be told of the pattern whenever there is another one, however it came about. What has an answer by now goes, and
   * after undo the words that lost theirs come back as they were marked.
   */
  follow(pattern: Pattern): void {
    const before = this.#pattern;
    this.#pattern = pattern;
    if (!before || before.members === pattern.members) return;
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
