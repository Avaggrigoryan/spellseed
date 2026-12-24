import { PROFILES } from '../data/profiles.ts';
import { languageOfTag, scriptOfTag } from './language.ts';
import { leadingScript, scriptCounts } from './scripts.ts';
import { PROFILE_SIZE, countTrigrams, forEachTrigram, lettersOnly } from './trigrams.ts';

/** Shorter passages do not say enough about their language. */
export const LEAST_LETTERS = 40;
/** The beginning of a long paragraph is enough to judge it. */
const LONGEST_PASSAGE = 200;
/** Letters used for the project's own profile. More would only take longer. */
const PROFILE_LETTERS = 500_000;

/**
 * How much better, in average log-likelihood per trigram, another language must fit than the
 * project's own. Tried out on 99 translations of the Universal Declaration of Human Rights, with
 * profiles made from one half of the paragraphs and foreign paragraphs from the other half. With up
 * to 40 % foreign text, 97 to 99 in 100 foreign paragraphs were found, and at most 3 of 11,170 others
 * were reported. Close relatives are the exception: Bokmål inside Danish is hardly ever noticed.
 */
const CLEARLY_BETTER = 0.3;
/** Paragraphs this much better elsewhere are kept out of the project's own profile. */
const SUSPICIOUSLY_BETTER = 0.15;
/** Below this a passage is the project's own without looking twice. */
const CERTAINLY_OWN = -0.5;

/** Scripts that point to one widely used language, for passages no profile can name. */
const LANGUAGE_OF_SCRIPT: Record<string, string> = {
  Thai: 'th', Laoo: 'lo', Khmr: 'km', Mymr: 'my', Tibt: 'bo', Sinh: 'si', Mlym: 'ml', Knda: 'kn', Gujr: 'gu',
  Guru: 'pa', Orya: 'or', Geor: 'ka', Armn: 'hy', Hebr: 'he', Grek: 'el', Ethi: 'am', Telu: 'te', Taml: 'ta',
  Beng: 'bn', Thaa: 'dv',
};

/** Rank stands in for frequency: the trigram at rank r is about 1 / (r + 10) as common as the first ones. */
const cost = (rank: number) => -Math.log(rank + 10);
const COST_OF_UNKNOWN = cost(PROFILE_SIZE * 3);

function ranks(profile: string): Map<string, number> {
  const chars = [...profile];
  const result = new Map<string, number>();
  for (let i = 0; i + 2 < chars.length; i += 3) result.set(chars[i]! + chars[i + 1]! + chars[i + 2]!, i / 3);
  return result;
}

/** Says how well a passage fits one profile: about -5 is usual, -6.8 means nothing in common. */
export class ProfileFit {
  readonly #ranks: Map<string, number>;

  constructor(profile: string) {
    this.#ranks = ranks(profile);
  }

  of(letters: string): number {
    let sum = 0;
    let count = 0;
    forEachTrigram(letters, (trigram) => {
      const rank = this.#ranks.get(trigram);
      sum += rank === undefined ? COST_OF_UNKNOWN : cost(rank);
      count++;
    });
    return count === 0 ? COST_OF_UNKNOWN : sum / count;
  }
}

/** Fits passages to all bundled profiles at once: one lookup per trigram instead of one per language. */
class Languages {
  readonly #tags: string[];
  /** For each trigram: language, bonus over an unknown trigram, language, bonus, … */
  readonly #bonuses = new Map<string, number[]>();

  constructor(ownLanguage: string) {
    this.#tags = Object.keys(PROFILES).filter((tag) => tag !== ownLanguage);
    this.#tags.forEach((tag, language) => {
      for (const [trigram, rank] of ranks(PROFILES[tag]!)) {
        const list = this.#bonuses.get(trigram);
        const bonus = cost(rank) - COST_OF_UNKNOWN;
        if (list === undefined) this.#bonuses.set(trigram, [language, bonus]);
        else list.push(language, bonus);
      }
    });
  }

  best(letters: string): { tag: string; fit: number } {
    const sums = new Float64Array(this.#tags.length);
    let count = 0;
    forEachTrigram(letters, (trigram) => {
      count++;
      const list = this.#bonuses.get(trigram);
      if (list !== undefined) for (let i = 0; i < list.length; i += 2) sums[list[i]!]! += list[i + 1]!;
    });
    let top = 0;
    for (let i = 1; i < sums.length; i++) if (sums[i]! > sums[top]!) top = i;
    return { tag: this.#tags[top]!, fit: COST_OF_UNKNOWN + (count === 0 ? 0 : sums[top]! / count) };
  }
}

/**
 * The project's own profile, which can judge the passages it was made from: each one is compared with
 * all the others. Otherwise a foreign passage in a short text would find itself there and fit well.
 */
class OwnProfile {
  readonly #counts: Map<string, number>;
  /** All counts, largest first: where a count stands in it is the rank of its trigram. */
  readonly #sorted: number[];
  readonly #members: ReadonlySet<string>;

  constructor(passages: readonly string[]) {
    // Of a very long text, every n-th passage is used.
    const total = passages.reduce((sum, passage) => sum + passage.length, 0);
    const step = Math.max(1, Math.ceil(total / PROFILE_LETTERS));
    const members = passages.filter((_, index) => index % step === 0);
    this.#counts = countTrigrams(members);
    this.#sorted = [...this.#counts.values()].sort((a, b) => b - a).slice(0, PROFILE_SIZE);
    this.#members = new Set(members);
  }

  fit(letters: string): number {
    const own = this.#members.has(letters) ? countTrigrams([letters]) : null;
    let sum = 0;
    let count = 0;
    forEachTrigram(letters, (trigram) => {
      const elsewhere = (this.#counts.get(trigram) ?? 0) - (own?.get(trigram) ?? 0);
      sum += elsewhere === 0 ? COST_OF_UNKNOWN : this.#cost(elsewhere);
      count++;
    });
    return count === 0 ? COST_OF_UNKNOWN : sum / count;
  }

  #cost(count: number): number {
    let low = 0;
    let high = this.#sorted.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.#sorted[middle]! > count) low = middle + 1;
      else high = middle;
    }
    return low >= PROFILE_SIZE ? COST_OF_UNKNOWN : cost(low);
  }
}

