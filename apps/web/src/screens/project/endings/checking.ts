import { batch, computed, signal } from '@preact/signals';
import type { Pattern } from '@spellseed/core';
import type { FormRow, PatternRows } from '../../../worker/endings.ts';
import { untouched, type RowMark } from './patterns.ts';

/** Words looked at together: enough to compare them, and few enough to take in. */
export const AT_ONCE = 8;

/**
 * Looking through the words that may behave like a pattern's example. Remembers which are on the screen and what
 * was marked in them, also while another place is open, until they are accepted.
 */
export class Checking {
  readonly now = signal<string[]>([]);
  readonly passed = signal<string[]>([]);
  readonly #marks = signal<ReadonlyMap<string, RowMark>>(new Map());
  readonly #answer = signal<PatternRows | null>(null);

  /** The rows on the screen. */
  readonly rows = computed<FormRow[]>(() => {
    const { rows = [], next = [] } = this.#answer.value ?? {};
    const byWord = new Map([...next, ...rows].map((row) => [row.word, row]));
    return this.now.value.map((word) => byWord.get(word)).filter((row) => row !== undefined);
  });

  /** `about` is the list that was in `now` when this was asked for. */
  receive(answer: PatternRows, pattern: Pattern, about: string[]): void {
    // Other words are on the screen by now, and this may lack some of them. The answer about them is on its way.
    if (about !== this.now.value) return;
    this.#answer.value = answer;
    const answered = new Set(pattern.members.map(({ word }) => word));
    // Somebody may have accepted the rest, and these words with it.
    if (!this.now.value.some((word) => !answered.has(word))) this.next(pattern);
  }

  /** Puts the next words on the screen, which are at hand already. */
  next({ members }: Pattern): void {
    const gone = new Set([...members.map(({ word }) => word), ...this.passed.value, ...this.now.value]);
    const { rows = [], next = [] } = this.#answer.value ?? {};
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

  markOf = (row: FormRow): RowMark => this.#marks.value.get(row.word) ?? untouched(row);

  mark = (row: FormRow, mark: RowMark): void => {
    this.#marks.value = new Map(this.#marks.value).set(row.word, mark);
  };

  /** After undo: the words that lost their answers come back as they were marked. */
  follow(before: Pattern, now: Pattern): void {
    const answered = new Set(now.members.map(({ word }) => word));
    const back = before.members.map(({ word }) => word).filter((word) => !answered.has(word));
    if (back.length > 0 && back.length <= AT_ONCE) this.now.value = back;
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
