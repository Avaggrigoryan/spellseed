import { exampleProject, newSource, unpackProject, type Decision, type Grade, type LanguageSettings, type Project, type ReportCard } from '@spellseed/core';
import { createEngine } from '@spellseed/engine';
import { HTML_CHECKER_ENGLISH, libreOfficeSteps as stepsInPackage } from '@spellseed/exporters';
import { unzipSync, strFromU8 } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { pageTexts } from '../src/screens/project/home/page-texts.ts';
import { libreOfficeSteps } from '../src/screens/project/home/steps.ts';
import { homeCalls, type PackageKind } from '../src/worker/calls/home.ts';
import type { Context } from '../src/worker/context.ts';
import { createViews } from '../src/worker/view.ts';
import { projectWith, source, yes, YORUBA } from './helpers.ts';

const contextFor = (project: Project): Context => ({ project, view: createViews()(project), progress: async () => {} });
const decided = (...words: string[]) => new Map(words.map((word): [string, Decision] => [word, yes(word)]));

const small = (language: Partial<LanguageSettings> = {}, words = ['ilé', 'dára']) => {
  const project = projectWith([source('a', words.join(' '))], { decisions: decided(...words) });
  return { ...project, language: { ...project.language, ...language } };
};

describe('what the screen says', () => {
  it('names the files, the add-on and the place in LibreOffice', () => {
    expect(homeCalls.homeFacts(contextFor(small()))).toMatchObject({
      stats: { accepts: 2 }, warnings: [], title: 'Yoruba spelling dictionary', name: 'yo', listable: true,
      libreOffice: { menu: 'western', name: 'Yorùbá (Yoruba)' }, addon: { usualId: 'yo@dictionaries.spellseed', isFit: true },
    });
  });

  it('takes the word of a report for how good it is when the texts did not come along', () => {
    const { sources, ...rest } = small();
    const passedOn = { ...rest, sources: sources.map(({ text: _, ...source }) => source) };
    const withReport = (grade: Grade) => ({ ...passedOn, report: { grade } as unknown as ReportCard });
    const projects = [small(), passedOn, withReport('usable'), withReport('not-enough-text')];
    expect(projects.map((project) => homeCalls.homeFacts(contextFor(project)).measurable)).toEqual([false, false, true, false]);
  });

  it('knows which ids Firefox would refuse', () => {
    const withId = (addonId: string) => {
      const project = small();
      return homeCalls.homeFacts(contextFor({ ...project, info: { ...project.info, addonId } })).addon.isFit;
    };
    expect(['yoruba@example.org', 'yoruba', 'yorùbá@example.org'].map(withId)).toEqual([true, false, false]);
  });

  it.each([
    ['a Latin language that LibreOffice has', small()],
    ['one that it does not have', small({ tag: 'qaa-x-talori', name: 'Talori', englishName: 'Talori' })],
    ['complex text', small({ tag: 'az-Arab', name: 'تۆرکجه', englishName: 'South Azerbaijani', direction: 'rtl', casing: 'none' }, ['کیتاب', 'سؤز'])],
    ['an Asian script', small({ tag: 'ii', name: 'ꆈꌠꉙ', englishName: 'Nuosu', casing: 'none' }, ['ꆈꌠ', 'ꉙꂷ'])],
  ])('gives the same steps as the package, for %s', (_, project) => {
    const context = contextFor(project);
    const inPackage = stepsInPackage({ project, compiled: context.view.compiled }).map((step) => step.replace(/^\d+\. /, ''));
    const shown = libreOfficeSteps(homeCalls.homeFacts(context).libreOffice)
      .map((step) => step.replace(/[\u2066-\u2069]/g, '').replace(/[“”]/g, '"'));
    expect(shown).toEqual(inPackage);
  });

  it('has a translation for every text of the one-page checker', () => {
    expect(pageTexts()).toEqual(HTML_CHECKER_ENGLISH);
  });
});

describe('writing packages', () => {
  let example: Context;
  beforeAll(() => {
    example = contextFor(exampleProject());
  });
  const make = (kind: PackageKind, context = example, page = {}) => homeCalls.makePackage(context, { kind, date: '2026-12-24', page });

  it('writes each kind under a name of its own', async () => {
    const kinds: PackageKind[] = ['oxt', 'xpi', 'html', 'zip', 'words', 'keyman', 'report'];
    const names: string[] = [];
    for (const kind of kinds) names.push((await make(kind)).file.name);
    expect(names).toEqual([
      'spelling-0.1.0-draft.oxt', 'spelling-0.1.0-draft.xpi', 'checker-0.1.0-draft.html', 'hunspell-0.1.0-draft.zip',
      'words-0.1.0-draft.txt', 'keyman-0.1.0-draft.tsv', 'report-0.1.0-draft.json',
    ].map((name) => `mis-x-talori-${name}`));
  });

  it('puts in the dictionary that was tried, and the numbers that were shown', async () => {
    const { file, report } = await make('zip');
    const files = unzipSync(file.bytes);
    const name = homeCalls.homeFacts(example).name;
    const hunspell = await createEngine(files[`${name}.aff`]!, files[`${name}.dic`]!);
    const words = example.view.lexicon.entries.slice(0, 500).map(({ word }) => word);
    expect(words.map((word) => hunspell.check(word))).toEqual(words.map((word) => example.view.accepts(word)));
    hunspell.dispose();
    expect(JSON.parse(strFromU8(files['report.json']!))).toEqual(report);
  });

  it('uses the texts it is given for the one-page checker', async () => {
    const { file } = await make('html', example, { strings: { print: 'Imprimir' }, stringsLanguage: { tag: 'es', direction: 'ltr' } });
    const page = strFromU8(file.bytes);
    expect(page).toContain('<html lang="es" dir="ltr">');
    expect(page).toContain('>Imprimir</button>');
  });

  it('calls it a draft without a report', async () => {
    const context = contextFor({ ...small(), sources: [], sharedCounts: new Map([['ilé', 1]]) });
    const { file, report } = await make('oxt', context);
    expect(report).toBeNull();
    expect(file.name).toBe('yo-spelling-0.1.0-draft.oxt');
    await expect(make('report', context)).rejects.toThrow('There is no report card');
  });
});

describe('sharing the project', () => {
  const texts = [newSource({ title: 'Open', text: 'Ilé wa dára.' }, YORUBA), { ...newSource({ title: 'Private', text: 'Ọ̀rọ̀ àṣírí mi.' }, YORUBA), shareText: false }];
  const project = projectWith(texts, { decisions: decided('ilé') });
  const everything = (bytes: Uint8Array) => Object.values(unzipSync(bytes)).map((file) => strFromU8(file)).join('\n');

  it('keeps private texts out, but not their words', () => {
    const bytes = homeCalls.packToShare(contextFor(project), { texts: true });
    expect(everything(bytes)).toContain('Ilé wa dára.');
    expect(everything(bytes)).not.toContain('Ọ̀rọ̀ àṣírí');
    expect(unpackProject(bytes).sharedCounts?.get('àṣírí')).toBe(1);
  });

  it('can leave out all of them and still makes the same dictionary', () => {
    const bytes = homeCalls.packToShare(contextFor(project), { texts: false });
    expect(everything(bytes)).not.toContain('Ilé wa');
    const opened = unpackProject(bytes);
    expect(opened.sources.map(({ title, text }) => [title, text])).toEqual([['Open', undefined], ['Private', undefined]]);
    expect(contextFor(opened).view.compiled.dic).toBe(contextFor(project).view.compiled.dic);
  });
});
