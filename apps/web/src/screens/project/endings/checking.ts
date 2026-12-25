import { computed, signal } from '@preact/signals';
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

  receive(answer: PatternRows, pattern: Pattern): void {
    this.#answer.value = answer;
    const answered = new Set(pattern.members.map(({ word }) => word));
    // It may have been put together before the last answers.
    if (!this.now.value.some((word) => !answered.has(word))) this.next(pattern);
  }

  /** Puts the next words on the screen, which are at hand already. */
  next({ members }: Pattern): void {
    const gone = new Set([...members.map(({ word }) => word), ...this.passed.value, ...this.now.value]);
    const { rows = [], next = [] } = this.#answer.value ?? {};
    this.now.value = [...rows, ...next].map(({ word }) => word).filter((word) => !gone.has(word)).slice(0, AT_ONCE);
  }

  pass(pattern: Pattern): void {
    this.passed.value = [...this.passed.value, ...this.now.value];
    this.next(pattern);
  }

  passedBack(): void {
    this.passed.value = [];
    this.now.value = [];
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
