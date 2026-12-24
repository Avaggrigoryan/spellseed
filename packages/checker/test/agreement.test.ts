import { createEngine } from '@spellseed/engine';
import { expect, it } from 'vitest';
import { seededRandom } from '../../core/src/util.ts';
import { createChecker } from '../src/index.ts';

/** Few letters each, so that words and rules get in each other's way. Chosen for letters with awkward capitals. */
const ALPHABETS = [
  'a b c', 'i ı s', 'a İ i', 'a ß s', 'e \u0301 é ẹ', 'ʔ a l', 'ʉ l a', '𞤢 𞤣 a', 'σ ς α', 'ա և վ', 'ب ت \u064e', "d ' a", 'ǆ a z', 'ᾳ α',
].map((letters) => letters.split(' '));
/** Capitals that JavaScript would write differently, or that Hunspell does not know. */
const CAPITALS: Record<string, string> = { ı: 'I', ß: 'ẞ', '𞤢': '𞤀', ʉ: 'Ʉ', ʔ: 'Ɂ', ǆ: 'ǅ' };

/**
 * Dictionaries that compileDictionary would never write: any rule under any flag, double lines, rules that lead
 * nowhere, conversions that undo each other. What the checker knows, it must know completely.
 */
function invent(seed: number) {
  const random = seededRandom(seed);
  const below = (n: number) => Math.floor(random() * n);
  const chance = (share: number) => random() < share;
  const pick = <T>(items: readonly T[]): T => items[below(items.length)]!;
  const alphabet = pick(ALPHABETS);
  const letters = (most: number) => Array.from({ length: 1 + below(most) }, () => pick(alphabet)).join('');
  const capital = (letter: string) => (CAPITALS[letter] !== undefined && chance(0.5) ? CAPITALS[letter] : letter.toUpperCase());
  const dressed = (word: string) => {
    const parts = [...word];
    const style = random();
    if (style < 0.5) return word;
    if (style < 0.8) return [capital(parts[0]!), ...parts.slice(1)].join('');
    if (style < 0.9) return parts.map(capital).join('');
    const at = below(parts.length);
    return parts.with(at, capital(parts[at]!)).join('');
  };

  // Hunspell loses words with letters beyond U+FFFF as soon as there is something to ignore.
  const ignored = chance(0.3) && !alphabet.includes('𞤢') ? pick(['\u064e', '\u0301', '՛', "'", 'ت']) : '';
  const clean = (text: string) => (ignored ? text.replaceAll(ignored, '') : text);
  const aff = ['SET UTF-8', 'FLAG num'];
  if (chance(0.3)) aff.push(`LANG ${pick(['tr', 'tr_TR', 'az', 'crh', 'fr'])}`);
  if (chance(0.3)) aff.push('FULLSTRIP');
  if (chance(0.4)) aff.push('FORBIDDENWORD 60002');
  if (ignored) aff.push(`IGNORE ${ignored}`);
  aff.push(...pick([[], ['BREAK 0'], ['BREAK 3', 'BREAK -', 'BREAK ^-', 'BREAK -$'], ['BREAK 1', 'BREAK -']]));
  if (chance(0.4)) {
    const conversions = new Map<string, string>();
    for (let i = 1 + below(4); i > 0; i--) conversions.set(pick(['’', 'x', '\u0301', letters(1), letters(2), `${letters(1)}\u0301`]), pick(["'", letters(1), letters(2)]));
    aff.push(`ICONV ${conversions.size}`, ...Array.from(conversions, (pair) => `ICONV ${pair.join(' ')}`));
  }
  const flags = below(6);
  for (let flag = 1; flag <= flags; flag++) {
    const kind = pick(['SFX', 'PFX']);
    const rules = 1 + below(3);
    aff.push(`${kind} ${flag} ${pick(['Y', 'N'])} ${rules}`);
    for (let i = 0; i < rules; i++) {
      const strip = chance(0.4) ? clean(dressed(letters(2))) : '';
      const add = chance(0.85) ? clean((chance(0.1) ? '-' : '') + dressed(letters(2))) : '';
      aff.push(`${kind} ${flag} ${strip || '0'} ${add || '0'} ${strip || '.'}`);
    }
  }

  const words = new Map<string, string>();
  for (let i = 2 + below(14); i > 0; i--) {
    const word = clean(pick([
      () => dressed(letters(4)), () => dressed(letters(4)), () => dressed(letters(4)), () => `${dressed(letters(3))}.`,
      () => `${dressed(letters(3))}-${dressed(letters(2))}`, () => `-${letters(2)}`, () => below(30) + letters(2), () => `${letters(2)}'${dressed(letters(2))}`,
    ])());
    const own = Array.from({ length: flags }, (_, flag) => flag + 1).filter(() => chance(0.35));
    if (chance(0.05)) own.push(60002);
    if (word) words.set(word, own.length > 0 ? `${word}/${own.join(',')}` : word);
  }
  const known = [...words.keys()];
  const question = () => {
    const word = chance(0.5) ? pick(known) : dressed(letters(5));
    const made = pick([
      () => word, () => word, () => word, () => `${word}.`, () => `${word}..`, () => `${word}-${pick(known)}`, () => `-${word}`, () => `${word}-`,
      () => word + below(100), () => pick(['1.5', '2-3', '1,,2', '10%', '-3', '3-', '1-a', '.a', '-', '--', '.-', '’']), () => `x${word}`,
      () => `${word}-${word}-${dressed(letters(2))}`, () => `${word}'${dressed(letters(2))}`, () => word + letters(2), () => dressed(letters(2)) + word,
    ])();
    const style = random();
    const typed = style < 0.25 ? made.toUpperCase() : style < 0.4 ? dressed(made) : made;
    return chance(0.1) ? typed.normalize('NFD') : typed;
  };
  return { aff: [...aff, ''].join('\n'), dic: [words.size, ...words.values(), ''].join('\n'), questions: Array.from({ length: 120 }, question) };
}

it('gives the same answers as Hunspell for thousands of odd dictionaries', async () => {
  const differences: string[] = [];
  let accepted = 0;
  let asked = 0;
  for (let seed = 1; seed <= 3000; seed++) {
    const { aff, dic, questions } = invent(seed);
    if (dic.startsWith('0')) continue;
    const engine = await createEngine(aff, dic);
    const checker = createChecker(aff, dic);
    for (const word of questions) {
      const real = engine.check(word);
      asked++;
      if (real) accepted++;
      if (checker.check(word) !== real) differences.push(`seed ${seed}: Hunspell says ${real ? 'yes' : 'no'} to ${JSON.stringify(word)}`);
    }
    engine.dispose();
  }
  expect(differences).toEqual([]);
  expect(asked).toBeGreaterThan(300_000);
  expect(accepted / asked).toBeGreaterThan(0.2);
});
