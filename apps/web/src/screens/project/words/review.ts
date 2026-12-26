import { batch, computed, signal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import type { WordCard } from '../../../worker/word-cards.ts';
import { answerOn } from './answers.ts';

/** Which words are gone through: those nobody has decided, or those put off. */
export type Which = 'open' | 'later';

/**
 * Going through words one at a time. Keeps the cards that come next at hand, so that an answer shows the next
 * word at once while the worker still counts, and the ones that were shown, so that one can go back.
 *
 * Whenever no word is on the screen, either the end is reached or newer cards are on their way.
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
  readonly #hasLatest: () => boolean;

  /** `hasLatest` says whether the cards received last are those of now, and no others are on their way. */
  constructor(project: () => Project, hasLatest: () => boolean) {
    this.#project = project;
    this.#hasLatest = hasLatest;
  }

  readonly current = computed<WordCard | null>(() => this.#seen.value[this.#at.value] ?? null);
  /**
   * True once no word was left. Words that come back after that, because somebody changed the rule for example, wait for
   * `next`. Shown by themselves, they would push away what that person is using.
   */
  readonly isDone = computed(() => this.#isDone.value && !this.current.value);
  readonly canGoBack = computed(() => this.#at.value > 0);
  /** Words passed by without an answer. The worker should not offer them again. */
  readonly passed = computed(() => this.#seen.value.filter((card) => this.#waits(card)).map(({ word }) => word));

  start(which: Which): void {
    batch(() => {
      this.which.value = which;
      this.#seen.value = [];
      this.#at.value = 0;
      this.#ahead.value = [];
      this.#isDone.value = false;
    });
  }

  /** Takes in the next cards. They may have been put together before the last answers. */
  receive(cards: readonly WordCard[]): void {
    batch(() => {
      const seen = new Set(this.#seen.value.map(({ word }) => word));
      this.#ahead.value = cards.filter(({ word }) => !seen.has(word));
      if (!this.current.value && !this.#isDone.value) this.next();
    });
  }

  next(): void {
    batch(() => {
      if (this.current.value) this.#at.value++;
      if (this.current.value) return;
      const [card, ...cards] = this.#ahead.value.filter((each) => this.#waits(each));
      this.#ahead.value = cards;
      if (card) this.#seen.value = [...this.#seen.value, card];
      if (card || this.#hasLatest()) this.#isDone.value = !card;
    });
  }

  back(): void {
    if (this.canGoBack.value) this.#goTo(this.#at.value - 1);
  }

  /** Shows this word now; the one it interrupts comes after it. */
  show(card: WordCard): void {
    const seen = this.#seen.value;
    const place = seen.findIndex(({ word }) => word === card.word);
    const at = place >= 0 ? place : this.#at.value;
    batch(() => {
      this.#seen.value = [...seen.slice(0, at), card, ...seen.slice(place >= 0 ? at + 1 : at)];
      this.#ahead.value = this.#ahead.value.filter(({ word }) => word !== card.word);
      this.#goTo(at);
    });
  }

  /** After undo or redo: goes to the word it was about. Returns whether there was one. */
  follow(before: Project, now: Project): boolean {
    const place = this.#seen.value.map((card) => answerOn(before, card) !== answerOn(now, card)).lastIndexOf(true);
    if (place >= 0) this.#goTo(place);
    return place >= 0;
  }

  #goTo(place: number): void {
    batch(() => {
      this.#at.value = place;
      // From here on it is open again what comes last.
      this.#isDone.value = false;
    });
  }

  #waits(card: WordCard): boolean {
    const verdict = answerOn(this.#project(), card)?.verdict;
    return verdict === undefined || (verdict === 'later' && this.which.value === 'later');
  }
}
