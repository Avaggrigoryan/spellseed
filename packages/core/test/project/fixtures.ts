import type { Decision, LanguageSettings, Pattern, Project, ReportCard, Source } from '../../src/types.ts';
import { createProject } from '../../src/project/create.ts';
import { sha256 } from '../../src/text/sha256.ts';

export const turkish: LanguageSettings = {
  tag: 'tr', name: 'Türkçe', englishName: 'Turkish', direction: 'ltr', wordChars: "'-", edgeChars: '', ignoreChars: '',
  apostrophe: "'", casing: 'turkic', splitAtHyphen: true,
};

export function source(id: string, text: string, more: Partial<Source> = {}): Source {
  return { id, title: id, text, shareText: true, sha256: sha256(text), words: text.split(/\s+/).filter(Boolean).length, ...more };
}

export function decide(project: Project, ...decisions: Decision[]): Project {
  return { ...project, decisions: new Map([...project.decisions, ...decisions.map((d) => [d.word, d] as const)]) };
}

export const plural: Pattern = {
  id: 'plural',
  name: 'plural -ler',
  example: { base: 'ev', forms: ['evler', 'evde'] },
  ops: [
    { pre: { strip: '', add: '' }, suf: { strip: '', add: 'ler' }, label: 'more than one' },
    { pre: { strip: '', add: '' }, suf: { strip: '', add: 'de' } },
  ],
  members: [
    { word: 'ev', verdict: 'yes', except: [] },
    { word: 'göl', verdict: 'yes', except: [1], via: 'bulk' },
    { word: 'kitap', verdict: 'no', except: [] },
  ],
  enabled: true,
};

export const report: ReportCard = {
  format: 'spellseed-report', version: '1.0', language: 'tr', grade: 'draft', textWords: 6100, distinctWords: 2050,
  heldOut: 'passages', folds: 5,
  running: { value: 0.81, low: 0.78, high: 0.84 }, distinct: { value: 0.52, low: 0.5, high: 0.55 },
  falseAlarmsPerPage: 47.5, typosCaught: 0.93, curve: [{ words: 700, running: 0.6 }, { words: 5000, running: 0.81 }],
  forecastDouble: 0.86, dictionary: { entries: 1400, accepts: 1900, patterns: 1 },
};

export function sample(): Project {
  const project = createProject(turkish, { title: 'Deneme sözlüğü', authors: ['Ayşe', 'İbrahim'], licence: 'CC-BY-4.0' });
  return {
    ...decide(project,
      { word: 'ışık', verdict: 'yes', by: 'Ayşe', at: '2026-02-01' },
      { word: 'evlre', verdict: 'no', fix: 'evler' },
      { word: 'acaba', verdict: 'later', note: 'ask\tgrandmother\nabout "this" \\ that' },
      { word: '-ki', verdict: 'yes', noSuggest: true }),
    sources: [source('masal', 'Ev göl ışık.\nEvler acaba.\n', { licence: 'CC0-1.0', author: 'Ayşe' })],
    patterns: [plural],
    report,
  };
}
