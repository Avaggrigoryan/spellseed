import { compareWords, lowerCase, seededRandom } from '../util.ts';
import { ENDINGS, formsOfWord, type Ending } from './grammar.ts';
import { LEXICON, type LexiconWord } from './lexicon.ts';
import { plantMistakes, type Mistake } from './mistakes.ts';
import { TITLES, type Genre } from './texts.ts';
import { SCHOOL_HEADER, Writer } from './write.ts';

export interface ExampleSource {
  genre: Genre;
  /** Title in Talori, and what it means in English. */
  title: string;
  english: string;
  text: string;
}

/** Everything there is to know about the language and its texts, for checking what the program finds out. */
export interface LanguageTruth {
  /** All words with all their forms, the word itself first. */
  lexicon: (LexiconWord & { forms: string[] })[];
  /** Every correct spelling, names with their capital. */
  words: ReadonlySet<string>;
  endings: readonly Ending[];
  mistakes: Mistake[];
  /** The line at the top of every page of the school book. */
  header: string;
  /** The English paragraph in the news. */
  foreign: string;
}

export interface ExampleLanguage {
  sources: ExampleSource[];
  truth: LanguageTruth;
}

const GENRES: readonly Genre[] = ['news', 'recipes', 'story', 'letters', 'school', 'songs'];

/** Real texts have such lines: here nobody took them out before handing the file on. */
const FOREIGN =
  'This page was printed with help from the regional library. If you would like to receive our next issue, please leave your name and address at the front desk.';

/** Texts in Talori and the truth about them. The words and rules are always the same; the seed changes the texts. */
export function makeLanguage(seed: number): ExampleLanguage {
  const random = seededRandom(seed);
  const writer = new Writer(random);
  const sources = GENRES.map((genre): ExampleSource => {
    const { title, english } = TITLES[genre];
    return { genre, title: writer.sentence(title), english, text: writer.text(genre) };
  });
  const lexicon = LEXICON.map((entry) => ({ ...entry, forms: formsOfWord(entry) }));
  const words = new Set(lexicon.flatMap(({ forms }) => forms).sort(compareWords));
  const header = writer.sentence(SCHOOL_HEADER);

  const mistakes = plantMistakes(sources, new Set([...words].map((word) => lowerCase(word, 'default'))), random, header);
  const [news] = sources;
  // After the third item, where a printer would have put it.
  const items = news!.text.split('\n\n');
  items.splice(6, 0, FOREIGN);
  news!.text = items.join('\n\n');

  return { sources, truth: { lexicon, words, endings: ENDINGS, mistakes, header, foreign: FOREIGN } };
}
