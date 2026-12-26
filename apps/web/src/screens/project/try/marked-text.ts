import { tokenize, type LanguageSettings, type Token } from '@spellseed/core';

/** A word with a red line, and where it stands in the whole text. */
export interface Place extends Token {
  mark: HTMLElement;
}

export interface Findings {
  /** Words that are not in the list, in the order of the text, with the number of times they occur. */
  unlisted: Map<string, number>;
  /** All words of the text, in the list or not, except the one that is just being written. */
  words: number;
}

interface Options {
  language: LanguageSettings;
  /** Asks the dictionary as it is now, for each word whether it is in the list. */
  check: (words: string[]) => Promise<boolean[]>;
  /** Every word of the text has its answer. */
  onChecked: (findings: Findings) => void;
  onError: (error: unknown) => void;
}

interface Line {
  text: string;
  element: HTMLElement;
  /** null until the line has had its turn. */
  tokens: Token[] | null;
  /** By index of the token. A word that has become known keeps its element, so that its line can let go slowly. */
  marks: Map<number, HTMLElement>;
  /** Some of its words are still waiting for an answer. */
  isPending: boolean;
}

/** Longest pause for typing while a long text is being looked through, in milliseconds. */
const SLICE = 10;
/** When nothing has been typed for this long, the word at the caret is taken for finished. */
const PAUSE = 1500;

/**
 * Red lines under the words of a textarea, which itself stays what it is: typing, undo, input methods and screen readers
 * work as everywhere. Behind it lies a copy of the text with the same letters in the same places, invisible except
 * for the lines. The page in packages/exporters/src/html does the same, but has its dictionary at hand; here the
 * answers come from the worker, a moment later.
 */
export class MarkedText {
  readonly #box: HTMLTextAreaElement;
  readonly #copy: HTMLElement;
  readonly #options: Options;
  #lines: Line[] = [];
  #next = 0;
  #timer = 0;
  #answers = new Map<string, boolean>();
  /** What the dictionary before the last change said. Stays on the screen until the new answers are there. */
  #earlier = new Map<string, boolean>();
  #isAsking = false;
  /** Goes up when the dictionary changes: answers from before it no longer count. */
  #edition = 0;
  /** The word being written. It gets its line when the caret leaves it or the typing pauses. */
  #held: HTMLElement | null = null;
  #isComposing = false;
  /** True from a keystroke to the next pause. Pasted text is finished at once. */
  #isTyping = false;
  #pause = 0;
  readonly #listeners = new AbortController();

