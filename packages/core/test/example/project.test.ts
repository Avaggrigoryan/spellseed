import { describe, expect, test } from 'vitest';
import {
  EXAMPLE_TAG,
  exampleProject,
  exampleTeaching,
  exampleTruth,
  makeLanguage,
  type LanguageTruth,
} from '../../src/example/index.ts';
import {
  applyOp,
  bulkAdvice,
  derivePattern,
  describeOp,
  findCandidates,
  rowsToCheck,
  suggestEndings,
} from '../../src/patterns/index.ts';
import { createProject } from '../../src/project/create.ts';
import { suspicion, wordStates } from '../../src/review/index.ts';
import { buildLexicon, checkSources, defaultLanguage, newSource } from '../../src/text/index.ts';
import type { Lexicon, Pattern, PatternCandidate, SourceNote } from '../../src/types.ts';

const project = exampleProject();
const truth = exampleTruth();
const lexicon = buildLexicon(project);
const valid = new Set([...truth.words].map((word) => word.toLowerCase()));

describe('exampleProject', () => {
  test('says that it is invented, and that anybody may use it', () => {
    expect(project.language).toMatchObject({ tag: EXAMPLE_TAG, name: 'Talori', englishName: 'Talori (invented)' });
    expect(project.info.description).toContain('invented language');
    expect(project.info.licence).toBe('CC0-1.0');
    expect(new Set(project.sources.map((source) => source.licence))).toEqual(new Set(['CC0-1.0']));
  });

  test('has six sources with a title everybody can read, and nothing reviewed', () => {
    expect(project.sources.map((source) => source.title)).toEqual([
      'Lodu Soremen (The Voice of Sorem, village news)',
      'Lebo ile shana (Bread and Joy, a cookbook)',
      'Lisu ile lunö (The Fox and the Moon, a story)',
      'Leduno kumamike (Letters to My Grandmother)',
      'Bukumi prima (My First Book, a school page)',
      'Siranano gostan (Autumn Songs, a songbook)',
    ]);
    expect(project.decisions.size).toBe(0);
    expect(project.patterns).toEqual([]);
  });

  test('is a fresh copy each time', () => {
    const changed = exampleProject();
    changed.decisions.set('tala', { word: 'tala', verdict: 'yes' });
    changed.sources.pop();
    expect(exampleProject()).toEqual(project);
  });

  test('the check of the sources finds what was planted, and nothing else', () => {
    const notes = checkSources(project, lexicon);
    const by = (kind: SourceNote['kind']) => notes.filter((note) => note.kind === kind);
    const places = (kind: SourceNote['kind']) =>
      by(kind).map((note) => project.sources.findIndex((source) => source.id === note.source));
    const lookAlikes = truth.mistakes.filter(({ kind }) => kind === 'look-alike');
    expect(places('foreign')).toEqual([0]);
    expect(places('repeated-lines')).toEqual([4]);
    expect(places('mixed-apostrophes')).toEqual([0, 3, 5]);
    expect(by('mixed-scripts').reduce((sum, note) => sum + note.count, 0)).toBe(lookAlikes.length);
    expect(by('mixed-scripts').flatMap((note) => note.examples).toSorted()).toEqual(
      lookAlikes.map(({ wrong }) => wrong).toSorted(),
    );
    expect(new Set(notes.map((note) => note.kind)).size).toBe(4);
  });

  test('no mistake is accepted by itself', () => {
    const states = wordStates(project, lexicon, suspicion(lexicon, project.language));
    const accepted = lexicon.entries.filter((e) => states[e.id] === 'auto').map((e) => e.key);
    expect(accepted.length).toBeGreaterThan(500);
    expect(accepted.filter((key) => !valid.has(key))).toEqual([]);
  });
});

describe('exampleTeaching', () => {
  test('every word and form is right and occurs in the texts', () => {
    expect(exampleTeaching.map(({ base }) => base)).toEqual(['tala', 'hevi', 'mira']);
    for (const { base, forms } of exampleTeaching) {
      for (const word of [base, ...forms]) {
        expect(truth.words, word).toContain(word);
        expect(lexicon.byKey.has(word), word).toBe(true);
      }
      expect(derivePattern(base, forms).ops).toHaveLength(forms.length);
    }
  });
});

