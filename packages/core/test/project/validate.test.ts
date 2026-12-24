import { describe, expect, it } from 'vitest';
import { createProject } from '../../src/project/create.ts';
import { reportFromJson, reportToJson, isDraft } from '../../src/project/report.ts';
import { validateProject } from '../../src/project/validate.ts';
import { sha256 } from '../../src/text/sha256.ts';
import type { Project } from '../../src/types.ts';
import { decide, plural, report, sample, source, turkish } from './fixtures.ts';

const codes = (project: Project): string[] => validateProject(project).map((p) => `${p.severity} ${p.code} ${p.path}`);

describe('validateProject', () => {
  it('has nothing to say about a project in order', () => {
    expect(validateProject(sample())).toEqual([]);
  });

  it.each(['cy', 'sme', 'lad', 'az-Arab', 'qaa-x-talori', 'sr-Latn-RS', 'ca-ES-valencia'])('accepts the tag %s', (tag) => {
    expect(codes({ ...sample(), language: { ...turkish, tag } })).toEqual([]);
  });

  it.each(['', 'Welsh language', 'x-talori', '../cy', 'toolonglanguage'])('refuses the tag %j', (tag) => {
    expect(codes({ ...sample(), language: { ...turkish, tag } })).toEqual(['error bad-language-tag language.tag']);
  });

  it('reminds of what a new project still needs', () => {
    expect(codes({ ...createProject(turkish), sources: [source('masal', 'ev')] }))
      .toEqual(['warning no-licence info.licence', 'warning no-permission sources/masal']);
  });

  it('does not ask for permission to keep a text private', () => {
    expect(codes({ ...sample(), sources: [source('mektup', 'ev', { shareText: false })] })).toEqual([]);
  });

  it('notices an edited text, but not changed line ends', () => {
    const imported = 'bir\r\niki\r\n';
    const stored = (text: string): Project => ({ ...sample(), sources: [source('m', text, { sha256: sha256(imported), licence: 'CC0-1.0' })] });
    expect(codes(stored('bir\niki\n'))).toEqual([]);
    expect(codes(stored(imported))).toEqual([]);
    expect(codes(stored('bir\nüç\n'))).toEqual(['warning text-changed sources/m']);
  });

  it('finds decisions that cannot work', () => {
    const project = decide(sample(),
      { word: 'iki söz', verdict: 'yes' },
      { word: 'e\u0301v', verdict: 'yes' },
      { word: 'ev', verdict: 'no', fix: 'ev' },
      { word: 'göl', verdict: 'yes', fix: 'gül' },
      { word: 'kuş', verdict: 'yes', at: '1.2.2026' });
    project.decisions.set('yanlış', { word: 'başka', verdict: 'yes' });
    expect(codes(project)).toEqual([
      'warning fix-same-as-word decisions/ev',
      'error bad-word decisions/e\u0301v',
      'warning fix-without-no decisions/göl',
      'error bad-word decisions/iki söz',
      'warning bad-date decisions/kuş',
      'error word-mismatch decisions/yanlış',
    ]);
  });

  it('finds patterns that cannot work', () => {
    const none = { strip: '', add: '' };
    const broken = {
      ...plural,
      ops: [...plural.ops, { pre: none, suf: none }],
      members: [{ word: 'ev', verdict: 'yes' as const, except: [7] }, { word: 'ev', verdict: 'yes' as const, except: [] }],
    };
    expect(codes({ ...sample(), patterns: [broken, plural] })).toEqual([
      'error duplicate-id patterns/plural', 'error duplicate-member patterns/plural',
      'warning empty-form patterns/plural', 'error unknown-form patterns/plural',
    ]);
  });

  it('finds settings outside their range', () => {
    const project = sample();
    project.review = { ...project.review, autoMinCount: 0, autoMaxSuspicion: 2 };
    project.clean = { ...project.clean, replacements: [{ from: '', to: 'x' }], excludedLines: ['masal:1', 'gone:4'] };
    project.language = { ...turkish, edgeChars: 'ʻ' };
    project.info = { ...project.info, version: 'v1' };
    expect(codes(project)).toEqual([
      'warning unknown-source clean.excludedLines', 'error bad-setting clean.replacements', 'warning bad-version info.version',
      'warning bad-setting language.edgeChars', 'error bad-setting review.autoMaxSuspicion', 'error bad-setting review.autoMinCount',
    ]);
  });
});

describe('report cards', () => {
  it('come back unchanged from JSON, in one key order', () => {
    const shuffled = Object.fromEntries(Object.entries(report).reverse()) as unknown as typeof report;
    expect(reportToJson(shuffled)).toBe(reportToJson(report));
    expect(reportFromJson(reportToJson(report), 'report.json')).toEqual(report);
    expect(reportFromJson(reportToJson({ ...report, forecastDouble: null }), 'report.json').forecastDouble).toBeNull();
  });

  it.each([
    ['a share above 1', { typosCaught: 1.2 }, 'report.json: "typosCaught" has to be between 0 and 1.'],
    ['a negative number', { textWords: -1 }, 'report.json: "textWords" has to be a number that is not negative.'],
    ['an unknown grade', { grade: 'perfect' }, 'report.json: "grade" has to be one of "not-enough-text", "draft", "usable", "strong".'],
    ['a newer version', { version: '2.0' }, 'report.json: report cards of version 2.0 are not understood here.'],
  ])('with %s are refused', (_, change, message) => {
    expect(() => reportFromJson(JSON.stringify({ ...report, ...change }), 'report.json')).toThrow(message);
  });

  it('count as a draft until they say usable', () => {
    expect([null, 'not-enough-text', 'draft', 'usable', 'strong'].map((grade) =>
      isDraft(grade === null ? null : { ...report, grade: grade as typeof report.grade }))).toEqual([true, true, true, false, false]);
  });
});
