import { createChecker, unsupportedDirectives } from '@spellseed/checker';
import { createEngine } from '@spellseed/engine';
import { compileDictionary, expandDictionary, lintHunspell, parseHunspell } from '../../src/hunspell/index.ts';
import { NO_TEXT } from './helpers.ts';
import { invent, questions, shouldAccept } from './invented.ts';

export interface Verdicts {
  /** What went wrong, readable enough to find the reason with nothing but this line. */
  problems: string[];
  asked: number;
  accepted: number;
  /** Questions about which Hunspell has habits of its own; there only the two checkers must agree. */
  leftOpen: number;
}

/**
 * Invents a language, writes its dictionary, and has three judges look at the same words: real Hunspell, our checker
 * and the definition of the project. Also takes the dictionary apart again and compares the list with the definition.
 */
export async function judge(seed: number, into: Verdicts): Promise<void> {
  const invented = invent(seed);
  const { language } = invented.project;
  const { aff, dic, stats } = compileDictionary(invented.project, NO_TEXT, []);
  const complain = (what: string, words: string[]) => {
    if (words.length > 0) into.problems.push(`seed ${seed} (${language.tag}) ${what}: ${words.slice(0, 5).join(' ')}`);
  };

  const listed = expandDictionary(aff, dic);
  complain('listed but not in the project', listed.filter((word) => !invented.accepted.has(word)));
  const inList = new Set(listed);
  complain('in the project but not listed', [...invented.accepted].filter((word) => !inList.has(word)));
  complain('uses directives the checker does not know', unsupportedDirectives(aff));
  const model = parseHunspell(new TextEncoder().encode(aff), new TextEncoder().encode(dic));
  // Words of these languages mix scripts by design.
  const issues = lintHunspell(model).filter(({ code }) => code !== 'mixed-scripts');
  complain('does not pass our own lint', issues.map(({ code, text }) => `${code} ${text}`));
  if (stats.accepts !== listed.length) complain('counts wrongly', [`${stats.accepts} instead of ${listed.length}`]);

  const checker = createChecker(aff, dic);
  const should = shouldAccept(invented);
  const engine = await createEngine(aff, dic);
  const disagreements: string[] = [];
  const tooMuch: string[] = [];
  const tooLittle: string[] = [];
  for (const word of questions(invented)) {
    const real = engine.check(word);
    const expected = should(word);
    into.asked++;
    if (real) into.accepted++;
    if (checker.check(word) !== real) disagreements.push(word);
    if (expected === 'either') into.leftOpen++;
    else if (real !== expected) (real ? tooMuch : tooLittle).push(word);
  }
  engine.dispose();
  complain('checker and Hunspell disagree', disagreements);
  complain('Hunspell accepts too much', tooMuch);
  complain('Hunspell accepts too little', tooLittle);
}

export async function judgeMany(first: number, count: number): Promise<Verdicts> {
  const verdicts: Verdicts = { problems: [], asked: 0, accepted: 0, leftOpen: 0 };
  for (let seed = first; seed < first + count; seed++) await judge(seed, verdicts);
  return verdicts;
}
