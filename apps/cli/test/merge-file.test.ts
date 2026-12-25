import {
  addSources, createProject, defaultLanguage, mergeProjects, newSource, openDifferences, projectFromFiles, projectToFiles, settleDifferences, type Project,
} from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { applyAnswers, type Answer } from '../src/project/change.ts';
import { teach } from '../src/project/endings.ts';
import { mergeFile } from '../src/project/merge-file.ts';

const project = (change: (project: Project) => void = () => {}): Map<string, string> => {
  const made = createProject(defaultLanguage('tr'), {});
  change(made);
  return projectToFiles(made);
};
const answers = (...given: [string, Answer['verdict']][]) => (p: Project): void =>
  void applyAnswers(p, given.map(([word, verdict]) => ({ word, verdict })), { at: '2026-03-01' });
const table = (...given: [string, Answer['verdict']][]): string => project(answers(...given)).get('words.tsv')!;

describe('mergeFile', () => {
  it('merges answers word by word, and leaves open what people disagree about', () => {
    const base = table(['ev', 'yes'], ['göl', 'yes']);
    const { content, conflicts } = mergeFile('words.tsv', base, table(['ev', 'yes'], ['kol', 'yes'], ['tan', 'yes']), table(['ev', 'yes'], ['göl', 'yes'], ['kol', 'no'], ['bal', 'yes']));
    expect(conflicts).toMatchObject([{ kind: 'word', word: 'kol' }]);
    expect(content.split('\n').slice(1).map((line) => line.split('\t').slice(0, 2).join(' '))).toEqual(['bal yes', 'ev yes', 'kol no', 'kol yes', 'tan yes', '']);
  });

  it('leaves nothing lost of what people disagree about, however often it is merged', () => {
    const [yes, no] = [table(['ev', 'yes'], ['kol', 'yes']), table(['ev', 'yes'], ['kol', 'no'])];
    const once = mergeFile('words.tsv', table(['ev', 'yes']), yes, no).content;
    const twice = mergeFile('words.tsv', once, table(['ev', 'yes'], ['tan', 'yes']) + once.split('\n').slice(2).join('\n'), once);
    expect(twice.conflicts).toEqual([]);
    const opened = projectFromFiles(new Map([...project(), ['words.tsv', twice.content]]));
    expect(opened.decisions.get('kol')?.verdict).toBe('later');
    expect(openDifferences(opened)).toMatchObject([{ kind: 'word', word: 'kol', sides: [{ answer: { verdict: 'no' } }, { answer: { verdict: 'yes' } }] }]);
  });

  it('keeps in mind what was settled in one of the copies', () => {
    const [yes, no] = [project(answers(['kol', 'yes'])), project(answers(['kol', 'no']))].map(projectFromFiles) as [Project, Project];
    const open = mergeProjects(yes, no).project;
    const settled = settleDifferences(open, openDifferences(open).map((difference) => [difference, 'both']));
    const [before, after] = [open, settled].map((one) => projectToFiles(one).get('differences.json')!) as [string, string];
    expect(after).not.toBe(before);
    for (const [ours, theirs] of [[before, after], [after, before]] as const) expect(mergeFile('differences.json', null, ours, theirs).content).toBe(after);
  });

  it('merges settings, texts and all', () => {
    const add = (text: string) => (p: Project): void => void Object.assign(p, addSources(p, [newSource({ title: text, text, licence: 'CC0-1.0' }, p.language)]));
    const base = project().get('spellseed.json')!;
    const ours = project((p) => { add('ev evler')(p); p.info.title = 'Sözlük'; }).get('spellseed.json')!;
    const theirs = project((p) => { add('göl göller')(p); p.info.licence = 'CC-BY-4.0'; }).get('spellseed.json')!;
    const { content, conflicts } = mergeFile('spellseed.json', base, ours, theirs);
    expect(conflicts).toEqual([]);
    const merged = JSON.parse(content) as Record<string, any>;
    expect(merged.info).toMatchObject({ title: 'Sözlük', licence: 'CC-BY-4.0' });
    expect(merged.sources.map(({ title }: { title: string }) => title).sort()).toEqual(['ev evler', 'göl göller']);
    expect(mergeFile('spellseed.json', base, ours, ours.replace('Sözlük', 'Lugat')).conflicts).toMatchObject([{ kind: 'setting', path: 'info.title' }]);
  });

  it('merges who takes the endings, also when a form has a high number', () => {
    const rows = (...lines: string[]): string => ['word\tverdict\texcept\tvia', ...lines, ''].join('\n');
    const { content, conflicts } = mergeFile('patterns/ev.tsv', rows('ev\tyes'), rows('ev\tyes', 'göl\tyes\t2,14'), rows('ev\tyes', 'kol\tno'));
    expect(conflicts).toEqual([]);
    expect(content).toBe(rows('ev\tyes', 'göl\tyes\t2,14', 'kol\tno'));
    const against = mergeFile('patterns/ev.tsv', rows('ev\tyes'), rows('ev\tyes', 'göl\tyes\t2,14'), rows('ev\tyes', 'göl\tno'));
    expect(against.conflicts).toMatchObject([{ kind: 'member', word: 'göl' }]);
    expect(against.content.split('\n').sort()).toEqual(rows('ev\tyes', 'göl\tyes\t2,14', 'göl\tno').split('\n').sort());
  });

  it('asks for a look when both sides taught new forms, because tables name forms by number', () => {
    const pattern = (...forms: string[]): string => project((p) => void teach(p, 'ev', forms)).get('patterns/ev.json')!;
    const base = pattern('evler');
    expect(mergeFile('patterns/ev.json', base, pattern('evler', 'evde'), base)).toMatchObject({ content: pattern('evler', 'evde'), advice: [] });
    const both = mergeFile('patterns/ev.json', base, pattern('evler', 'evde'), pattern('evler', 'evden'));
    expect(both.content).toContain('"den"');
    expect(both.content).toContain('"de"');
    expect(both.advice).toEqual([expect.stringContaining('Both copies taught new forms in patterns/ev.json')]);
  });

  it('keeps our report card and says that it is out of date', () => {
    expect(mergeFile('report.json', null, 'ours', 'theirs')).toMatchObject({ content: 'ours', conflicts: [], advice: [expect.stringContaining('Measure again')] });
    expect(mergeFile('report.json', null, 'same', 'same').advice).toEqual([]);
  });

  it('refuses what is no project file', () => {
    expect(() => mergeFile('words.tsv', null, 'garbage', 'word\tverdict\n')).toThrow();
  });
});