describe('what the program learns from the example', () => {
  const teach = (base: string): Pattern => {
    const { forms } = exampleTeaching.find((example) => example.base === base)!;
    return { id: base, ...derivePattern(base, forms) };
  };
  const judge = ({ lexicon: known }: LanguageTruth) => {
    const words = new Set(known.map(({ word }) => word));
    const forms = new Set(known.flatMap((e) => e.forms));
    return {
      wrongForms: ({ forms: made }: PatternCandidate) =>
        made.flatMap((form, i) => (form === null || forms.has(form) ? [] : [i])),
      isWord: (word: string) => words.has(word),
    };
  };
  const { wrongForms, isWord } = judge(truth);
  const isRight = (c: PatternCandidate) => isWord(c.word) && wrongForms(c).length === 0;
  const lastVowel = (word: string) => /[aeiouö](?=[^aeiouö]*$)/.exec(word)?.[0] ?? '';

  test('vowel harmony, from one word each', () => {
    const top = (base: string) => findCandidates(teach(base), lexicon, { limit: 12 });
    expect(top('tala').filter((c) => !'aou'.includes(lastVowel(c.word)))).toEqual([]);
    expect(top('hevi').filter((c) => !'eiö'.includes(lastVowel(c.word)))).toEqual([]);
  });

  test.each(['tala', 'hevi', 'mira'])('the first dozen words like %s are all right', (base) => {
    const top = findCandidates(teach(base), lexicon, { limit: 12 });
    expect(top.filter((c) => !isRight(c)).map((c) => c.word)).toEqual([]);
  });

  test.each([1, 2, 3])('a score of 0.6 or more is nearly always right, in other texts too (seed %i)', (seed) => {
    const other = lexiconOfSeed(seed);
    const { wrongForms: wrong, isWord: known } = judge(other.truth);
    const sure = exampleTeaching.flatMap(({ base }) =>
      findCandidates(teach(base), other.lexicon).filter((c) => c.score >= 0.6),
    );
    const right = sure.filter((c) => known(c.word) && wrong(c).length === 0);
    expect(sure.length).toBeGreaterThan(40);
    expect(right.length / sure.length).toBeGreaterThan(0.9);
  });

  test('a user who answers honestly is soon offered the rest in one go, and it is right', () => {
    const pattern = teach('tala');
    for (let round = 0; round < 6; round++) {
      for (const candidate of rowsToCheck(findCandidates(pattern, lexicon), 4)) {
        const except = isWord(candidate.word) ? wrongForms(candidate) : [];
        const like = isWord(candidate.word) && except.length < candidate.forms.length / 2;
        pattern.members.push({ word: candidate.word, verdict: like ? 'yes' : 'no', except: like ? except : [] });
      }
    }
    const rest = findCandidates(pattern, lexicon);
    const advice = bulkAdvice(pattern, rest);
    expect(advice).not.toBeNull();
    expect(advice!.checked).toBe(25);
    const offered = rest.filter((c) => advice!.words.includes(c.word));
    expect(offered.length).toBeGreaterThanOrEqual(10);
    expect(offered.filter(isRight).length / offered.length).toBeGreaterThan(0.9);
  });

  test('the endings, without being taught any', () => {
    const { casing } = project.language;
    const found = suggestEndings(lexicon, wordStates(project, lexicon, suspicion(lexicon, project.language)), { casing });
    const real = new Set(truth.endings.map(({ op }) => describeOp(op).short));
    const shorts = found.map(({ op }) => describeOp(op).short);
    expect(shorts.slice(0, 12).filter((short) => !real.has(short))).toEqual([]);
    // Both halves of the plural, the prefix, and something for verbs.
    for (const short of ['-no', '-nö', 'ne-', '-t']) expect(shorts).toContain(short);
    for (const { op, examples } of found) for (const { base, form } of examples) expect(applyOp(base, op)).toBe(form);
  });
});

function lexiconOfSeed(seed: number): { lexicon: Lexicon; truth: LanguageTruth } {
  const { sources, truth: known } = makeLanguage(seed);
  const language = { ...defaultLanguage('mis'), name: 'Talori' };
  const texts = createProject(language);
  texts.sources = sources.map(({ title, text }) => newSource({ title, text }, language));
  return { lexicon: buildLexicon(texts), truth: known };
}
