import { buildLexicon, compileDictionary, createProject, wordStates, type LanguageSettings, type ReportCard } from '@spellseed/core';
import type { PackageInput } from '../src/types.ts';

export const usable: ReportCard = {
  format: 'spellseed-report', version: '1.0', language: 'cy', grade: 'usable', textWords: 41200, distinctWords: 6120,
  heldOut: 'sources', folds: 5,
  running: { value: 0.942, low: 0.91, high: 0.96 }, distinct: { value: 0.71, low: 0.66, high: 0.75 },
  falseAlarmsPerPage: 14.5, typosCaught: 0.93, curve: [{ words: 5000, running: 0.83 }, { words: 33000, running: 0.942 }],
  forecastDouble: 0.955, dictionary: { entries: 5000, accepts: 9000, patterns: 6 },
};

export interface DictionaryFixture {
  language: LanguageSettings;
  /** Base words, each with the endings it takes. */
  words: Record<string, string[]>;
}

const language = (tag: string, name: string, englishName: string, more: Partial<LanguageSettings> = {}): LanguageSettings => ({
  tag, name, englishName, direction: 'ltr', wordChars: "'-", edgeChars: '', ignoreChars: '', apostrophe: "'", casing: 'default',
  splitAtHyphen: true, ...more,
});

export const fixtures = {
  cy: { language: language('cy', 'Cymraeg', 'Welsh'), words: { llyfr: ['au'], tŷ: [], 'dysgu': [], coleg: ['au'] } },
  sme: { language: language('sme', 'Davvisámegiella', 'Northern Sami'), words: { giella: [], sátni: [], beaivi: [], 'čáhci': [] } },
  lad: { language: language('lad', 'Djudeo-espanyol', 'Ladino'), words: { kaza: ['s'], muncho: [], djudyo: ['s'] } },
  igbo: { language: language('ig', 'Igbo', 'Igbo'), words: { ọ̀kụ: [], ụlọ: [], akwụkwọ: [] } },
  talori: { language: language('qaa-x-talori', 'Talori', 'Talori'), words: { sevan: ['ler'], tolu: [] } },
  azeri: {
    language: language('az-Arab', 'تۆرکجه', 'South Azerbaijani', { direction: 'rtl', casing: 'none' }),
    words: { کیتاب: ['لار'], سۆز: ['لر'], دیل: [] },
  },
  adlam: {
    language: language('ff-Adlm', '𞤆𞤵𞤤𞤢𞤪', 'Pular', { direction: 'rtl' }),
    words: { '𞤨𞤵𞤤𞤢𞤪': [], '𞤷𞤫𞤯𞤢': [], '𞤦𞤢𞤲𞤺𞤫': [] },
  },
} satisfies Record<string, DictionaryFixture>;

/** A package input with a small dictionary written by hand, so these tests do not depend on the compiler. */
export function input(fixture: DictionaryFixture, more: Partial<PackageInput> = {}): PackageInput {
  const endings = [...new Set(Object.values(fixture.words).flat())];
  const flagOf = new Map(endings.map((ending, i) => [ending, String(i + 1)]));
  const entries = Object.entries(fixture.words).map(([word, own]) => (own.length === 0 ? word : `${word}/${own.map((e) => flagOf.get(e)).join(',')}`));
  const letters = [...new Set(Object.keys(fixture.words).join('') + endings.join(''))].join('');
  const aff = [
    'SET UTF-8', 'FLAG num', `TRY ${letters}`,
    ...endings.flatMap((ending) => [`SFX ${flagOf.get(ending)} N 1`, `SFX ${flagOf.get(ending)} 0 ${ending} .`]), '',
  ].join('\n');
  return {
    project: createProject(fixture.language, { title: `${fixture.language.englishName} words`, authors: ['Test Author'], licence: 'CC-BY-4.0', version: '1.2.0' }),
    compiled: { aff, dic: `${entries.length}\n${entries.join('\n')}\n`, stats: { entries: entries.length, accepts: entries.length, patterns: endings.length }, warnings: [] },
    report: usable,
    date: '2026-03-01',
    ...more,
  };
}

/** The same words and endings, written by the real compiler. */
export function compiledInput(fixture: DictionaryFixture, more: Partial<PackageInput> = {}): PackageInput {
  const value = input(fixture, more);
  const { project } = value;
  const nothing = { strip: '', add: '' };
  for (const word of Object.keys(fixture.words)) project.decisions.set(word, { word, verdict: 'yes' });
  project.patterns = Object.entries(fixture.words).filter(([, endings]) => endings.length > 0).map(([word, endings], i) => ({
    id: `p${i}`,
    name: word,
    example: { base: word, forms: endings.map((ending) => word + ending) },
    ops: endings.map((add) => ({ pre: nothing, suf: { strip: '', add } })),
    members: [{ word, verdict: 'yes', except: [] }],
    enabled: true,
  }));
  const lexicon = buildLexicon(project);
  return { ...value, lexicon, compiled: compileDictionary(project, lexicon, wordStates(project, lexicon, [])) };
}