  constructor(box: HTMLTextAreaElement, copy: HTMLElement, options: Options) {
    this.#box = box;
    this.#copy = copy;
    this.#options = options;
    const { signal } = this.#listeners;
    box.addEventListener('input', (event) => this.#onInput(event as Partial<InputEvent>), { signal });
    box.addEventListener('compositionstart', () => (this.#isComposing = true), { signal });
    box.addEventListener('compositionend', () => (this.#isComposing = false), { signal });
    box.addEventListener('blur', () => this.#stopTyping(), { signal });
    document.addEventListener('selectionchange', () => this.#held && this.#holdWordAtCaret(), { signal });
    copy.replaceChildren();
    this.read();
  }

  stop(): void {
    this.#listeners.abort();
    clearTimeout(this.#timer);
    clearTimeout(this.#pause);
    this.#edition = -1;
  }

  /** Takes over what is in the box. Only lines that changed are done again, so typing stays quick in a long text. */
  read(): void {
    const texts = this.#box.value.split('\n');
    const old = this.#lines;
    const shorter = Math.min(texts.length, old.length);
    let same = 0;
    while (same < shorter && old[same]!.text === texts[same]) same++;
    let tail = 0;
    while (tail < shorter - same && old.at(-1 - tail)!.text === texts.at(-1 - tail)) tail++;
    const changed = texts.slice(same, texts.length - tail).map((text): Line => {
      const element = document.createElement('div');
      element.textContent = text;
      return { text, element, tokens: null, marks: new Map(), isPending: true };
    });
    const after = old[old.length - tail]?.element ?? null;
    for (const { element } of old.slice(same, old.length - tail)) element.remove();
    const fragment = document.createDocumentFragment();
    fragment.append(...changed.map(({ element }) => element));
    this.#copy.insertBefore(fragment, after);
    this.#lines = [...old.slice(0, same), ...changed, ...old.slice(old.length - tail)];
    this.#next = Math.min(this.#next, same);
    // At once, not a moment later: otherwise the red lines of this line of text would blink with every letter.
    clearTimeout(this.#timer);
    this.#work();
  }

  /** The dictionary has changed: asks about every word again. */
  recheck(): void {
    this.#edition++;
    this.#earlier = new Map([...this.#earlier, ...this.#answers]);
    this.#answers = new Map();
    for (const line of this.#lines) line.isPending = true;
    this.#startAtTop();
  }

  /** These words are about to be in the list. Everything goes on as if they were, and not when the dictionary has been written again. */
  expect(isListed: (word: string) => boolean): void {
    for (const [word, answer] of this.#answers) if (!answer && isListed(word)) this.#answers.set(word, true);
    this.#tell();
  }

  /** Words with a red line, from the first to the last. */
  *places(): Generator<Place> {
    let offset = 0;
    for (const { text, tokens, marks } of this.#lines) {
      for (const [index, mark] of [...marks].sort(([a], [b]) => a - b)) {
        const token = tokens![index]!;
        if (!mark.dataset.known) yield { ...token, start: offset + token.start, end: offset + token.end, mark };
      }
      offset += text.length + 1;
    }
  }

  placeAt(position: number): Place | undefined {
    for (const place of this.places()) if (position >= place.start && position <= place.end) return place;
    return undefined;
  }

  /** The first one at or after the caret, or from the beginning again when there is none. A word that is selected as a whole is done with. */
  nextPlace(): Place | undefined {
    const { selectionStart, selectionEnd } = this.#box;
    let first: Place | undefined;
    for (const place of this.places()) {
      first ??= place;
      if (place.start === selectionStart && place.end === selectionEnd) continue;
      if (place.end >= selectionEnd) return place;
    }
    return first;
  }

  #onInput({ inputType }: Partial<InputEvent>): void {
    this.#isTyping = /^(insert(?!From)|delete)/.test(inputType ?? '');
    clearTimeout(this.#pause);
    this.#pause = window.setTimeout(() => !this.#isComposing && this.#stopTyping(), PAUSE);
    this.read();
  }

  #stopTyping(): void {
    this.#isTyping = false;
    this.#holdWordAtCaret();
  }

  #startAtTop(): void {
    this.#next = 0;
    this.#schedule();
  }

  #schedule(): void {
    this.#timer ||= window.setTimeout(() => this.#work());
  }

  /** Works for a few milliseconds, then lets the browser react to the person. */
  #work(): void {
    this.#timer = 0;
    const end = performance.now() + SLICE;
    for (; this.#next < this.#lines.length; this.#next++) {
      if (performance.now() > end) return this.#schedule();
      const line = this.#lines[this.#next]!;
      if (line.isPending) this.#draw(line);
    }
    this.#holdWordAtCaret();
    this.#ask();
  }

  #draw(line: Line): void {
    const { text, element, marks } = line;
    const tokens = (line.tokens ??= [...tokenize(text, this.#options.language)]);
    const isUnlisted = ({ word }: Token) => (this.#answers.get(word) ?? this.#earlier.get(word)) === false;
    line.isPending = tokens.some(({ word }) => !this.#answers.has(word));
    let needsMarks = false;
    tokens.forEach((token, index) => {
      const mark = marks.get(index);
      if (!mark) needsMarks ||= isUnlisted(token);
      else if (isUnlisted(token)) delete mark.dataset.known;
      else mark.dataset.known = 'true';
    });
    if (!needsMarks) return;
    const parts: (Node | string)[] = [];
    let done = 0;
    tokens.forEach((token, index) => {
      if (!isUnlisted(token)) {
        marks.delete(index);
        return;
      }
      let mark = marks.get(index);
      if (!mark) {
        mark = document.createElement('span');
        mark.className = 'squiggle';
        mark.textContent = text.slice(token.start, token.end);
        marks.set(index, mark);
      }
      parts.push(text.slice(done, token.start), mark);
      done = token.end;
    });
    element.replaceChildren(...parts, text.slice(done));
  }

  #ask(): void {
    if (this.#isAsking) return;
    const words = new Set<string>();
    for (const { isPending, tokens } of this.#lines) {
      if (isPending) for (const { word } of tokens!) if (!this.#answers.has(word)) words.add(word);
    }
    if (words.size === 0) {
      this.#earlier.clear();
      this.#tell();
      return;
    }
    const edition = this.#edition;
    this.#isAsking = true;
    this.#options.check([...words]).then(
      (answers) => {
        this.#isAsking = false;
        if (this.#edition === -1) return;
        if (this.#edition === edition) [...words].forEach((word, index) => this.#answers.set(word, answers[index]!));
        this.#startAtTop();
      },
      (error: unknown) => {
        this.#isAsking = false;
        if (this.#edition !== -1) this.#options.onError(error);
      },
    );
  }

  /** Passes on what there is to say about the whole text, once every word has its answer. */
  #tell(): void {
    if (this.#lines.some(({ isPending }) => isPending)) return;
    const unlisted = new Map<string, number>();
    let words = 0;
    for (const { tokens, marks } of this.#lines) {
      tokens!.forEach(({ word }, index) => {
        const mark = marks.get(index);
        if (mark && mark === this.#held) return;
        words++;
        if (!this.#answers.get(word)) unlisted.set(word, (unlisted.get(word) ?? 0) + 1);
      });
    }
    this.#options.onChecked({ unlisted, words });
  }

  #holdWordAtCaret(): void {
    const { selectionStart, selectionEnd } = this.#box;
    const place = this.#isTyping && (this.#isComposing || selectionStart === selectionEnd) ? this.placeAt(selectionEnd) : undefined;
    const mark = place && (this.#isComposing || place.end === selectionEnd) ? place.mark : null;
    if (mark === this.#held) return;
    this.#held?.classList.remove('is-held');
    mark?.classList.add('is-held');
    this.#held = mark;
    this.#tell();
  }
}