function eastAsianLanguage(passage: string): string {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(passage)) return 'ja';
  return /\p{Script=Hangul}/u.test(passage) ? 'ko' : 'zh';
}

export interface ForeignPassage {
  /** Index into the passages that were given. */
  index: number;
  /** BCP 47 tag, when the language could be named. */
  looksLike?: string;
}

interface Judged {
  index: number;
  /** The beginning of the passage, for telling scripts apart. */
  text: string;
  letters: string;
  script: string;
}

/** The scripts the project itself is written in; some languages use two side by side. */
function ownScripts(tag: string, totals: ReadonlyMap<string, number>): Set<string> {
  const all = [...totals.values()].reduce((sum, count) => sum + count, 0);
  const own = new Set([scriptOfTag(tag)]);
  const leading = leadingScript(totals);
  if (leading !== undefined) own.add(leading);
  for (const [script, count] of totals) if (count > 0.3 * all) own.add(script);
  return own;
}

/** Passages in the project's script that read like another language. */
function readsLikeAnother(passages: readonly Judged[], languages: Languages): ForeignPassage[] {
  if (passages.length === 0) return [];
  const guesses = passages.map(({ letters }) => languages.best(letters));
  const blurred = new OwnProfile(passages.map(({ letters }) => letters));
  const advantage = passages.map(({ letters }, i) => guesses[i]!.fit - blurred.fit(letters));

  // Many foreign passages blur the project's profile, so it is made a second time without them.
  const rest = passages.filter((_, i) => advantage[i]! <= SUSPICIOUSLY_BETTER);
  if (rest.length === 0 || rest.length === passages.length) return [];
  const own = new OwnProfile(rest.map(({ letters }) => letters));
  const foreign = passages.map(
    ({ letters }, i) => advantage[i]! > CERTAINLY_OWN && guesses[i]!.fit - own.fit(letters) > CLEARLY_BETTER,
  );

  let all = 0;
  let reported = 0;
  passages.forEach(({ letters }, i) => {
    all += letters.length;
    if (foreign[i]) reported += letters.length;
  });
  // When most of the text looks foreign, there is no telling which part is the project's language.
  if (reported * 2 > all) return [];
  return passages.flatMap(({ index }, i) => (foreign[i] ? [{ index, looksLike: guesses[i]!.tag }] : []));
}

/**
 * Finds the passages that are clearly not in the project's language: in a script it does not use, or
 * much closer to a widely used language than to the project's own text. Passages of fewer than 40
 * letters are never reported.
 */
export function findForeignPassages(passages: readonly string[], tag: string): ForeignPassage[] {
  const totals = new Map<string, number>();
  const judged: Judged[] = [];
  passages.forEach((passage, index) => {
    const text = [...passage.slice(0, LONGEST_PASSAGE * 2)].slice(0, LONGEST_PASSAGE).join('');
    const counts = scriptCounts(text);
    let letters = 0;
    for (const [script, count] of counts) {
      totals.set(script, (totals.get(script) ?? 0) + count);
      letters += count;
    }
    if (letters >= LEAST_LETTERS) judged.push({ index, text, letters: lettersOnly(text), script: leadingScript(counts)! });
  });

  // Plain "Norwegian" nearly always means Bokmål, which has a profile.
  const ownLanguage = languageOfTag(tag) === 'no' ? 'nb' : languageOfTag(tag);
  const own = ownScripts(tag, totals);
  const languages = new Languages(ownLanguage);

  const inOtherScript = judged
    .filter(({ script }) => !own.has(script))
    .map(({ index, text, letters, script }): ForeignPassage => {
      const guess = languages.best(letters);
      const looksLike =
        script === 'Hani'
          ? eastAsianLanguage(text)
          : guess.fit - COST_OF_UNKNOWN > CLEARLY_BETTER
            ? guess.tag
            : LANGUAGE_OF_SCRIPT[script];
      return looksLike === undefined || looksLike === ownLanguage ? { index } : { index, looksLike };
    });
  const inOwnScript = readsLikeAnother(judged.filter(({ script }) => own.has(script)), languages);
  return [...inOtherScript, ...inOwnScript].sort((a, b) => a.index - b.index);
}
