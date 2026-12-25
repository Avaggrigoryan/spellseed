import { batch, computed, signal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import type { WordCard } from '../../../worker/word-cards.ts';
import { decisionOn } from './answers.ts';

/** Which words are gone through: those nobody has decided, or those put off. */
export type Which = 'open' | 'later';

/**
 * Going through words one at a time. Keeps the cards that come next at hand, so that an answer shows the next
 * word at once while the worker still counts, and the ones that were shown, so that one can go back.
 */
export class Review {
  readonly which = signal<Which>('open');
  /** What was shown, in that order, and the word on the screen. */
  readonly #seen = signal<WordCard[]>([]);
  /** Place of the word on the screen among the seen ones; just behind them when there is none. */
  readonly #at = signal(0);
  readonly #ahead = signal<WordCard[]>([]);
  readonly #isDone = signal(false);
  readonly #project: () => Project;

  constructor(project: () => Project) {
    this.#project = project;
  }

  readonly current = computed<WordCard | null>(() => this.#seen.value[this.#at.value] ?? null);
  /**
   * True once no word was left. Words that come back after that, because somebody changed the rule for example, wait for
   * `next`. Shown by themselves, they would push away what that person is using.
   */
  readonly isDone = computed(() => this.#isDone.value && !this.current.value);
  readonly canGoBack = computed(() => this.#at.value > 0);
  /** Words passed by without an answer. The worker should not offer them again. */
  readonly passed = computed(() => this.#seen.value.filter(({ word }) => this.#waits(word)).map(({ word }) => word));

  start(which: Which): void {
    batch(() => {
      this.which.value = which;
      this.#seen.value = [];
      this.#at.value = 0;
      this.#ahead.value = [];
      this.#isDone.value = false;
    });
  }

  /** Takes in the next cards. Without `areLatest` they were put together before the last answers, and others are on their way. */
  receive(cards: readonly WordCard[], areLatest: boolean): void {
    batch(() => {
      const seen = new Set(this.#seen.value.map(({ word }) => word));
      this.#ahead.value = cards.filter(({ word }) => !seen.has(word));
      if (!this.current.value && !this.#isDone.value) this.next();
      if (areLatest && !this.current.value) this.#isDone.value = true;
    });
  }

  next(): void {
    batch(() => {
      if (this.current.value) this.#at.value++;
      if (this.current.value) return;
      const cards = this.#ahead.value.filter(({ word }) => this.#waits(word));
      const card = cards.shift();
      this.#ahead.value = cards;
      if (!card) return;
      this.#seen.value = [...this.#seen.value, card];
      this.#isDone.value = false;
    });
  }

  back(): void {
    if (this.canGoBack.value) this.#at.value--;
  }

  /** Shows this word now; the one it interrupts comes after it. */
  show(card: WordCard): void {
    const seen = this.#seen.value;
    const place = seen.findIndex(({ word }) => word === card.word);
    batch(() => {
      if (place >= 0) this.#at.value = place;
      const at = this.#at.value;
      this.#seen.value = [...seen.slice(0, at), card, ...seen.slice(place >= 0 ? at + 1 : at)];
    });
  }

  /** After undo or redo: goes to the word it was about. */
  follow(before: Project, now: Project): void {
    const place = this.#seen.value.map(({ word }) => decisionOn(before, word) !== decisionOn(now, word)).lastIndexOf(true);
    if (place >= 0) this.#at.value = place;
  }

  #waits(word: string): boolean {
    const verdict = decisionOn(this.#project(), word)?.verdict;
    return verdict === undefined || (verdict === 'later' && this.which.value === 'later');
  }
}
