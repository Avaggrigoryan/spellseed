import { titleCase } from '../util.ts';
import { ENDINGS, inflect } from './grammar.ts';
import { LEXICON, type LexiconWord } from './lexicon.ts';
import { RULES, STORY_FRAME, type Genre } from './texts.ts';

/** Writes Talori: turns the sentences of texts.ts into text, making its choices with a seeded generator. */

const byGloss = new Map<string, LexiconWord>(LEXICON.map((entry) => [entry.gloss, entry]));
const TAGS = [...new Set(ENDINGS.map((ending) => ending.tag))].join('|');
/** A choice, a person or animal of this section, or a gloss; each with endings. */
const ITEM = new RegExp(`(\\{[\\w:-]+\\}|\\$[a-z]|[\\p{L}-]+)((?:\\.(?:${TAGS})\\b)*)`, 'gu');
const SENTENCE_START = /(^“?|[.?!] “?|[.?!]” “|: “)(\p{L})/gu;

export class Writer {
  readonly #random: () => number;
  #cast: Record<string, string> = {};
  readonly #latest = new Map<string, number>();
  readonly #written = new Set<string>();

  constructor(random: () => number) {
    this.#random = random;
  }

  text(genre: Genre): string {
    const sections: string[] = [];
    let words = 0;
    while (words < WORDS_PER_SOURCE) {
      this.#newCast();
      const lines = this.#section(genre, sections.length + 1);
      words += lines.join(' ').split(' ').length;
      sections.push(lines.join('\n'));
    }
    if (genre === 'story') {
      const frame = this.sentence(STORY_FRAME);
      sections.unshift(frame);
      sections.push(frame);
    }
    return `${sections.join('\n\n')}\n`;
  }

  /** One line of text with capitals at the start of its sentences. */
  sentence(template: string): string {
    return this.#words(template).replace(
      SENTENCE_START,
      (_, before: string, letter: string) => before + titleCase(letter, 'default'),
    );
  }

  #words(template: string): string {
    return template.replace(ITEM, (_, item: string, endings: string) => {
      const tags = endings === '' ? [] : endings.slice(1).split('.');
      if (item.startsWith('{')) return this.#words([this.#choose(item.slice(1, -1)), ...tags].join('.'));
      const gloss = item.startsWith('$') ? this.#cast[item.slice(1)]! : item;
      const entry = byGloss.get(gloss) ?? byGloss.get(gloss.toLowerCase());
      if (!entry) throw new Error(`Talori has no word for "${gloss}"`);
      return inflect(entry, tags);
    });
  }

  #choose(name: string): string {
    const [rule = '', tense] = name.split(':');
    const choices = choicesOf(rule);
    // Bends the even spread so that the first choices come up more often than the last.
    let choice = Math.floor(choices.length * this.#random() ** 1.15);
    // Nobody writes "Sena and Sena", or the same sentence twice in a row.
    if (choice === this.#latest.get(rule)) choice = (choice + 1) % choices.length;
    this.#latest.set(rule, choice);
    return tense ? choices[choice]!.replaceAll('.past', `.${tense}`) : choices[choice]!;
  }

  #newCast(): void {
    const names = choicesOf('name');
    const a = Math.floor(this.#random() * names.length);
    const b = (a + 1 + Math.floor(this.#random() * (names.length - 1))) % names.length;
    this.#cast = {
      a: names[a]!,
      b: names[b]!,
      x: this.#choose('animal'),
      n: this.#gloss('noun'),
      v: this.#gloss('verb'),
    };
  }

  /** A single gloss, through as many rules as it takes. */
  #gloss(rule: string): string {
    const choice = this.#choose(rule);
    return choice.startsWith('{') ? this.#gloss(choice.slice(1, -1)) : choice;
  }

  #line(rule: string): string {
    return this.#unused(() => this.sentence(`{${rule}}`));
  }

  /** The same line three times would be taken for a page header, and reads badly long before that. */
  #unused(make: () => string): string {
    let line = make();
    for (let tries = 0; tries < 30 && this.#written.has(line); tries++) line = make();
    this.#written.add(line);
    return line;
  }

  #lines(rule: string, count: number): string[] {
    return Array.from({ length: count }, () => this.#line(rule));
  }

  #paragraph(...rules: [rule: string, count: number][]): string {
    return rules.flatMap(([rule, count]) => this.#lines(rule, count)).join(' ');
  }

  #between(least: number, most: number): number {
    return least + Math.floor(this.#random() * (most - least + 1));
  }

  #section(genre: Genre, number: number): string[] {
    switch (genre) {
      case 'news':
        return [this.#line('news-title'), '', this.#paragraph(['news-first', 1], ['news', this.#between(3, 6)])];
      case 'recipes':
        return [
          this.#line('recipe-title'),
          '',
          ...Array.from({ length: this.#between(4, 7) }, () => this.#unused(() => `- ${this.#words('{ingredient}')}`)),
          '',
          ...this.#lines('step', this.#between(6, 10)).map((step, i) => `${i + 1}. ${step}`),
          '',
          this.#paragraph(['recipe-end', this.#between(2, 4)]),
        ];
      case 'story':
        return [
          `${number}. ${this.#line('story-title')}`,
          '',
          this.#paragraph(['story-first', 1], ['story', this.#between(4, 6)]),
          '',
          this.#paragraph(['story', this.#between(4, 7)]),
          '',
          this.#paragraph(['story', this.#between(3, 5)], ['story-last', 1]),
        ];
      case 'letters':
        return [
          this.#line('greeting'),
          '',
          this.#paragraph(['letter-first', 1], ['letter', this.#between(5, 8)]),
          '',
          this.#paragraph(['letter', this.#between(4, 7)], ['letter-last', 1]),
          '',
          this.#line('signature'),
        ];
      case 'school':
        return [
          this.sentence(SCHOOL_HEADER),
          `${this.sentence('Lesson')} ${number}: ${this.#words('{topic}')}`,
          '',
          ...this.#lines('lesson', this.#between(9, 14)),
        ];
      case 'songs': {
        // The refrain comes back once, not more: a line that is repeated often is taken for a page header.
        const verse = (): string[] => {
          const [first = '', ...rest] = Array.from({ length: 4 }, () => this.#unused(() => this.#words('{verse}')));
          return [titleCase(first, 'default'), ...rest].map((line, i) => line + (i < 3 ? ',' : '.'));
        };
        const refrain = verse();
        return [this.#line('song-title'), '', ...verse(), '', ...refrain, '', ...verse(), '', ...refrain];
      }
    }
  }
}

const WORDS_PER_SOURCE = 1520;
/** Printed at the top of every page of the school book, as scanned books have it. */
export const SCHOOL_HEADER = 'School Sorem.of, book.my first';

function choicesOf(rule: string): readonly string[] {
  const choices = RULES[rule];
  if (choices === undefined) throw new Error(`There is no rule "${rule}"`);
  return typeof choices === 'string' ? choices.split('|') : choices;
}
